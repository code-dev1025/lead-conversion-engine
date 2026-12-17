# 2. The eight GHL workflows

**Where:** sub-account → **Automation → Workflows → + Create Workflow → Start from scratch.**

**The division of labour:**
- **GHL workflows are the muscles.** They send messages, wait, move pipeline stages, and notify staff.
- **The AI middleware is the brain.** It reads every reply, qualifies and scores the lead, and writes the result back to GHL as custom fields and `ai-*` tags. Those tags trigger the routing workflow.

```
lead ──► GHL (WF1 instant reply) ──► lead replies ──► WF2 webhook ──► AI middleware
                                                                       │ fields + tags
              WF3 routing ◄── tags ◄───────────────────────────────────┘
              WF4/5 booking & reminders ◄── appointment created (AI or calendar link)
              WF6 no-show recovery · WF7 reactivation · WF8 post-visit
```

## Conventions used below

**Webhook actions.** Each workflow ends its key steps with a **Webhook** action (the free one, not the premium *Custom Webhook*). These report to the Control Room and the AI:

- **Method:** POST
- **URL:** `https://<PUBLIC_URL>/api/ghl/webhook?event=<event>&wf=<WF#>&secret=<GHL_WEBHOOK_SECRET>`
- **Custom Data:** `contact_id` = `{{contact.id}}` (always add this one).
- Optional `&title=...` (URL-encoded) sets the line shown in the Control Room timeline.

**Merge fields.** Insert merge fields with the `{ }` picker in the editor. Don't type them by hand: GHL merge fields are case-sensitive. Custom fields appear in the picker under *Contact*.

**Testing.** Use **Test Workflow** while building. To see the exact payload GHL sends, point a webhook at a webhook.site URL once, or set `LOG_WEBHOOKS=1` and watch the server log.

**Workflow settings** (⚙ at the top of each workflow):
- **Allow re-entry:** ON (you'll test with the same contact many times).
- **Time window:** OFF for the demo, so it replies 24/7. In production, consider quiet hours.

---

## WF1 · Speed-to-Lead & Follow-up

**Covers:** respond within 60 seconds · automated SMS and email follow-ups.

**Triggers** (add all that apply):
- **Contact Tag** → *Added* → `lead-new` (the website form adds this tag through the API)
- **Form Submitted** → your GHL form, if you also use GHL forms or funnels
- **Facebook Lead Form Submitted**, if you connect Facebook lead ads

**Settings:** Allow re-entry ON · **Stop on Response ON** (the follow-ups stop the moment the lead replies; WF2 takes over).

| # | Action | Details |
|---|---|---|
| 1 | **Create/Update Opportunity** | Pipeline *Patient Acquisition*, stage **New Lead**, name `{{contact.name}}`, lead value 0 (staff fill it in) |
| 2 | **Send SMS** | Template **T1 Instant SMS** ([04-message-templates.md](04-message-templates.md)) |
| 3 | **Send Email** | Template **T2 Welcome email** |
| 4 | **Internal Notification** | SMS or email to the front desk: template **T3** |
| 5 | **Webhook** | `event=first_touch_sent&wf=WF1` → starts the speed-to-lead stopwatch result in the console |
| 6 | **Create/Update Opportunity** | stage **Contacted** |
| 7 | **Wait** | *A set period of time* · 5 minutes |
| 8 | **Send SMS** | **T4 Nudge 1** |
| 9 | **Webhook** | `event=nudge_sent&wf=WF1&title=Follow-up%20SMS%20%2B5m` |
| 10 | **Wait** | 1 day |
| 11 | **Send Email** | **T5 Nudge 2** |
| 12 | **Wait** | 2 days |
| 13 | **Send SMS** | **T6 Nudge 3** |
| 14 | **Wait** | 4 days |
| 15 | **Send SMS** | **T7 Break-up** |
| 16 | **Create/Update Opportunity** | stage **Nurture / Dormant** |
| 17 | **Remove Contact Tag** | `lead-new` · **Add Contact Tag** `dormant` |

> Speed check: GHL's tag trigger normally fires the first SMS/email within seconds. The Control Room measures the real number (form submit → step 5 webhook).

---

## WF2 · AI Conversation & Qualification

**Covers:** AI conversations · eligibility · qualification · booking.

**Triggers:**
- **Customer Replied** → Reply channel: **SMS**
- **Customer Replied** → Reply channel: **All-in-One Chat** → Chat type: **Live Chat** (the chat widget)
- Optional: **Customer Replied** → **Email**

**Settings:** Allow re-entry **ON** (it must run for every reply).

| # | Action | Details |
|---|---|---|
| 1 | **Webhook** | `event=inbound_message&wf=WF2` · Custom Data: `contact_id` = `{{contact.id}}`, `message` = `{{message.body}}` |

That's the whole workflow. The middleware fetches the **full** message from the Conversations API (the webhook's `message.body` can be cut at about 100 characters), then:

