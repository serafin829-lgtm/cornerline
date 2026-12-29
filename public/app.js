const $ = (id) => document.getElementById(id);
let ws = null, callStart = 0, clockTimer = null, barge = 0, speaking = null;
const callerId = localStorage.getItem("cornerlineCaller") || (() => { const id = "web-" + Math.random().toString(36).slice(2, 8); localStorage.setItem("cornerlineCaller", id); return id; })();

function setStatus(t) { $("status").textContent = t; }
function fmt(ms) { const s = Math.floor(ms / 1000); return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); }

function speakAloud(text, lang) {
  if (!("speechSynthesis" in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang === "es" ? "es-ES" : "en-US";
  const voices = speechSynthesis.getVoices();
  const v = voices.find((x) => x.lang.startsWith(u.lang.slice(0, 2)) && /male|jorge|diego|daniel|david|google/i.test(x.name)) || voices.find((x) => x.lang.startsWith(u.lang.slice(0, 2)));
  if (v) u.voice = v;
  u.rate = 1.02;
  speechSynthesis.speak(u);
}

function renderTranscript(items) {
  const ol = $("transcript");
  ol.innerHTML = "";
  barge = 0;
  for (const it of items) {
    const li = document.createElement("li");
    li.className = it.role;
    if (it.role === "event") { barge++; li.textContent = it.text; }
    else { li.innerHTML = '<span class="who">' + (it.role === "coach" ? "Coach Vega" : "Caller") + "</span>" + escapeHtml(it.text); }
    ol.appendChild(li);
  }
  $("barge").textContent = barge;
  ol.scrollTop = ol.scrollHeight;
}
function escapeHtml(s) { return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

async function refresh() {
  const r = await fetch("/api/sessions");
  const d = await r.json();
  const me = d.live.find((x) => x.simulated) || d.live[0];
  const mem = d.memory[callerId];
  $("returning").textContent = mem ? "yes · " + mem.sessions + " session(s)" : "no";
  if (!me) return;
  $("round").textContent = me.round || "–";
  $("combos").textContent = me.combos;
  $("level").textContent = me.level;
  $("phase").textContent = me.phase;
  $("focus").textContent = me.focus;
  $("lang").textContent = me.lang === "es" ? "Spanish" : "English";
  $("booking").textContent = me.booking || "–";
  renderTranscript(me.transcript);
  const lastCoach = [...me.transcript].reverse().find((x) => x.role === "coach");
  const cueText = lastCoach ? lastCoach.text : "Waiting for the bell";
  $("now").textContent = cueText;
  $("now").classList.toggle("long", cueText.length > 42);
}

function say(text) {
  if (!ws || ws.readyState !== 1 || !text.trim()) return;
  if (speechSynthesis.speaking) { speechSynthesis.cancel(); ws.send(JSON.stringify({ type: "interrupt", utteranceUntilInterrupt: "" })); }
  ws.send(JSON.stringify({ type: "prompt", voicePrompt: text.trim(), last: true }));
}

function startCall() {
  const proto = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(proto + "://" + location.host + "/sim");
  ws.onopen = () => {
    ws.send(JSON.stringify({ type: "setup", callSid: "SIM-" + Date.now(), from: callerId }));
    callStart = Date.now();
    clockTimer = setInterval(() => { $("clock").textContent = fmt(Date.now() - callStart); }, 500);
    $("callBtn").disabled = true; $("hangBtn").disabled = false; $("micBtn").disabled = false; $("typeInput").disabled = false; $("sendBtn").disabled = false;
    $("callState").textContent = "Connected";
    setStatus("On call");
  };
  let lang = "en";
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.type === "text" && m.token) { speakAloud(m.token, lang); }
    if (m.type === "language") lang = m.ttsLanguage.startsWith("es") ? "es" : "en";
    if (m.type === "end") endCall();
    setTimeout(refresh, 60);
  };
  ws.onclose = () => endCall(true);
}

function endCall(silent) {
  clearInterval(clockTimer);
  speechSynthesis.cancel();
  if (!silent && ws && ws.readyState === 1) ws.close();
  $("callBtn").disabled = false; $("hangBtn").disabled = true; $("micBtn").disabled = true; $("typeInput").disabled = true; $("sendBtn").disabled = true;
  $("callState").textContent = "Call ended";
  setStatus("Ready");
  setTimeout(refresh, 100);
}

$("callBtn").onclick = startCall;
$("hangBtn").onclick = () => endCall();
$("typeForm").onsubmit = (e) => { e.preventDefault(); say($("typeInput").value); $("typeInput").value = ""; };
$("quick").onclick = (e) => { const b = e.target.closest("button"); if (b && !$("typeInput").disabled) say(b.dataset.say); };

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
if (SR) {
  const rec = new SR();
  rec.interimResults = false;
  rec.onresult = (e) => say(e.results[0][0].transcript);
  rec.onend = () => { $("micBtn").textContent = "Hold to talk"; };
  $("micBtn").onclick = () => { rec.lang = $("lang").textContent === "Spanish" ? "es-ES" : "en-US"; try { rec.start(); $("micBtn").textContent = "Listening…"; } catch {} };
} else {
  $("micBtn").textContent = "Mic not supported";
}
refresh();
