# 5. Running and deploying

## Local (simulation: no accounts needed)

```bash
npm install
cp .env.example .env.local      # optional; empty values = simulation mode
npm run dev                     # http://localhost:3000  (console: /console, booking: /book)
```

For demos, use a production build. It's faster and has no dev overlay:

```bash
npm run build
npm start                       # http://localhost:3000
```

### AI keys

- **Free:** create a Gemini key at aistudio.google.com/apikey and set `GEMINI_API_KEY` in `.env.local`. Check your free limits under *Rate limits* in AI Studio and set `LLM_RPM` to match. Free-tier prompts may be used by Google to improve its products, so use a paid key for real patient conversations.
- **Paid:** set `ANTHROPIC_API_KEY` (from console.anthropic.com). Or run `ant auth login` once and set `AI_PROVIDER=claude`.

Then pick the model in the console's AI menu (top bar); the choice is saved. Models without a key show "(add key)". Without any key, the menu shows **Rules only** and everything still works.

### Real email in simulation mode

In simulation mode the messages normally stay inside the Control Room. To have the emails (welcome, booking confirmation with a calendar invite, reminders, follow-ups) arrive in real inboxes, set an SMTP account:

```bash
SMTP_USER=your.address@gmail.com
SMTP_PASS=abcd efgh ijkl mnop     # Gmail: an app password, not the account password
# SMTP_HOST=smtp.gmail.com        # default; any SMTP server works
# SMTP_PORT=465
# EMAIL_FROM_NAME=Solenne Aesthetics
# EMAIL_DAILY_LIMIT=40
```

For Gmail: turn on 2-Step Verification, then create an app password at myaccount.google.com/apppasswords.

Only people who fill in the form or the booking page themselves get real email. The simulated test leads and the dormant reactivation list never do, and the daily limit stops a public demo from being used to send spam. Every email carries a short note that the business is fictional; edit `src/lib/email.ts` when you re-skin it for a real business.

### Real texts on Telegram in simulation mode

The texts the automation sends (the instant reply, follow-ups, booking confirmation, reminders and every AI answer) can also reach a real phone through a Telegram bot, and whatever the person writes to the bot goes to the AI. It is free and needs no approval.

1. In Telegram, open @BotFather, send `/newbot`, pick a name and a username ending in `bot`, and copy the token it gives you.
2. Set `TELEGRAM_BOT_TOKEN=<that token>` and deploy.
3. Open `https://<your-site>/api/telegram?setup=1&key=<CONSOLE_KEY>` once. It connects the bot to the site and shows the bot's username.

After filling in the form (or booking online), the thank-you page shows a "Get my messages on Telegram" button. Tapping it opens the bot, links that chat to the person's lead, and replays the texts sent so far. Only people who use the form get real messages; the simulated leads never do.

In live mode GoHighLevel sends all emails and texts instead.

## Live mode (GoHighLevel)

1. Finish [01-ghl-setup.md](01-ghl-setup.md) and fill the `GHL_*` variables in `.env.local`.
2. GHL must reach your webhooks, so the app needs a public HTTPS URL. Pick one:

| Option | Stable URL? | Notes |
|---|---|---|
| **Cloudflare quick tunnel** `cloudflared tunnel --url http://localhost:3000` | No: changes on every restart | Free, no account. Good while building; update the GHL webhook URLs whenever it changes. |
| **ngrok** `ngrok http 3000` | With a free static domain | Needs a free ngrok account. |
| **Vercel** | Yes | See below. Needs the shared Redis store. |
| **Railway / Render / Fly.io** | Yes | Deploy as a normal Node service: build `npm run build`, start `npm start`. |

3. Set `PUBLIC_URL` and run `npm run ghl:check`. It prints the exact webhook URL format.
4. Paste the webhook URLs into the workflow actions ([02-workflows.md](02-workflows.md)).

## Hosting

### A single Node server (Railway, Render, Fly.io, a VPS)

The engine keeps its state in memory (saved to `.data/state.json`) and pushes live updates to the console over Server-Sent Events. One long-running process is all it needs.

- Mount a persistent volume at `.data/` if the board should survive redeploys.
- Render's free tier sleeps after inactivity, so the first request after a nap is slow and the board starts empty. Use a paid instance, or open the console a few minutes before a demo.

### Vercel

Vercel can run several copies of the app at once, each with its own memory. Add a shared Redis store so every copy sees the same leads:

1. In the Vercel project: **Storage → Create Database → Upstash for Redis** (the free plan is enough), in the same region as the functions (Washington, D.C. / `iad1` by default), and connect it to the project. Vercel adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` automatically.
2. Add the other environment variables (`GEMINI_API_KEY`, `CONSOLE_KEY`, and optionally `SMTP_*`) under **Settings → Environment Variables**.
3. Deploy (`vercel deploy --prod`, or connect the Git repository).

Without the Redis store the app still runs on Vercel, but a page can occasionally reach a copy that hasn't seen the newest leads. The app also keeps each function running until its follow-up steps (instant reply, AI turn, automation steps due within the next minute) have finished, so speed-to-lead stays at a couple of seconds.

### On any public deployment

Set `CONSOLE_KEY`. The console then asks for it once (the browser remembers it), and its API refuses requests without it. This matters in live mode, where the console shows real contact names and phone numbers. The landing page, booking page and lead form stay public.

## Health checks

- `GET /api/health`: mode, AI engine, which GHL variables are set, whether real email is on.
- `GET /api/ghl/webhook`: open it in a browser to confirm the public URL reaches the app.
- `npm run ghl:check`: verifies fields, tags, pipeline stages and calendar slots inside GHL.
- `LOG_WEBHOOKS=1`: prints every incoming GHL payload to the server log.

## Switching modes during a demo

| Need | Do |
|---|---|
| GHL or the tunnel misbehaves | Set `DEMO_MODE=simulation`, restart (about 5 s). Every workflow is emulated in-process. |
| AI is slow, unavailable or out of free quota | Nothing to do: the rules engine answers automatically. **retry** on the AI menu switches back; or pick another model in the menu. |
| Long waits between steps | **Time-warp → Manual**, then use **Run** on each step when you want it. |
| Start clean | **Reset** (clears the board and re-seeds the 8 cold leads used by the reactivation campaign). |