1. extracts the answers and updates the custom fields (*AI Lead Score*, *AI Summary*, …);
2. applies the safety rules and adds `ai-qualified`, `ai-not-eligible`, `ai-needs-review` or `needs-human`;
3. in `custom` mode, replies on the same channel, offers times from the *Free Consultation* calendar and books the chosen slot through the API;
4. confirms appointments when the lead replies **C**.

---

## WF3 · Lead Routing

**Covers:** CRM and pipeline management.

**Triggers:** **Contact Tag** → *Added* → `ai-qualified` · `ai-not-eligible` · `needs-human` (three triggers in one workflow).

Then an **If/Else** with three branches (condition: *Contact Tag* includes …):

| Branch | Actions |
|---|---|
| `ai-qualified` | **Create/Update Opportunity** → stage **Qualified** |
| `ai-not-eligible` | **Create/Update Opportunity** → stage **Not Eligible** · in `native` mode only: **Send SMS** **T8 Not eligible** (in `custom` mode the middleware already sends it) · **Add Contact Tag** `dormant` · **Wait** 90 days · **Send SMS** **T19 Nurture check-in** |
| `needs-human` | **Internal Notification** **T10 Handoff alert** · **Add Task** "Text {{contact.first_name}} back: medical question" (due in 1 hour) · **Assign to User** (a nurse) · **Update Conversation AI Bot and Status** → *sleep* (only if you use native Conversation AI) |

---

## WF4 · Booking Confirmation

**Covers:** appointment booking and confirmation.

**Trigger:** **Appointment Status** → Appointment status: **New** (may show as *Unconfirmed*) · In calendar: **Free Consultation**.

This fires for AI bookings, for bookings through the calendar link, and for staff bookings.

| # | Action | Details |
|---|---|---|
| 1 | **Create/Update Opportunity** | stage **Booked** |
| 2 | **Send SMS** | **T11 Booking confirmation** (uses `{{appointment.start_time}}` and `{{appointment.reschedule_link}}`) |
| 3 | **Send Email** | **T12 Booking confirmation email** |
| 4 | **Internal Notification** | "📅 Booked: {{contact.name}}, {{appointment.start_time}}" |
| 5 | **Webhook** | `event=appointment_booked&wf=WF4` |

---

## WF5 · Appointment Reminders

**Covers:** automated confirmations and reminders.

**Trigger:** **Appointment Status** → **New** · calendar **Free Consultation**. Changing the status later to Confirmed keeps the contact in this workflow. Cancelled, No-show and reschedules remove them, and a reschedule starts a fresh run.

| # | Action | Details |
|---|---|---|
| 1 | **Wait** | *An upcoming appointment or booking* → **24 hours before** · If the date has already passed: *Continue to next action* |
| 2 | **Send SMS** | **T13 24-hour reminder** ("Reply C to confirm") |
| 3 | **Webhook** | `event=reminder_sent&wf=WF5&title=24-hour%20reminder%20sent` |
| 4 | **Wait** | *An upcoming appointment or booking* → **2 hours before** |
| 5 | **Send SMS** | **T15 2-hour reminder** |
| 6 | **Webhook** | `event=reminder_sent&wf=WF5&title=2-hour%20reminder%20sent` |

