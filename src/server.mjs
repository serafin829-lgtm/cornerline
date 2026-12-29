/**
 * CornerLine server.
 *  - POST /voice        TwiML that connects the call to ConversationRelay
 *  - WS   /ws           ConversationRelay protocol (setup, prompt, interrupt, dtmf, error)
 *  - WS   /sim          Same protocol, used by the browser demo phone
 *  - GET  /api/sessions Live session board data
 *  - POST /call-me      Optional outbound call trigger (needs upgraded Twilio credentials)
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import {
  createSession, handleUtterance, nextCue, cueGapMs, endRound, welcomeLine, memoryFromSession,
} from "./coach.mjs";
import { coachReply, llmEnabled } from "./llm.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(__dirname, "..", "public");
const DATA = process.env.CORNERLINE_DATA || path.join(__dirname, "..", "data", "memory.json");
const PORT = Number(process.env.PORT || 8787);
const ROUND_MS = Number(process.env.ROUND_MS || 60000);

function loadMemory() {
  try { return JSON.parse(fs.readFileSync(DATA, "utf8")); } catch { return {}; }
}
function saveMemory(db) {
  fs.mkdirSync(path.dirname(DATA), { recursive: true });
  fs.writeFileSync(DATA, JSON.stringify(db, null, 2));
}

const live = new Map(); // callSid -> public view

export function twiml(wsUrl, lang = "multi") {
  const safe = wsUrl.replace(/&/g, "&amp;");
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect action="/after-relay">
    <ConversationRelay url="${safe}" welcomeGreeting="Hey champ, Coach Vega here, in your corner. Hola, soy el Coach Vega, tu esquina." welcomeGreetingInterruptible="any" language="en-US" ttsProvider="ElevenLabs" interruptible="speech" dtmfDetection="true" reportInputDuringAgentSpeech="speech">
      <Language code="es-ES" ttsProvider="ElevenLabs" transcriptionProvider="Deepgram" speechModel="nova-3-general" />
      <Language code="en-US" ttsProvider="ElevenLabs" transcriptionProvider="Deepgram" speechModel="nova-3-general" />
    </ConversationRelay>
  </Connect>
</Response>`;
}

function publicBase(req) {
  if (process.env.PUBLIC_HOST) return process.env.PUBLIC_HOST;
  return req.headers.host || `localhost:${PORT}`;
}

const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png" };

export function createServer() {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    if (url.pathname === "/voice") {
      res.writeHead(200, { "Content-Type": "text/xml; charset=utf-8" });
      return res.end(twiml(`wss://${publicBase(req)}/ws`));
    }
    if (url.pathname === "/after-relay") {
      res.writeHead(200, { "Content-Type": "text/xml; charset=utf-8" });
      return res.end(`<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>`);
    }
    if (url.pathname === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ ok: true, service: "cornerline", live: live.size }));
    }
    if (url.pathname === "/api/sessions") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ live: [...live.values()], memory: loadMemory() }));
    }
    if (url.pathname === "/call-me" && req.method === "POST") {
      return outbound(req, res);
    }
    let p = url.pathname === "/" ? "/index.html" : url.pathname;
    const file = path.normalize(path.join(PUBLIC, p));
    if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404); return res.end("Not found");
    }
    res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });

  const wss = new WebSocketServer({ noServer: true });
  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname !== "/ws" && url.pathname !== "/sim") return socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => attachCall(ws, url.pathname === "/sim"));
  });
  return server;
}

async function outbound(req, res) {
  const sid = process.env.TWILIO_ACCOUNT_SID, token = process.env.TWILIO_AUTH_TOKEN, from = process.env.TWILIO_NUMBER;
  let body = "";
  for await (const chunk of req) body += chunk;
  const to = new URLSearchParams(body).get("to") || "";
  if (!/^\+[1-9]\d{6,14}$/.test(to)) { res.writeHead(400); return res.end("Invalid number"); }
  if (!sid || !token || !from) { res.writeHead(503); return res.end("Outbound calling is not configured"); }
  const host = process.env.PUBLIC_HOST;
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Calls.json`, {
    method: "POST",
    headers: { Authorization: "Basic " + Buffer.from(`${sid}:${token}`).toString("base64"), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ To: to, From: from, Url: `https://${host}/voice` }),
  });
  res.writeHead(r.ok ? 200 : 502, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ ok: r.ok }));
}

function attachCall(ws, simulated) {
  let s = null;
  let cueTimer = null, roundTimer = null;
  const send = (obj) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(obj)); };
  const speak = (text, last = true) => send({ type: "text", token: text, last, interruptible: true });
  const view = () => {
    if (!s) return;
    live.set(s.callSid, {
      callSid: s.callSid, simulated, lang: s.lang, phase: s.phase, level: s.level, focus: s.focus,
      round: s.round, combos: s.combos, paused: s.paused, booking: s.booking, ended: s.ended,
      transcript: s.transcript.slice(-40),
    });
  };
  const clearTimers = () => { clearTimeout(cueTimer); clearTimeout(roundTimer); cueTimer = roundTimer = null; };
  const scheduleCue = () => {
    clearTimeout(cueTimer);
    cueTimer = setTimeout(() => {
      if (!s || s.phase !== "round" || s.paused || s.ended) return;
      speak(nextCue(s));
      view();
      scheduleCue();
    }, cueGapMs(s));
  };
  const startRound = () => {
    clearTimers();
    scheduleCue();
    roundTimer = setTimeout(() => {
      if (!s || s.phase !== "round") return;
      clearTimeout(cueTimer);
      speak(endRound(s));
      view();
    }, ROUND_MS);
  };
  const finish = () => {
    clearTimers();
    if (s) {
      const db = loadMemory();
      db[s.caller] = memoryFromSession(s);
      saveMemory(db);
      s.ended = true;
      view();
      setTimeout(() => live.delete(s.callSid), 120000).unref();
    }
  };

  ws.on("message", async (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }
    if (msg.type === "setup") {
      const caller = msg.from || msg.customParameters?.caller || "anonymous";
      const db = loadMemory();
      s = createSession({ caller, memory: db[caller] || null });
      s.callSid = msg.callSid || `SIM${Date.now()}`;
      // The welcome greeting is played by ConversationRelay; for the simulator we send it.
      if (simulated) speak(welcomeLine(s));
      view();
      return;
    }
    if (!s) return;
    if (msg.type === "prompt" && msg.last !== false) {
      const r = handleUtterance(s, msg.voicePrompt || "");
      if (r.intent === "other" && llmEnabled()) {
        const alt = await coachReply(s, msg.voicePrompt || "");
        if (alt) {
          r.say = alt;
          const lastCoach = [...s.transcript].reverse().find((x) => x.role === "coach");
          if (lastCoach) lastCoach.text = alt;
        }
      }
      if (r.langChanged) {
        const code = r.lang === "es" ? "es-ES" : "en-US";
        send({ type: "language", ttsLanguage: code, transcriptionLanguage: code });
      }
      speak(r.say);
      if (r.actions.includes("start_round")) startRound();
      if (r.actions.includes("pause")) clearTimeout(cueTimer);
      if (r.actions.includes("resume")) scheduleCue();
      if (r.actions.includes("stop_round")) clearTimers();
      if (r.actions.includes("hangup")) {
        finish();
        setTimeout(() => send({ type: "end", handoffData: JSON.stringify({ reason: "session_complete", rounds: s.roundsDone, combos: s.combos }) }), 6000);
      }
      view();
      return;
    }
    if (msg.type === "interrupt") {
      // Caller talked over the coach: stop scheduling the next cue until they finish.
      s.transcript.push({ role: "event", text: `barge-in after "${msg.utteranceUntilInterrupt || ""}"`, at: Date.now() });
      view();
      return;
    }
    if (msg.type === "dtmf") {
      const map = { 1: "repeat", 2: "slower", 3: "faster", 0: "stop" };
      if (map[msg.digit]) {
        const r = handleUtterance(s, map[msg.digit]);
        speak(r.say);
        if (r.actions.includes("stop_round")) clearTimers();
        if (r.actions.includes("hangup")) finish();
        view();
      }
      return;
    }
    if (msg.type === "error") console.error("ConversationRelay error", msg.description);
  });
  ws.on("close", finish);
}
