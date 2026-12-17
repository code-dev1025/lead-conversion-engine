# 1. GoHighLevel sub-account setup

This guide builds everything the demo needs inside GoHighLevel (GHL). Follow it top to bottom; each step lists the exact menu names. When you are done, `npm run ghl:check` verifies the result.

Estimated time: 2–3 hours for the first build.

> **Before you start: SMS needs a registered number.** Read section 1.8 first. Real SMS to US phones needs an A2P 10DLC-registered number (or a verified toll-free number). If the sub-account doesn't have one yet, everything else still works: real GHL runs use the **Live Chat widget + email**, and the Control Room simulation shows the SMS side.

---

## 1.1 Account and sub-account

1. Sign in to your GHL agency account.
2. Agency view → **Sub-Accounts** → **+ Create Sub-Account** → "Blank". Name it **Solenne Aesthetics (Demo)**.
   - Time zone: **America/Phoenix** (Arizona: no daylight saving, which keeps reminder times simple).
   - Address: `7014 E Camelback Rd, Suite 210, Scottsdale, AZ 85251` (fictional).
3. Switch into the sub-account. Everything below happens inside it.

## 1.2 Private Integration token (API access)

1. Sub-account **Settings → Private Integrations → Create new Integration**.
2. Name: `Lead Engine Middleware`. Select these scopes:

   | Area | Scopes |
   |---|---|
   | Contacts | `contacts.readonly`, `contacts.write` |
   | Custom fields | `locations/customFields.readonly`, `locations/customFields.write` |
   | Tags | `locations/tags.readonly`, `locations/tags.write` |
   | Conversations | `conversations.readonly`, `conversations/message.readonly`, `conversations/message.write` |
   | Calendars | `calendars.readonly`, `calendars/events.readonly`, `calendars/events.write` |
   | Opportunities | `opportunities.readonly`, `opportunities.write` |

3. Copy the token **once** (GHL shows it only at creation) into `.env.local` as `GHL_PRIVATE_TOKEN`.
4. Location ID: **Settings → Business Profile** (or copy it from the browser URL `/location/<ID>/...`). Put it in `GHL_LOCATION_ID`.

## 1.3 Custom fields and tags (automated)

```bash
npm run ghl:setup
```

This creates the 13 contact custom fields and 11 tags below. It is safe to run again.

| Custom field | Type | Written by |
|---|---|---|
| Treatment Interest | Text | form intake |
| Lead Message | Large text | form intake |
| AI Lead Score | Number | AI middleware |
| AI Qualification Status | Text: `pending` / `qualified` / `not_eligible` / `needs_review` | AI middleware |
| AI Summary | Large text | AI middleware |
| AI Next Best Action | Text | AI middleware |
| Treatment Timeline | Text: `asap` / `two_weeks` / `month` / `quarter` / `researching` | AI middleware |
| Budget Fit | Text: `aligned` / `flexible` / `below` / `unknown` | AI middleware |
| Prior Treatment | Text: `yes` / `no` | AI middleware |
| Pregnant or Nursing | Text: `yes` / `no` | AI middleware |
| Medical Flags | Large text | AI middleware |
| Preferred Times | Text | AI middleware |
| Speed to Lead Seconds | Number | AI middleware |

All fields are plain text/number on purpose: GHL's API cannot create dropdown options, and text fields keep workflow filters simple.

**Tags (the contract between the AI and the workflows):**

| Tag | Meaning | Triggers |
|---|---|---|
| `lead-new` | new inbound lead | WF1 |
| `src-website` | came from the website form | – |
| `ai-qualified` | passed screening + score ≥ 60 | WF3 |
| `ai-not-eligible` | failed safety screening | WF3 |
| `ai-needs-review` | medical flag found | WF3 |
| `needs-human` | AI handed the conversation to staff | WF3 |
| `ai-booked` | AI booked an appointment | – |
| `no-show-recovered` | a no-show was rebooked | – |
| `reactivate` | add to start the reactivation campaign | WF7 |
| `reactivated` | a cold lead booked again | – |
| `opted-out` | replied STOP | – |

## 1.4 Pipeline

**Opportunities → Pipelines → + Create new pipeline** → name **Patient Acquisition**. Stages, in this order (names must match exactly for `ghl:check`):

1. New Lead
2. Contacted
3. Engaged
4. Qualified
5. Booked
6. Confirmed
7. Showed
8. Won – Treatment Sold
9. No-Show
10. Not Eligible
11. Nurture / Dormant

## 1.5 Calendar

**Calendars → Calendar Settings → + New Calendar → Personal Booking** (any single-provider type works).

| Setting | Value |
|---|---|
| Name | Free Consultation |
| Duration | 30 minutes |
| Availability | Mon–Sat, 9:00–18:00 |
| Time zone | America/Phoenix |
| Slot interval | 30 minutes |
| Minimum scheduling notice | 2 hours |
| **Auto-confirm new calendar meetings** | **OFF**: bookings start as *Unconfirmed/New*, so "Reply C to confirm" means something |
| **Notifications tab** | turn **off** the built-in SMS/email notifications: workflows WF4/WF5 send them (otherwise leads get duplicates) |

Copy the calendar ID (from the calendar's URL or **Share** link) into `GHL_CALENDAR_ID`.

## 1.6 Chat widget (the live channel for the demo)

1. **Sites → Chat Widget → + New** (or edit the default).
2. Mode: **Live Chat** (not SMS chat: SMS mode needs a registered number).
3. Style it with the brand colors: `#2B2024` (espresso) and `#C8A97E` (champagne). Greeting: "Hi! I'm Sophie, the Solenne concierge. Questions about a treatment?"
4. **Get Code**: copy the `data-widget-id` value into `NEXT_PUBLIC_GHL_CHAT_WIDGET_ID`. The landing page then shows the widget.

## 1.7 Email

**Settings → Email Services**: the default LeadConnector email works for the demo (it sends from a shared domain). Set the "From name" to *Sophie at Solenne*. New accounts have a sending ramp-up, which is fine at demo volume.

## 1.8 SMS: sending real texts

| Option | Ready to send? | Notes |
|---|---|---|
| A2P-registered number already in your agency | **Right away** | Assign it to this sub-account (LC Phone). The fastest route. |
| New US local number + A2P 10DLC | After review | Brand + campaign review takes days. Sole-proprietor verification needs a US/Canada mobile for the OTP. Unregistered US traffic is blocked by carriers. |
| US toll-free + verification | After review | Verification can take several weeks. |
| Live Chat widget + email | **Right away** | Works with no phone number. The same workflows also listen for SMS. |

SMS is fully built: WF1–WF8 send SMS, and the Control Room simulation shows it. Once a registered number is on the sub-account, real texts go out with no code changes.

## 1.9 Conversation AI (only for `AI_REPLY_MODE=native`)

See [03-conversation-ai.md](03-conversation-ai.md). The default `custom` mode does not need it.

## 1.10 Workflows

Build WF1–WF8 from [02-workflows.md](02-workflows.md). **Publish** each one.

## 1.11 Verify

```bash
npm run ghl:check
```

Fix anything marked ✗. Then run one end-to-end test with your own email and phone: submit the landing-page form and follow the lead in the Control Room.

## 1.12 Snapshot (hand-over)

When the demo works: Agency view → **Account Snapshots → + Create New Snapshot** → select the sub-account → include automations, calendars, custom fields, pipelines, Conversation AI. Share it with **⋯ → Share Snapshot** (choose *Assets Protected* if you want to keep the build yours until paid). Contacts and conversations are never included.
