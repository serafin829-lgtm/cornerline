# CornerLine — Coach Vega, the boxing coach in your corner

**Track 2: The Voice-First NPC · Twilio Voice AI Hackathon**

Call a number and a boxing coach picks up. Coach Vega asks your level, calls combinations in real time, rings the bell, gives you a corner break, adapts when you say "slower", "faster", "defense" or "footwork", switches between English and Spanish mid-call, stops immediately if you mention pain, and remembers you the next time you call.

Most voice agents wait to be asked something. CornerLine leads: it runs a timed round and talks while you train, and it still yields the moment you interrupt.

## Why it is different

- **A coach, not a menu.** The agent drives the session with a round clock and calls combinations instead of waiting for questions.
- **Legal combinations for your level.** Beginners only get jab, cross and lead hook, up to three punches. Intermediate and pro unlock hooks, uppercuts and longer combinations. No accidental same-hand repeats, and defense or footwork rounds end with a slip, roll or angle step.
- **Barge-in.** ConversationRelay is set to `interruptible="speech"`. If you talk over the coach, it stops and listens.
- **Safety first.** Pain pauses the round and asks if you are okay. Chest pain, breathing trouble or dizziness ends the session and tells you to call 112 or 911.
- **Memory across calls.** The caller's number is the key. Next time, Coach Vega opens with what you worked on last time and how many combinations you landed.
- **Two languages.** English and Spanish, with a live language switch sent back to ConversationRelay.
- **Phone keypad too.** 1 repeats the last combination, 2 slower, 3 faster, 0 ends the session.
- **Books a class.** Ask for a class and the coach notes the day for a human coach to confirm.

## Architecture

```
Caller ──PSTN──> Twilio number ── <Connect><ConversationRelay> ──wss──> CornerLine
                                                                      │
                                          corner engine (clock, combos, safety, memory)
                                                                      │
Caller <──TTS── Twilio ConversationRelay <── text tokens ─────────────┘
```

Twilio handles speech recognition, speech synthesis, turn-taking and interruptions. CornerLine only exchanges text over the WebSocket, which keeps latency low and the logic testable.

| Endpoint | Purpose |
| --- | --- |
| `POST /voice` | Returns the ConversationRelay TwiML |
| `WS /ws` | ConversationRelay protocol for real calls |
| `WS /sim` | Same protocol, used by the browser demo phone |
| `GET /api/sessions` | Live corner board |
| `POST /call-me` | Optional outbound call to a judge (needs Twilio credentials) |

## Run it

```bash
npm install
npm start          # http://localhost:8787
npm test
```

Open the page and press **Call Coach Vega**. The demo phone speaks the same ConversationRelay messages as Twilio, so the whole session can be tried without a phone line. Use the microphone in Chrome, or type.

To connect a real number, expose the server over HTTPS/WSS (for example a tunnel), set the number's "A call comes in" webhook to `https://YOUR_HOST/voice`, and set `PUBLIC_HOST=YOUR_HOST`.

ConversationRelay is not available on Twilio trial accounts. A trial must be upgraded before a real call can use it.

## Environment

| Variable | Purpose |
| --- | --- |
| `PORT` | HTTP port, default 8787 |
| `PUBLIC_HOST` | Public host used inside the TwiML WebSocket URL |
| `ROUND_MS` | Round length, default 60000 |
| `CORNERLINE_DATA` | Where caller memory is stored |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_NUMBER` | Only for the optional outbound "call me" trigger |

Never commit credentials.

## Tests

`npm test` covers combination legality, language detection, safety stops, the session flow, the TwiML, and a full WebSocket conversation using the ConversationRelay message format.

## License

MIT
