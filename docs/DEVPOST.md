# Devpost write-up (English, draft — not submitted)

**Project name:** CornerLine — Coach Vega, the boxing coach in your corner

**Tagline:** Call your corner. A voice-first boxing coach that runs the round with you, adapts when you interrupt, and remembers you next time.

**Track:** Track 2 — The Voice-First NPC

## Inspiration
Millions of people train boxing alone at home, hitting a bag with no one to call the combinations, keep the clock, or tell them to slow down. A coach's voice is the missing piece, and a phone call is the most natural way to hear it: no screen, gloves on, just listen and punch. CornerLine turns any phone into your corner.

## What it does
- Answers a real phone call as Coach Vega, a calm, direct corner coach.
- Asks your level (beginner, intermediate, competitor) and starts a timed round.
- Calls combinations out loud, sized to your level, and rings the bell at the end of the round.
- Gives you a corner break with a short recap and waits for "ready".
- Reacts to "slower", "faster", "again", "defense", "footwork", "pause" and "stop".
- Lets you interrupt mid-sentence.
- Switches between English and Spanish when you switch.
- Stops immediately if you mention pain, and ends the session with emergency guidance if you mention chest pain, breathing trouble or dizziness.
- Remembers you on the next call: your level, what you worked on, and how many combinations you landed.
- Can note a day for an in-person class.

## How we built it
- **Twilio ConversationRelay** over a WebSocket. Twilio does speech-to-text, text-to-speech, turn-taking and interruption handling. Our server receives `setup`, `prompt`, `interrupt` and `dtmf` messages and sends `text`, `language` and `end` messages.
- TwiML with `interruptible="speech"`, DTMF detection, and English and Spanish `<Language>` entries.
- A deterministic corner engine in Node.js that owns the round clock, combination rules, safety stops and caller memory, so timing never depends on a slow model.
- A live corner board and a browser demo phone that speaks the same ConversationRelay protocol, so judges can try a full session even without dialing.

## Challenges
- Making a voice agent that talks while the caller is busy moving, without talking over them. We schedule cues on a pace that changes with "slower" and "faster", and barge-in cancels the coach's speech.
- Keeping combinations realistic. The generator enforces level limits and avoids awkward repeats.
- Safety on a fitness call. Pain and emergency phrases take priority over the workout.

## Accomplishments
- A complete coached session over the ConversationRelay protocol: greeting, level, rounds, bell, rest, adaptation, safety and goodbye.
- Automated tests, including a WebSocket conversation in the ConversationRelay message format.

## What we learned
Voice-first design is about rhythm. The best response is often the next instruction, delivered at the right moment, and the discipline to stop talking when the caller speaks.

## What's next
- Richer coaching plans across weeks, using the memory of past sessions.
- Optional live feedback for gyms and home-boxing programs.
- A Spanish-first version for local boxing coaches who want their students to train between classes.

## Built with
Twilio ConversationRelay, Twilio Voice, Node.js, WebSocket

## Testing
Phone number: [PENDING — requires an upgraded Twilio account with ConversationRelay]
Demo: [PENDING public URL]
