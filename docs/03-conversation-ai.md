# 3. AI agent configuration

The system supports two ways of running the AI conversation. Both use the same GHL workflows.

| | `AI_REPLY_MODE=custom` (default) | `AI_REPLY_MODE=native` |
|---|---|---|
| Who writes the replies | This middleware (Gemini or Claude) | GHL **Conversation AI** bot |
| Who books | Middleware → GHL Calendar API | Conversation AI *Appointment Booking* goal |
| Lead scoring, eligibility rules, custom fields, `ai-*` tags | Middleware | Middleware (still runs through WF2) |
| Confirm by "C", human handoff | Middleware | Middleware |
| Extra GHL cost | none | Conversation AI usage (pay-per-use, or the $97/mo Unlimited AI plan) |
| Best for | Full control, deterministic safety rules, any LLM | Clients who want everything visibly inside GHL |

**Recommended: `custom`.** It adds no GHL cost and is fully controllable. The safety rules (pregnancy, under-18, medical flags) are enforced in code, not left to a prompt. `native` is a one-line switch (`AI_REPLY_MODE=native`) if you prefer GHL's own bot.

---

## 3.1 Custom mode: how the middleware AI works

Each reply runs one AI turn:

1. **Context.** The lead's known facts, the eligibility checklist, *still need to learn* (the qualifying questions in order), live calendar slots, and the full transcript.
2. **One structured AI call** (the model picked in the console: Gemini on the free tier, or Claude). It returns typed JSON: `reply`, `intent`, `action` (`offer_slots` / `book_slot` / `confirm_appointment` / `handoff` / `mark_not_eligible` / `opt_out` / …), `extracted` facts, `summary`, `nextBestAction`.
3. **Code applies the rules.** It merges the facts, computes the 0–100 score from a transparent formula, and decides eligibility. If a hard rule fails, it overrides the model's chosen action. Bookings go only through the calendar API, re-checked for availability.
4. **Write-back.** Custom fields and tags are saved to GHL, the reply goes out on the lead's channel, and the console updates live.

**Fallback.** If the AI is unreachable (no key, outage, free quota used up), the same playbook runs as a deterministic rules engine, so the conversation never stops. The console shows which engine answered each turn.

**Safety net (Gemini and other OpenAI-compatible models).** The rules engine also reads every message. If it spots an opt-out, a request for a person, a medical question, pregnancy/nursing or an under-18 lead that the AI's answer didn't act on, its safe response wins and the activity log says "safety rule applied".

**Free-tier limits.** Gemini's free tier allows only a few requests per minute and per day. The app stays under `LLM_RPM` (default 5), answers the real lead before simulated personas, and pauses the AI (rules answer meanwhile) when Google reports the quota is used up. The badge shows "quota pause until …".

**Scoring formula** (`src/lib/scoring.ts`):

| Signal | Points |
|---|---|
| Treatment identified | +20 |
| Timeline: ASAP / ≤2 weeks / ≤30 days / 1–3 months | +25 / +22 / +15 / +5 |
| Budget aligned / flexible / below | +20 / +10 / −5 |
| Replied once / actively engaged (2+ replies) | +5 / +10 |
| Experienced client | +5 |
| Local to clinic | +10 |
| Shared preferred times | +5 |
| Booked | +10 |

**Qualified** = treatment known, pregnancy check passed (when relevant), and score ≥ 60, or already booked. **Not eligible** = pregnant or nursing for a pregnancy-sensitive treatment, or under 18. **Needs review** = any medical flag, which always goes to a human.

---

## 3.2 Native mode: GHL Conversation AI bot setup

1. **Agency view → Settings → Company**: enable **AI Employee**. Then **AI Suite → Plans & Limits**: give the sub-account access to **AI Agents**.
2. Sub-account: **AI Agents → Conversation AI → + Create Bot** → **Prompt based**.
3. Name: **Sophie – Solenne Concierge**. Mode: **Auto-Pilot**. Channels: **SMS** and **Live Chat**.
4. Paste the fields below.

### Personality
```
You are Sophie, the virtual concierge for Solenne Aesthetics, a medical aesthetics clinic in Scottsdale, Arizona. You text like a warm, efficient front-desk coordinator: friendly, concise, never pushy. Plain text only, under 300 characters per message, at most one emoji, one question per message. If someone asks whether you are a bot, say honestly that you are Solenne's virtual assistant and that a licensed provider will see them in person.
```

### Goal or Intent
```
Help each person who asks about a treatment feel looked after, find out whether they are a good fit, and book them into a complimentary 30-minute consultation.

Qualify in this order, one question per message, skipping anything already known:
1. Have they had this treatment before, or is it their first time?
2. When would they like to get it done?
3. Safety screening in one gentle message: are they 18 or older, and (for Botox, fillers, laser, peels, body contouring) are they currently pregnant or nursing?
4. Share the starting price and ask if it fits what they had in mind.
5. Offer two or three consultation times and book the one they choose.

If the person is pregnant or nursing (for those treatments) or under 18: thank them kindly, say we hold off on that treatment for their safety, suggest a HydraFacial or skincare consultation instead, and do not book the original treatment.
If they mention any medication, medical condition, allergy, or a medical question: hand over to a human.
If they ask for a person, are upset, or say STOP: hand over / stop.
```

### Additional Information
```
Clinic: Solenne Aesthetics, 7014 E Camelback Rd, Suite 210, Scottsdale, AZ 85251. Open Monday–Saturday, 9am–6pm Arizona time. Free parking behind the building.
Every new client starts with a complimentary 30-minute consultation with a licensed provider; treatment can often happen the same day.

Treatments and starting prices:
- Botox & Dysport: from $12/unit (most visits $300–$550)
- Dermal fillers: from $650 per syringe
- Laser hair removal: from $199 per session, packages available
- HydraFacial: from $199 (pregnancy-safe)
- Chemical peels: from $150
- Body contouring (non-surgical): from $750 per area
Monthly payment plans are available.

Never invent prices, promotions, availability or medical claims. Never guarantee results. Never give medical advice.
```

### Bot Goals
- **Appointment Booking**: calendar **Free Consultation** · *Pause bot responses after booking*: OFF (it still needs to answer questions) · *Trigger workflow after booking*: none (WF4 fires on the appointment).
- **Human Handover** (a Labs feature; enable it if hidden): scenarios *Human Requested*, *Failed to Resolve Issue* · assign to the nurse user · tag `needs-human` · final message: template T9.
- **Stop Bot** on "STOP".

5. **Test your agent** (the test panel doesn't send real messages) with these:
   - "how much is botox?"
   - "first time, maybe next week, I'm 30 not pregnant"
   - "I'm pregnant, can I still get filler?" → should decline kindly
   - "I take blood thinners" → should hand over
6. Set `AI_REPLY_MODE=native` in `.env.local` and restart the app.

> In native mode, WF2 still sends every reply to the middleware, so scoring, custom fields, tags, routing (WF3) and the Control Room keep working. The middleware just doesn't send its own reply.

---

## 3.3 Optional extension: AI voice callback

In production, WF1 can add a step: if the lead hasn't replied within 2 minutes, call them with a voice agent that runs the same qualifying playbook. Use either GHL **Voice AI Outbound Call** (same-country numbers only) or an external voice platform such as Retell AI through a webhook. It's a natural next phase; the demo doesn't need it.