**"Reply C to confirm":** the middleware sees the reply (through WF2), sets the appointment to **Confirmed** through the API, and answers with **T14**. If you want staff to see it, add a second workflow on **Appointment Status → Confirmed** that sends webhook `event=appointment_confirmed&wf=WF5` and moves the opportunity to **Confirmed**.

---

## WF6 · No-Show Recovery

**Covers:** no-show recovery and rescheduling.

**Trigger:** **Appointment Status** → **No-show** · calendar **Free Consultation**. The front desk sets *No-show* on the appointment, or the Control Room's **No-show** button does it through the API.

**Settings:** **Stop on Response ON** (the AI takes over and rebooks as soon as they reply).

| # | Action | Details |
|---|---|---|
| 1 | **Create/Update Opportunity** | stage **No-Show** |
| 2 | **Webhook** | `event=appointment_noshow&wf=WF6` |
| 3 | **Wait** | 15 minutes |
| 4 | **Send SMS** | **T16 We missed you** |
| 5 | **Wait** | 1 day |
| 6 | **Send Email** | **T17 Reschedule email** |
| 7 | **Wait** | 2 days |
| 8 | **Send SMS** | **T18 Final reschedule SMS** |

When the lead replies, the AI offers new times and books. The new appointment starts WF4/WF5 again, and the middleware adds `no-show-recovered` (shown as **Recovered** in the console).

---

## WF7 · Reactivation & Nurture

**Covers:** lead reactivation.

**Trigger:** **Contact Tag** → *Added* → `reactivate`.

**Settings:** **Stop on Response ON**.

| # | Action | Details |
|---|---|---|
| 1 | **Remove Contact Tag** | `reactivate` (so the campaign can run again later) |
| 2 | **Send SMS** | **T20 Reactivation offer** |
| 3 | **Webhook** | `event=reactivation_sent&wf=WF7&title=Reactivation%20offer%20sent` |
| 4 | **Wait** | 2 days |
| 5 | **Send SMS** | **T21 Reactivation follow-up** |
| 6 | **Wait** | 5 days |
| 7 | **Send Email** | **T22 Reactivation email** |

**How to launch a campaign:** **Contacts** → filter (*Tag is `dormant`*, or *Last activity more than 90 days ago*) → select all → **Bulk Actions → Add Tag** `reactivate`. Use the **drip** option (for example 25 contacts every 10 minutes) so replies arrive at a pace staff can handle.

**Compliance:** only text contacts who opted in and have not replied STOP.

---

## WF8 · Post-Visit & Reviews

**Covers:** pipeline close-out.

**Trigger:** **Appointment Status** → **Showed**.

| # | Action | Details |
|---|---|---|
| 1 | **Create/Update Opportunity** | stage **Showed** |
| 2 | **Webhook** | `event=appointment_showed&wf=WF8` |
| 3 | **Wait** | 2 hours |
| 4 | **Send SMS** | **T23 Review request** (or the built-in **Send Review Request** action) |
| 5 | **Create/Update Opportunity** | stage **Won – Treatment Sold**, status **Won**, lead value = treatment total (staff can edit it) |
| 6 | **Webhook** | `event=won&wf=WF8` |

---

## Event reference (what the webhook endpoint understands)

| `event=` | Sent by | Effect in the middleware |
|---|---|---|
| `first_touch_sent` | WF1 | records speed-to-lead, stage → Contacted, writes *Speed to Lead Seconds* |
| `inbound_message` | WF2 | full AI turn (score, route, reply, book) |
| `appointment_booked` / `appointment_confirmed` / `appointment_cancelled` / `appointment_showed` / `appointment_noshow` | WF4–WF8 | updates the appointment and stage |
| `appointment_status` | any appointment workflow | the status is read from the payload's `calendar.status` |
| `won` | WF8 | stage → Won |
| anything else (`nudge_sent`, `reminder_sent`, …) | any | adds a timeline entry using `title` |

**A contact the middleware hasn't seen** (for example a Facebook lead) is created automatically from the webhook payload.
