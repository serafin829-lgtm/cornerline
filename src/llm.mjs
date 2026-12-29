/**
 * Optional language model for off-script moments.
 * Works with any OpenAI-compatible endpoint (llama.cpp, vLLM, hosted APIs).
 * The corner engine stays in charge of timing, combinations and safety; the model
 * only words the reply when the caller says something the engine does not script.
 */
const BASE = process.env.LLM_BASE_URL || "";
const MODEL = process.env.LLM_MODEL || "local";
const KEY = process.env.LLM_API_KEY || "";
const TIMEOUT_MS = Number(process.env.LLM_TIMEOUT_MS || 2500);

export function llmEnabled() { return Boolean(BASE); }

export async function coachReply(session, text) {
  if (!BASE) return null;
  const lang = session.lang === "es" ? "Spanish" : "English";
  const history = session.transcript.slice(-8).map((t) => ({
    role: t.role === "caller" ? "user" : "assistant",
    content: t.text,
  })).filter((m) => m.content);
  const system = [
    "You are Coach Vega, a calm, direct boxing coach speaking on a live phone call.",
    "Reply in " + lang + ", in one or two short spoken sentences. No lists, no emojis, no markdown.",
    "The caller is " + session.level + ". Current focus: " + session.focus + ". Phase: " + session.phase + ".",
    "Stay in character. Never give medical advice beyond telling them to stop and seek help.",
    "Never invent prices, schedules or promises. If they ask something unrelated to boxing, bring them back to training kindly.",
    "End by nudging them back to the session, for example asking if they are ready.",
  ].join(" ");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(BASE.replace(/\/$/, "") + "/v1/chat/completions", {
      method: "POST",
      signal: ctrl.signal,
      headers: { "Content-Type": "application/json", ...(KEY ? { Authorization: "Bearer " + KEY } : {}) },
      body: JSON.stringify({ model: MODEL, temperature: 0.6, max_tokens: 90, messages: [{ role: "system", content: system }, ...history, { role: "user", content: text }] }),
    });
    if (!r.ok) return null;
    const j = await r.json();
    const out = j.choices?.[0]?.message?.content?.trim();
    if (!out) return null;
    return out.replace(/[*_#]/g, "").slice(0, 320);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
