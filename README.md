# Lead Conversion Engine: GoHighLevel + AI

An end-to-end, AI-powered lead management system for a med spa, built on **GoHighLevel**. It ships with a fictional demo brand ("Solenne Aesthetics") that you can re-skin for any clinic in one file.

- **Speed to lead:** every new inquiry gets an SMS and email within seconds (target < 60 s)
- **AI conversations** that qualify, check eligibility (safety screening) and **book appointments**
- **Online booking page:** visitors pick a time themselves, get a confirmation with a calendar invite, and can confirm or move it from the link in their emails
- **Confirmations and reminders** by SMS and email, then **no-show recovery** with automatic rescheduling
- **Lead reactivation** campaigns for cold leads
- **CRM and pipeline management:** custom fields, tags and pipeline stages are updated automatically
- A live **Control Room** that shows every step as it happens

## What's in the box

| Part | What it is |
|---|---|
| `/` | Landing page with the lead form (and the GHL chat widget in live mode) |
| `/book` | Online booking page: pick a time, thank-you page, add-to-calendar, confirm or reschedule |
| `/console` | **Control Room:** live leads, speed-to-lead timer, AI qualification, phone/email view, automation timeline, pipeline board, workflow map, KPIs, test-scenario launcher |
| `/api/ghl/webhook` | Receives every GHL workflow webhook |
| AI middleware | Gemini (free tier) or Claude for qualification + booking, picked from a menu in the console, with a deterministic fallback engine and safety rules |
| `docs/` | Step-by-step GHL build kit: setup, 8 workflows, AI config, message templates, deployment |
| `scripts/` | `ghl:setup` creates the custom fields and tags; `ghl:check` verifies the sub-account |

## Quick start (simulation, no accounts needed)

```bash
npm install
npm run dev
```

Open http://localhost:3000/console → **Launch a test lead** → *Ideal client*. The full lifecycle (instant reply → qualification → booking → reminders → showed → won) plays out in about 90 seconds.

To use AI for the conversations, put a key in `.env.local` (see `.env.example`): `GEMINI_API_KEY` (free, from aistudio.google.com/apikey) or `ANTHROPIC_API_KEY` (Claude, paid). Then pick the model from the AI menu in the console's top bar. Without a key, the built-in rules engine runs the same playbook.

To have the emails arrive in real inboxes while you test in simulation mode, set `SMTP_USER` and `SMTP_PASS` (a Gmail app password works). To have the texts and the AI chat reach a real phone, set `TELEGRAM_BOT_TOKEN` (a free Telegram bot). See [docs/05-run-and-deploy.md](docs/05-run-and-deploy.md).

## Two modes

| | Simulation | Live |
|---|---|---|
| Turns on when | default | `GHL_PRIVATE_TOKEN` + `GHL_LOCATION_ID` are set |
| Workflows WF1–WF8 | emulated in-process (compressed time) | real GHL workflows |
| Messages | phone/inbox mock in the console (emails can also go to real inboxes over SMTP, and texts to a real phone over Telegram) | real SMS / Live Chat / email through GHL |
| AI | same engine | same engine, reading and writing GHL |

The test scenarios always run simulated, even in live mode, so you can demo edge cases alongside a real lead.

## Architecture

```
Lead sources ──► GoHighLevel ──(WF2 webhook on every reply)──► AI middleware (this app)
(form, ads,        CRM · pipeline · calendar · WF1–WF8              │ extract → rules → score
 chat, database)        ▲                                           │ reply / offer slots / book
                        └──── custom fields + ai-* tags + API ◄─────┘
```

**GHL = muscles** (send, wait, move stages, notify). **Middleware = brain** (read, decide, write back). The two talk through tags and custom fields, so every AI decision stays visible and editable inside GHL.

## Project map

```
src/lib/business.ts        business profile, treatments, prices (re-skin for a new clinic here)
src/lib/templates.ts       all automated message copy
src/lib/calendar.ts        opening hours and bookable times (simulation)
src/lib/email.ts           real email delivery (SMTP) with calendar invites
src/lib/telegram.ts        real texts over a Telegram bot; replies arrive at /api/telegram
src/lib/shared.ts          shared state in Redis for multi-instance hosts (Vercel)
src/lib/scoring.ts         eligibility rules + 0–100 lead score
src/lib/ai/                AI brain (Claude or any OpenAI-compatible API such as Gemini), prompts, rate limiter, offline fallback, personas
src/lib/engine/            orchestration: intake, AI turn, booking, workflows, webhooks
src/lib/ghl/               GHL API v2 client, fields/tags contract, webhook parser
src/components/console/    Control Room UI
src/components/booking/    online booking page
docs/                      GHL build kit (start with 01-ghl-setup.md)
```

## Docs

1. [GHL sub-account setup](docs/01-ghl-setup.md)
2. [The eight workflows](docs/02-workflows.md)
3. [AI agent configuration](docs/03-conversation-ai.md)
4. [Message templates](docs/04-message-templates.md)
5. [Running and deploying](docs/05-run-and-deploy.md) (local, Vercel, a Node server; real email and Telegram)

## Scripts

| Command | |
|---|---|
| `npm run dev` | development server |
| `npm run build && npm start` | production server |
| `npm run ghl:setup` | create the custom fields and tags in the GHL sub-account |
| `npm run ghl:check` | verify token, fields, tags, pipeline stages, calendar |
| `npm run typecheck` / `npm run lint` | static checks |

## Re-skinning for a real clinic

1. `src/lib/business.ts`: name, address, phone, time zone, opening hours, treatments and prices.
2. `src/lib/templates.ts`: the wording of every text and email (keep it in step with your GHL workflow templates, see docs/04).
3. `src/lib/email.ts` and the landing/booking page footers: remove the "fictional business" note.
4. `src/app/page.tsx`: landing-page copy and imagery.
