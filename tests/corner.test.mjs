import test from "node:test";
import assert from "node:assert/strict";
import { WebSocket } from "ws";
import {
  createSession, handleUtterance, makeCombo, speakCombo, classify, detectLanguage, memoryFromSession,
} from "../src/coach.mjs";
import { createServer, twiml } from "../src/server.mjs";

test("combinations are legal for beginners", () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 300; i++) {
    const c = makeCombo("beginner", rnd, "basics");
    assert.ok(c.length >= 2 && c.length <= 3);
    for (let j = 0; j < c.length; j++) {
      assert.ok([1, 2, 3].includes(c[j]));
      if (j > 0) assert.ok(!(c[j] === c[j - 1] && c[j] !== 1));
    }
  }
});

test("defense combos end with a defensive move", () => {
  const c = makeCombo("intermediate", Math.random, "defense");
  assert.ok(["slip", "roll"].includes(c[c.length - 1]));
  assert.match(speakCombo(c, "es"), /esquiva|roll/);
});

test("language detection", () => {
  assert.equal(detectLanguage("quiero entrenar defensa"), "es");
  assert.equal(detectLanguage("I want to train"), "en");
});

test("safety: pain pauses, medical emergency ends the call", () => {
  const s = createSession();
  s.phase = "round";
  const p = handleUtterance(s, "my wrist hurts");
  assert.equal(p.intent, "pain");
  assert.ok(p.actions.includes("pause"));
  const m = handleUtterance(s, "I have chest pain");
  assert.equal(m.intent, "medical");
  assert.ok(m.actions.includes("hangup"));
  assert.match(m.say, /112/);
});

test("session flow: level, ready, round, stop, memory", () => {
  const s = createSession({ caller: "+34600000000" });
  assert.match(handleUtterance(s, "I'm a beginner").say, /Ready/);
  const r = handleUtterance(s, "Ready");
  assert.ok(r.actions.includes("start_round"));
  assert.equal(s.phase, "round");
  const slower = handleUtterance(s, "slower please");
  assert.equal(slower.intent, "slower");
  const es = handleUtterance(s, "vamos a trabajar la defensa");
  assert.equal(es.lang, "es");
  assert.equal(s.focus, "defense");
  const end = handleUtterance(s, "para, lo dejamos");
  assert.ok(end.actions.includes("hangup"));
  const mem = memoryFromSession(s);
  assert.equal(mem.level, "beginner");
  assert.equal(mem.lastFocus, "defense");
});

test("classify stop words", () => {
  assert.equal(classify("stop"), "stop");
  assert.equal(classify("más despacio"), "slower");
});

test("TwiML uses ConversationRelay with bilingual languages", () => {
  const x = twiml("wss://example.com/ws");
  assert.match(x, /<ConversationRelay url="wss:\/\/example.com\/ws"/);
  assert.match(x, /code="es-ES"/);
  assert.match(x, /interruptible="speech"/);
});

test("websocket conversation over the ConversationRelay protocol", async () => {
  process.env.CORNERLINE_DATA = "/tmp/cornerline-test-memory.json";
  process.env.ROUND_MS = "1500";
  const server = createServer();
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  const health = await (await fetch(`http://127.0.0.1:${port}/health`)).json();
  assert.equal(health.ok, true);
  const xml = await (await fetch(`http://127.0.0.1:${port}/voice`, { method: "POST" })).text();
  assert.match(xml, /ConversationRelay/);

  const ws = new WebSocket(`ws://127.0.0.1:${port}/sim`);
  const got = [];
  ws.on("message", (d) => got.push(JSON.parse(d.toString())));
  await new Promise((r) => ws.on("open", r));
  const waitFor = async (n, ms = 3000) => {
    const t0 = Date.now();
    while (got.filter((m) => m.type === "text").length < n && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 30));
  };
  ws.send(JSON.stringify({ type: "setup", callSid: "CA_TEST", from: "test-caller" }));
  await waitFor(1);
  ws.send(JSON.stringify({ type: "prompt", voicePrompt: "beginner", last: true }));
  await waitFor(2);
  ws.send(JSON.stringify({ type: "prompt", voicePrompt: "ready", last: true }));
  await waitFor(4, 4000); // round start + at least one combination cue
  ws.send(JSON.stringify({ type: "interrupt", utteranceUntilInterrupt: "jab" }));
  ws.send(JSON.stringify({ type: "prompt", voicePrompt: "stop", last: true }));
  await waitFor(5, 3000);
  const texts = got.filter((m) => m.type === "text").map((m) => m.token);
  assert.ok(texts.some((t) => /Round 1/.test(t)), texts.join(" | "));
  assert.ok(texts.some((t) => /jab|cross|hook/.test(t)), texts.join(" | "));
  assert.ok(texts.some((t) => /Good work today/.test(t)), texts.join(" | "));
  ws.terminate();
  server.closeAllConnections?.();
  await new Promise((r) => server.close(r));
});
