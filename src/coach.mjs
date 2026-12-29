/**
 * CornerLine — Coach Vega's brain.
 *
 * Design: a deterministic "corner engine" owns everything that must be exact on a
 * phone call (round clock, combination legality, safety stops, memory, language),
 * and an optional LLM owns only the words between drills. If the LLM is slow or
 * down, the engine answers by itself, so the call never goes silent.
 */

export const PUNCH = {
  1: { en: "jab", es: "jab" },
  2: { en: "cross", es: "cross" },
  3: { en: "lead hook", es: "gancho de izquierda" },
  4: { en: "rear hook", es: "gancho de derecha" },
  5: { en: "lead uppercut", es: "uppercut de izquierda" },
  6: { en: "rear uppercut", es: "uppercut de derecha" },
};

const LEVELS = {
  beginner: { maxLen: 3, allowed: [1, 2, 3], gapMs: 2600 },
  intermediate: { maxLen: 4, allowed: [1, 2, 3, 4, 5, 6], gapMs: 2100 },
  pro: { maxLen: 6, allowed: [1, 2, 3, 4, 5, 6], gapMs: 1700 },
};

export function detectLanguage(text, fallback = "en") {
  const t = ` ${(text || "").toLowerCase()} `;
  const es = (t.match(/\b(hola|quiero|entrenar|sí|si|vale|vamos|para|descanso|más|despacio|rápido|duele|dolor|gracias|adiós|adios|principiante|defensa|juego de piernas|izquierda|derecha|otra vez|no puedo|cansado|cansada|buenas|soy|me llamo|ronda|guantes|saco)\b/g) || []).length;
  const en = (t.match(/\b(hello|hi|want|train|yes|okay|ok|let's|stop|rest|slower|faster|hurt|pain|thanks|bye|beginner|defense|footwork|left|right|again|tired|my name|round|gloves|bag)\b/g) || []).length;
  if (es > en) return "es";
  if (en > es) return "en";
  return fallback;
}

export function sayCombo(nums, lang) {
  return nums.map((n) => PUNCH[n][lang]).join(", ");
}

/** Build a legal combination: orthodox stance, no same-hand repeat unless it is a double jab, hooks/uppercuts alternate sides sensibly. */
export function makeCombo(level, rnd, focus) {
  const L = LEVELS[level] || LEVELS.beginner;
  const len = Math.min(L.maxLen, 2 + Math.floor(rnd() * (L.maxLen - 1)));
  const out = [];
  let guard = 0;
  while (out.length < len && guard++ < 50) {
    let pool = L.allowed;
    if (focus === "defense" && out.length === 0) pool = [1, 2];
    if (focus === "footwork" && out.length === len - 1) pool = [1];
    const n = pool[Math.floor(rnd() * pool.length)];
    const prev = out[out.length - 1];
    if (prev === n && n !== 1) continue; // same hand twice only for the jab
    if (prev === 1 && n === 1 && out.length > 1) continue;
    out.push(n);
  }
  if (focus === "footwork") out.push("move");
  if (focus === "defense") out.push(rnd() < 0.5 ? "slip" : "roll");
  return out;
}

export function speakCombo(combo, lang) {
  const words = combo.map((c) => {
    if (c === "move") return lang === "es" ? "y sal en ángulo" : "and step out on an angle";
    if (c === "slip") return lang === "es" ? "y esquiva" : "and slip";
    if (c === "roll") return lang === "es" ? "y haz un roll" : "and roll under";
    return PUNCH[c][lang];
  });
  return words.join(", ");
}

const YES = /\b(yes|yeah|yep|sure|ok|okay|ready|let's go|go|vale|claro|listo|lista|vamos|dale|preparado|preparada)\b/i;
const NO = /\b(no|nope|not yet|nah|todavía no|aún no|espera)\b/i;

export function classify(text) {
  const t = (text || "").toLowerCase();
  if (/(chest pain|can't breathe|cannot breathe|faint|dizz|dolor en el pecho|no puedo respirar|mareo|me mareo|desmay)/i.test(t)) return "medical";
  if (/(hurt|hurts|pain|injur|sprain|twist|wrist|shoulder|duele|dolor|lesi[oó]n|muñeca|hombro|tobillo)/i.test(t)) return "pain";
  if (/\b(stop|end|finish|hang up|goodbye|bye|that's it|para|parar|termina|terminar|basta|adiós|adios|cuelga|lo dejamos)\b/i.test(t)) return "stop";
  if (/\b(slower|slow down|too fast|más despacio|mas despacio|más lento|despacio)\b/i.test(t)) return "slower";
  if (/\b(faster|speed up|too slow|más rápido|mas rapido|más rápido)\b/i.test(t)) return "faster";
  if (/\b(again|repeat|what was|repite|otra vez|cómo era|como era)\b/i.test(t)) return "repeat";
  if (/\b(pause|wait|hold on|break|rest|pausa|espera|descanso|un momento)\b/i.test(t)) return "pause";
  if (/\b(resume|continue|keep going|sigue|seguimos|continúa|continua)\b/i.test(t)) return "resume";
  if (/\b(defense|defence|defensa|slip|esquiva)\b/i.test(t)) return "focus_defense";
  if (/\b(footwork|feet|juego de piernas|piernas)\b/i.test(t)) return "focus_footwork";
  if (/\b(power|power punches|potencia|fuerza)\b/i.test(t)) return "focus_power";
  if (/\b(book|booking|class|session with|reservar|reserva|clase|apuntarme)\b/i.test(t)) return "book";
  if (/\b(beginner|new to|never boxed|principiante|nunca|empiezo|empezando)\b/i.test(t)) return "level_beginner";
  if (/\b(pro|advanced|compete|fight|profesional|avanzado|compito|peleo)\b/i.test(t)) return "level_pro";
  if (/\b(intermediate|some experience|few months|intermedio|algo de experiencia|meses)\b/i.test(t)) return "level_intermediate";
  if ((YES.test(t) || /^\s*(s[ií])[\s,.!]*$/i.test(t)) && !NO.test(t)) return "yes";
  if (NO.test(t)) return "no";
  return "other";
}

const LINES = {
  welcome_back: {
    en: (m) => `Welcome back${m.name ? ", " + m.name : ""}. Last time we worked ${focusName(m.lastFocus, "en")} and you landed ${m.lastCombos || 0} combinations. Ready for round one?`,
    es: (m) => `Bienvenido de nuevo${m.name ? ", " + m.name : ""}. La última vez trabajamos ${focusName(m.lastFocus, "es")} y sacaste ${m.lastCombos || 0} combinaciones. ¿Listo para el primer asalto?`,
  },
  ask_level: {
    en: "Hey champ, Coach Vega here, in your corner. Before we start: are you a beginner, intermediate, or do you compete?",
    es: "Hola, campeón, soy el Coach Vega, tu esquina. Antes de empezar: ¿eres principiante, intermedio o compites?",
  },
  ask_ready: {
    en: (lvl) => `Good. I'll call the combinations, you throw them. Say stop any time, or tell me slower or faster. Ready?`,
    es: (lvl) => `Bien. Yo canto las combinaciones y tú las tiras. Di para cuando quieras, o dime más despacio o más rápido. ¿Listo?`,
  },
  not_ready: { en: "No rush. Take a breath, shake out your arms. Tell me when you're ready.", es: "Sin prisa. Respira, suelta los brazos. Dime cuando estés listo." },
  round_start: {
    en: (n) => `Round ${n}. Guard up, chin down. Here we go.`,
    es: (n) => `Asalto ${n}. Guardia arriba, barbilla abajo. Vamos.`,
  },
  rest: {
    en: (n, c) => `Bell! ${c} combinations that round. Breathe through your nose, hands on your hips. Twenty seconds. Say ready when you want round ${n + 1}, or tell me what to change.`,
    es: (n, c) => `¡Campana! ${c} combinaciones en este asalto. Respira por la nariz, manos en la cadera. Veinte segundos. Di listo para el asalto ${n + 1}, o dime qué cambiamos.`,
  },
  slower: { en: "Got it, slowing down.", es: "Hecho, más despacio." },
  faster: { en: "Okay, picking up the pace.", es: "Vale, subimos el ritmo." },
  paused: { en: "Paused. Take your time. Say continue when you're ready.", es: "En pausa. Tómate tu tiempo. Di sigue cuando estés listo." },
  pain: {
    en: "Stop right there. Shake it out and don't push through pain. If it hurts, we're done for today. Are you okay to continue, or should we stop?",
    es: "Para ahí mismo. Suéltalo y no sigas con dolor. Si te duele, lo dejamos por hoy. ¿Puedes seguir o lo dejamos?",
  },
  medical: {
    en: "Stop training now. If you have chest pain, trouble breathing, or feel faint, call emergency services, 112 in Europe or 911 in the US. I'm ending the session. Take care.",
    es: "Deja de entrenar ahora. Si tienes dolor en el pecho, te cuesta respirar o te mareas, llama a emergencias, al 112. Termino la sesión. Cuídate.",
  },
  bye: {
    en: (s) => `Good work today. ${s.rounds} ${s.rounds === 1 ? "round" : "rounds"}, ${s.combos} ${s.combos === 1 ? "combination" : "combinations"}. Cool down, stretch, drink water. Call me again and I'll remember where we left off. See you, champ.`,
    es: (s) => `Buen trabajo hoy. ${s.rounds} ${s.rounds === 1 ? "asalto" : "asaltos"}, ${s.combos} ${s.combos === 1 ? "combinación" : "combinaciones"}. Vuelta a la calma, estira y bebe agua. Llámame otra vez y recordaré dónde lo dejamos. Nos vemos, campeón.`,
  },
  book: {
    en: "Sure. Tell me which day works for an in-person class and I'll note it for the coach to confirm.",
    es: "Claro. Dime qué día te viene bien para una clase presencial y lo apunto para que el entrenador te lo confirme.",
  },
  booked: {
    en: (d) => `Noted: ${d}. The coach will confirm with you. Back to training?`,
    es: (d) => `Apuntado: ${d}. El entrenador te lo confirmará. ¿Seguimos entrenando?`,
  },
  fallback: {
    en: "I'm here. Say ready to start, slower or faster to change the pace, or stop to finish.",
    es: "Aquí estoy. Di listo para empezar, más despacio o más rápido para cambiar el ritmo, o para para terminar.",
  },
};

function focusName(f, lang) {
  const m = { defense: { en: "defense", es: "la defensa" }, footwork: { en: "footwork", es: "el juego de piernas" }, power: { en: "power punches", es: "los golpes de potencia" }, basics: { en: "the basics", es: "los básicos" } };
  return (m[f] || m.basics)[lang];
}

export function createSession({ caller = "anonymous", memory = null, lang = "en", rnd = Math.random, now = () => Date.now() } = {}) {
  return {
    caller,
    lang,
    memory,
    phase: memory ? "returning" : "level",
    level: memory?.level || "beginner",
    focus: memory?.lastFocus || "basics",
    round: 0,
    combosThisRound: 0,
    combos: 0,
    roundsDone: 0,
    lastCombo: null,
    paused: false,
    paceFactor: 1,
    booking: null,
    awaitingBookingDay: false,
    transcript: [],
    startedAt: now(),
    rnd,
    ended: false,
  };
}

function L(s, key, ...args) {
  const v = LINES[key][s.lang];
  return typeof v === "function" ? v(...args) : v;
}

/**
 * Handle one caller utterance. Returns { say, actions } where actions tell the
 * transport what to do with timers: start_round, stop_round, pause, resume, hangup.
 */
export function handleUtterance(s, text) {
  const newLang = detectLanguage(text, s.lang);
  const langChanged = newLang !== s.lang;
  s.lang = newLang;
  s.transcript.push({ role: "caller", text, at: Date.now() });
  const intent = classify(text);
  const actions = [];
  let say = "";

  if (intent === "medical") {
    s.ended = true;
    actions.push("stop_round", "hangup");
    return out(s, L(s, "medical"), actions, intent, langChanged);
  }
  if (intent === "pain") {
    s.paused = true;
    s.phase = "pain_check";
    actions.push("pause");
    return out(s, L(s, "pain"), actions, intent, langChanged);
  }
  if (s.phase === "pain_check") {
    if (intent === "yes" || intent === "resume") {
      s.paused = false;
      s.phase = "rest";
      return out(s, s.lang === "es" ? "Bien. Con calma. Di listo cuando quieras seguir." : "Good. Easy does it. Say ready when you want to continue.", actions, intent, langChanged);
    }
    s.ended = true;
    actions.push("stop_round", "hangup");
    return out(s, L(s, "bye", { rounds: s.roundsDone, combos: s.combos }), actions, "stop", langChanged);
  }
  const small = smallTalk(text, s.lang);
  if (small && intent === "other") return out(s, small, actions, "smalltalk", langChanged);
  if (intent === "stop") {
    s.ended = true;
    actions.push("stop_round", "hangup");
    return out(s, L(s, "bye", { rounds: s.roundsDone + (s.phase === "round" && s.combosThisRound > 0 ? 1 : 0), combos: s.combos }), actions, intent, langChanged);
  }
  if (intent === "book") {
    s.awaitingBookingDay = true;
    return out(s, L(s, "book"), actions, intent, langChanged);
  }
  if (s.awaitingBookingDay) {
    s.awaitingBookingDay = false;
    s.booking = text.trim();
    return out(s, L(s, "booked", s.booking), actions, "booked", langChanged);
  }
  if (intent.startsWith("level_")) {
    s.level = intent.replace("level_", "");
    s.phase = "ready";
    return out(s, L(s, "ask_ready", s.level), actions, intent, langChanged);
  }
  if (intent.startsWith("focus_")) {
    s.focus = intent.replace("focus_", "");
    const msg = s.lang === "es" ? `Hecho, trabajamos ${focusName(s.focus, "es")}.` : `Done, we'll work ${focusName(s.focus, "en")}.`;
    return out(s, msg, actions, intent, langChanged);
  }
  if (intent === "slower") {
    s.paceFactor = Math.min(2, s.paceFactor * 1.3);
    return out(s, L(s, "slower"), actions, intent, langChanged);
  }
  if (intent === "faster") {
    s.paceFactor = Math.max(0.6, s.paceFactor / 1.3);
    return out(s, L(s, "faster"), actions, intent, langChanged);
  }
  if (intent === "repeat" && s.lastCombo) {
    return out(s, speakCombo(s.lastCombo, s.lang), actions, intent, langChanged);
  }
  if (intent === "pause") {
    s.paused = true;
    actions.push("pause");
    return out(s, L(s, "paused"), actions, intent, langChanged);
  }

  if (s.phase === "level") {
    if (intent === "yes") {
      s.phase = "ready";
      return out(s, L(s, "ask_ready"), actions, intent, langChanged);
    }
    return out(s, L(s, "ask_level"), actions, intent, langChanged);
  }
  if (s.phase === "returning" || s.phase === "ready" || s.phase === "rest") {
    if (intent === "no") return out(s, L(s, "not_ready"), actions, intent, langChanged);
    if (intent === "yes" || intent === "resume") {
      s.round += 1;
      s.combosThisRound = 0;
      s.phase = "round";
      s.paused = false;
      actions.push("start_round");
      return out(s, L(s, "round_start", s.round), actions, "start", langChanged);
    }
  }
  if (s.phase === "round") {
    if (intent === "resume" && s.paused) {
      s.paused = false;
      actions.push("resume");
      return out(s, s.lang === "es" ? "Seguimos." : "Let's go.", actions, intent, langChanged);
    }
    if (langChanged) {
      return out(s, s.lang === "es" ? "Cambio a español. Seguimos." : "Switching to English. Keep going.", actions, "lang", langChanged);
    }
    return out(s, s.lang === "es" ? "Te oigo. Sigue tirando." : "I hear you. Keep punching.", actions, intent, langChanged);
  }
  return out(s, L(s, "fallback"), actions, intent, langChanged);
}

function out(s, say, actions, intent, langChanged) {
  s.transcript.push({ role: "coach", text: say, at: Date.now() });
  return { say, actions, intent, lang: s.lang, langChanged };
}

/** Next coached combination during a round. */
export function nextCue(s) {
  let combo = makeCombo(s.level, s.rnd, s.focus);
  for (let i = 0; i < 6 && s.lastCombo && combo.join() === s.lastCombo.join(); i++) combo = makeCombo(s.level, s.rnd, s.focus);
  s.lastCombo = combo;
  s.combos += 1;
  s.combosThisRound += 1;
  const text = speakCombo(combo, s.lang);
  s.transcript.push({ role: "coach", text, at: Date.now(), cue: true });
  return text;
}

export function cueGapMs(s) {
  const base = (LEVELS[s.level] || LEVELS.beginner).gapMs;
  return Math.round(base * s.paceFactor);
}

export function endRound(s) {
  s.roundsDone += 1;
  s.phase = "rest";
  const text = L(s, "rest", s.round, s.combosThisRound);
  s.transcript.push({ role: "coach", text, at: Date.now() });
  return text;
}

export function welcomeLine(s) {
  if (s.memory) return L(s, "welcome_back", s.memory);
  return L(s, "ask_level");
}

export function memoryFromSession(s) {
  return {
    name: s.memory?.name || null,
    level: s.level,
    lastFocus: s.focus,
    lastCombos: s.combos,
    lastRounds: s.roundsDone + (s.phase === "round" && s.combosThisRound > 0 ? 1 : 0),
    sessions: (s.memory?.sessions || 0) + 1,
    booking: s.booking || s.memory?.booking || null,
    updatedAt: new Date().toISOString(),
  };
}

/** Scripted answers for common off-script questions, used when no language model is configured. */
export function smallTalk(text, lang) {
  const t = (text || "").toLowerCase();
  const es = lang === "es";
  if (/(ten minutes|10 minutes|short on time|diez minutos|poco tiempo)/.test(t)) return es ? "Con diez minutos basta: un asalto corto, bien hecho. Guardia arriba. ¿Listo?" : "Ten minutes is plenty: one short round, done well. Guard up. Ready?";
  if (/(nervous|scared|afraid|never boxed|nervios|miedo|nunca he)/.test(t)) return es ? "Normal estar nervioso. Empezamos suave, yo marco el ritmo. ¿Listo?" : "Being nervous is normal. We start easy, and I set the pace. Ready?";
  if (/(tired|cansado|cansada|canso)/.test(t)) return es ? "Si te cansas, baja el ritmo pero no bajes la guardia. Respira. ¿Seguimos más despacio?" : "If you get tired, slow down but keep your guard up. Breathe. Want to go slower?";
  if (/(who are you|your name|quién eres|quien eres)/.test(t)) return es ? "Soy el Coach Vega, tu esquina. Yo canto, tú golpeas. ¿Listo?" : "I'm Coach Vega, your corner. I call it, you punch it. Ready?";
  if (/(equipment|gloves|bag|guantes|saco|material)/.test(t)) return es ? "Sin guantes también vale: puños cerrados y muñeca recta. Si tienes saco, mejor. ¿Listo?" : "No gloves needed: closed fists, straight wrists. A bag helps if you have one. Ready?";
  return null;
}
