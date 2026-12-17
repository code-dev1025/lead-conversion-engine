/**
 * The lead-conversion engine.
 *
 * Division of labour in LIVE mode:  middleware = brain, GoHighLevel = muscles.
 *   - GHL workflows send the instant SMS/email, reminders, no-show and reactivation sequences.
 *   - This engine reads replies, qualifies and scores with AI, writes results back to GHL
 *     (custom fields + tags that trigger GHL workflows), and in "custom" reply mode texts
 *     back and books appointments through the GHL API.
 *
 * In SIMULATION mode the engine also emulates the eight GHL workflows in-process, so the
 * whole lifecycle can be demonstrated with no external services.
 */
import { track } from "../background";
import { BUSINESS, treatmentById, type TreatmentId } from "../business";
import { config } from "../config";
import { store, uid, normalizePhone } from "../store";
import { T } from "../templates";
import { DAY, HOUR, MIN, fmtSlot, isoWithOffset } from "../time";
import { bookableSlots, simSlots } from "../calendar";
import { score, qualificationStatus } from "../scoring";
import { aiOptions, currentAi, decide, engineLabel, personaReply } from "../ai/brain";
import { mergeFields } from "../ai/scripted";
import type { BrainContext } from "../ai/context";
import { ghl } from "../ghl/client";
import { TAGS, type FieldId } from "../ghl/fields";
import { sendSms, sendEmail, notifyStaff, errMsg } from "./channels";
import { schedule, cancelJobs, setRunner, runJobNow } from "./jobs";
import { SCENARIO_PEOPLE, DORMANT_LEADS, fakePhone, emailFor } from "./seed";
import {
  STAGES,
  EMPTY_FIELDS,
  type Lead,
  type PublicState,
  type ScenarioId,
  type ScheduledJob,
  type SlotRef,
  type Stage,
  type WorkflowId,
  type JobKind,
  type GhlChannel,
  channelOf,
  ghlChannelFrom,
} from "../types";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const jitter = (a: number, b: number) => a + Math.random() * (b - a);
const isLive = (lead?: Lead) => config.mode === "live" && (!lead || lead.origin === "live");

// Per-lead serialization so two quick texts don't produce two overlapping AI turns.
const g = globalThis as unknown as { __leadLocks?: Map<string, Promise<unknown>>; __engineBooted?: boolean };
const locks = (g.__leadLocks ??= new Map());
function withLock<T>(leadId: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(leadId) ?? Promise.resolve();
  const next: Promise<T> = prev.catch(() => {}).then(fn);
  track(next);
  locks.set(leadId, next);
  void next.finally(() => {
    if (locks.get(leadId) === next) locks.delete(leadId);
  });
  return next;
}

// ===========================================================================
// Intake
// ===========================================================================
export interface NewLeadInput {
  firstName: string;
  lastName?: string;
  phone: string;
  email?: string;
  treatment: TreatmentId;
  message?: string;
  source?: string;
  scenario?: ScenarioId;
}

function newLead(input: NewLeadInput, origin: Lead["origin"]): Lead {
  const now = Date.now();
  return {
    id: uid(),
    firstName: input.firstName.trim(),
    lastName: (input.lastName ?? "").trim(),
    phone: normalizePhone(input.phone),
    email: (input.email ?? "").trim(),
    source: input.source ?? "Website form",
    message: input.message?.trim() || undefined,
    createdAt: now,
    updatedAt: now,
    lastActivityAt: now,
    stage: "new",
    qualification: "pending",
    score: 0,
    scoreReasons: [],
    fields: { ...EMPTY_FIELDS, treatment: input.treatment },
    replyCount: 0,
    pastAppointments: [],
    tags: [TAGS.newLead, TAGS.srcWebsite],
    aiPaused: false,
    optedOut: false,
    thinking: false,
    scenario: input.scenario,
    autoplay: Boolean(input.scenario),
    dormant: false,
    reactivated: false,
    recoveredNoShow: false,
    value: treatmentById(input.treatment)?.avgTicket ?? 0,
    origin,
  };
}

export async function createLead(input: NewLeadInput, opts: { skipSpeedToLead?: boolean } = {}): Promise<Lead> {
  boot();
  const origin = config.mode === "live" && !input.scenario ? "live" : "simulation";
  const lead = store.addLead(newLead(input, origin));
  rescore(lead, null);
  store.log(lead.id, "form", `Form submitted · ${lead.source}`, {
    detail: `${lead.firstName} ${lead.lastName} · ${treatmentById(input.treatment)?.name}${lead.message ? ` · "${lead.message}"` : ""}`,
  });

  if (opts.skipSpeedToLead) return lead;
  if (origin === "live") void track(liveIntake(lead));
  else void track(simSpeedToLead(lead));
  return lead;
}

/** LIVE: push the contact into GHL and tag it; GHL WF1 does the instant follow-up. */
async function liveIntake(lead: Lead) {
  try {
    const { contactId, isNew } = await ghl.upsertContact({
      firstName: lead.firstName,
      lastName: lead.lastName,
      email: lead.email,
      phone: lead.phone,
      source: lead.source,
      fields: { treatment: treatmentById(lead.fields.treatment)?.short ?? null, leadMessage: lead.message ?? null },
    });
    store.updateLead(lead.id, { ghlContactId: contactId });
    store.log(lead.id, "crm", `${isNew ? "Contact created" : "Existing contact updated"} in GoHighLevel`, { detail: `contactId ${contactId}`, workflow: "WF1" });
    await ghl.addTags(contactId, [TAGS.newLead, TAGS.srcWebsite]);
    store.log(lead.id, "crm", `Tagged "${TAGS.newLead}" → WF1 Speed-to-Lead triggered`, { workflow: "WF1" });
  } catch (err) {
    store.log(lead.id, "warning", "Could not create the contact in GHL", { detail: errMsg(err) });
    return;
  }
  // Watchdog: GHL WF1 reports back via webhook when its first SMS goes out.
  setTimeout(() => {
    const l = store.lead(lead.id);
    if (l && !l.firstResponseAt)
      store.log(l.id, "warning", "No first-touch confirmation from GHL after 75s", {
        detail: "Check that WF1 is published and its last step is the webhook to /api/ghl/webhook?event=first_touch_sent",
      });
  }, 75_000).unref?.();
}

/** SIMULATION: emulate GHL WF1 Speed-to-Lead with realistic processing latency. */
async function simSpeedToLead(lead: Lead) {
  await sleep(jitter(250, 450));
  store.log(lead.id, "crm", `Contact created · tagged "${TAGS.newLead}"`, { workflow: "WF1" });
  await sleep(jitter(200, 400));
  store.log(lead.id, "stage", `Opportunity created → New Lead · $${lead.value.toLocaleString()}`, { workflow: "WF1" });
  await sleep(jitter(900, 1800)); // carrier + workflow latency
  const l = store.lead(lead.id);
  if (!l) return;
  await sendSms(l, T.instantSms(l), { workflow: "WF1" });
  const firstResponseAt = Date.now();
  store.updateLead(l.id, { firstResponseAt, speedToLeadMs: firstResponseAt - l.createdAt });
  store.log(l.id, "sms", `Instant SMS sent in ${((firstResponseAt - l.createdAt) / 1000).toFixed(1)}s`, { detail: "Target: under 60 seconds", workflow: "WF1" });
  setStage(l, "contacted", "WF1");
  await sleep(jitter(250, 500));
  await sendEmail(l, T.welcomeEmail(l), { workflow: "WF1" });
  store.log(l.id, "email", "Welcome email sent", { workflow: "WF1" });
  notifyStaff(l, T.staffAlert(l), "WF1");
  store.log(l.id, "notify", "Front desk notified (internal SMS)", { workflow: "WF1" });
  schedule(l.id, "nudge", 5 * MIN, "Follow-up SMS if no reply", "WF1", { step: 1 });
  afterOutbound(l);
}

// ===========================================================================
// Inbound messages and the AI turn
// ===========================================================================
export async function inbound(
  leadId: string,
  text: string,
  opts: { ghlMessageId?: string; at?: number; channel?: GhlChannel } = {},
) {
  boot();
  const lead = store.lead(leadId);
  if (!lead || !text.trim()) return;
  if (opts.channel) store.updateLead(leadId, { replyChannel: opts.channel });
  if (opts.ghlMessageId && store.messagesFor(leadId).some((m) => m.ghlMessageId === opts.ghlMessageId)) return; // duplicate webhook
  store.addMessage({
    leadId,
    direction: "in",
    channel: channelOf(opts.channel ?? lead.replyChannel),
    sender: "lead",
    body: text.trim(),
    ghlMessageId: opts.ghlMessageId,
    at: opts.at,
  });

  const firstReply = !lead.repliedAt;
  store.updateLead(leadId, (l) => {
    l.replyCount++;
    l.repliedAt ??= Date.now();
    l.tags = l.tags.filter((t) => t !== TAGS.newLead);
  });
  store.log(leadId, "reply", firstReply ? "Lead replied for the first time" : "Lead replied", { detail: `"${truncate(text, 120)}"`, workflow: "WF2" });

  // Workflow goals: a reply ends the waiting sequences.
  const stopped = cancelJobs(leadId, ["nudge", "noshow_followup", "nurture_checkin"]);
  if (stopped) store.log(leadId, "goal", "Goal met: lead replied → follow-up sequence stopped", { workflow: lead.stage === "no_show" ? "WF6" : "WF1" });
  if (["new", "contacted", "nurture"].includes(lead.stage)) setStage(lead, "engaged", "WF2");

  await withLock(leadId, () => aiTurn(leadId));
}

function contextFor(lead: Lead): BrainContext {
  if (lead.stage === "no_show" || lead.appointment?.status === "noshow") return "no_show_recovery";
  if (lead.dormant && !lead.appointment) return "reactivation";
  return "reply";
}

async function getSlots(lead: Lead): Promise<SlotRef[]> {
  if (isLive(lead) && config.ghl.calendarId) {
    try {
      return await ghl.freeSlots(Date.now() + 2 * HOUR, Date.now() + 14 * DAY);
    } catch (err) {
      store.log(lead.id, "warning", "Could not load calendar slots from GHL", { detail: errMsg(err) });
      return [];
    }
  }
  return simSlots(Date.now(), 8, lead.id);
}

async function aiTurn(leadId: string) {
  let lead = store.lead(leadId);
  if (!lead) return;
  const lastIn = [...store.messagesFor(leadId)].reverse().find((m) => m.direction === "in")?.body ?? "";

  // Carrier-level opt-out keywords are honoured before any AI runs.
  if (/^\s*(stop|stopall|unsubscribe|cancel|end|quit)\s*$/i.test(lastIn)) return optOut(lead);

  if (lead.aiPaused) {
    store.log(leadId, "handoff", "AI paused: a team member owns this conversation", { workflow: "WF2" });
    return;
  }

  const slots = await getSlots(lead);
  store.updateLead(leadId, { thinking: true });
  const res = await decide({ lead, transcript: store.messagesFor(leadId), slots, now: Date.now(), context: contextFor(lead) });
  lead = store.lead(leadId);
  if (!lead) return;
  store.updateLead(leadId, { thinking: false });
  const d = res.decision;
  store.log(leadId, "ai", `AI read the reply · intent: ${d.intent.replace(/_/g, " ")}`, {
    detail: `${res.engine} · ${res.ms} ms${res.fallbackReason ? ` · fell back: ${res.fallbackReason}` : ""}${res.safetyOverride ? ` · safety rule applied: ${res.safetyOverride}` : ""}\n${d.summary}`,
    workflow: "WF2",
  });

  const prevStatus = lead.qualification;
  store.updateLead(leadId, (l) => {
    l.fields = mergeFields(l.fields, d.extracted);
    l.aiSummary = d.summary;
    l.nextBestAction = d.nextBestAction;
    l.intent = d.intent;
    l.sentiment = d.sentiment;
  });
  rescore(lead, prevStatus);
  lead = store.lead(leadId)!;

  // Safety rules override the model's chosen action.
  let action = d.action;
  let reply = d.reply.trim();
  if (lead.qualification === "not_eligible" && prevStatus !== "not_eligible") action = "mark_not_eligible";
  else if (action === "mark_not_eligible" && lead.stage === "not_eligible") action = "none"; // already routed
  if (lead.qualification === "needs_review" && prevStatus !== "needs_review" && action !== "handoff") {
    action = "handoff";
    reply = T.handoff(lead);
  }

  void track(pushToGhl(lead));

  if (isLive(lead) && config.aiReplyMode === "native") {
    // GHL Conversation AI writes the replies and books; the middleware scores, routes,
    // and performs the silent actions the bot can't (confirm via API, staff handoff).
    if (action === "handoff") await handoff(lead, "");
    if (action === "confirm_appointment" && lead.appointment?.ghlEventId) {
      await ghl.setAppointmentStatus(lead.appointment.ghlEventId, "confirmed").catch(() => {});
      store.updateLead(lead.id, (l) => (l.appointment!.status = "confirmed"));
      setStage(lead, "confirmed", "WF5");
      store.log(lead.id, "booking", "Appointment confirmed by lead (status set via API)", { workflow: "WF5" });
    }
    return;
  }

  const ai = { sender: "ai" as const, workflow: "WF2" as WorkflowId };
  switch (action) {
    case "opt_out":
      return optOut(lead);
    case "handoff":
      return handoff(lead, reply || T.handoff(lead));
    case "mark_not_eligible": {
      if (reply) await sendSms(lead, reply, ai);
      await sleep(600);
      await sendSms(lead, T.notEligible(lead), { workflow: "WF3" });
      cancelJobs(lead.id, ["nudge", "reminder_24h", "reminder_2h", "appointment_outcome"]);
      setStage(lead, "not_eligible", "WF3");
      schedule(lead.id, "nurture_checkin", 90 * DAY, "Nurture check-in", "WF7");
      break;
    }
    case "offer_slots": {
      const offered = d.offeredSlotIds.map((id) => slots.find((s) => s.id === id)).filter((s): s is SlotRef => Boolean(s));
      store.updateLead(lead.id, { lastOfferedSlots: offered.length ? offered : slots.slice(0, 3) });
      await sendSms(lead, reply, ai);
      store.log(lead.id, "booking", `AI offered ${offered.length || 3} consultation times`, { detail: (offered.length ? offered : slots.slice(0, 3)).map((s) => s.label).join(" · "), workflow: "WF2" });
      break;
    }
    case "book_slot": {
      const slot = slots.find((s) => s.id === d.slotId);
      if (!slot) {
        // The chosen time is no longer free (or the id is unknown): offer the nearest alternatives.
        const wanted = lead.lastOfferedSlots?.find((s) => s.id === d.slotId);
        const alts = slots.slice(0, 2);
        store.updateLead(lead.id, { lastOfferedSlots: alts });
        store.log(lead.id, "booking", wanted ? `Requested time just got taken: ${wanted.label}` : "Requested time not available", { workflow: "WF2" });
        await sendSms(lead, alts.length ? T.slotTaken(lead, alts.map((a) => a.label)) : "What days and times usually work best for you? I'll check our calendar.", ai);
        break;
      }
      if (reply) await sendSms(lead, reply, ai);
      await bookSlot(lead, slot, "AI concierge");
      break;
    }
    case "confirm_appointment":
      await confirmAppointment(lead.id, reply);
      break;
    case "cancel_appointment":
      await cancelAppointment(lead, reply);
      break;
    default:
      if (reply) await sendSms(lead, reply, ai);
  }
  afterOutbound(store.lead(leadId)!);
}

function rescore(lead: Lead, prevStatus: Lead["qualification"] | null) {
  const before = lead.score;
  const { score: s, reasons } = score(lead);
  const status = qualificationStatus(lead);
  store.updateLead(lead.id, { score: s, scoreReasons: reasons, qualification: status });
  if (prevStatus === null) return;
  if (s !== before) store.log(lead.id, "score", `Lead score ${before} → ${s}`, { detail: reasons.join(" · "), workflow: "WF2" });
  if (status !== prevStatus) {
    const l = store.lead(lead.id)!;
    if (status === "qualified") {
      addTag(l, TAGS.qualified);
      store.log(l.id, "score", "Qualified: passed eligibility & score threshold", { detail: `Score ${s}/100`, workflow: "WF3" });
      if (["new", "contacted", "engaged", "nurture"].includes(l.stage)) setStage(l, "qualified", "WF3");
    } else if (status === "not_eligible") {
      addTag(l, TAGS.notEligible);
      store.log(l.id, "score", "Not eligible: failed safety screening", { workflow: "WF3" });
    } else if (status === "needs_review") {
      addTag(l, TAGS.needsReview);
      store.log(l.id, "handoff", "Needs clinical review: medical flag detected", { detail: l.fields.medicalFlags.join(", "), workflow: "WF3" });
    }
  }
}

async function handoff(lead: Lead, reply: string) {
  if (reply) await sendSms(lead, reply, { sender: "ai", workflow: "WF2" });
  store.updateLead(lead.id, { aiPaused: true });
  addTag(lead, TAGS.needsHuman);
  notifyStaff(lead, `🩺 Handoff: ${lead.firstName} ${lead.lastName} needs a team member. ${lead.aiSummary ?? ""}`, "WF3");
  store.log(lead.id, "handoff", "Handed off to staff · AI paused for this contact", { detail: lead.nextBestAction, workflow: "WF3" });
  if (isLive(lead) && lead.ghlContactId) await ghl.addTags(lead.ghlContactId, [TAGS.needsHuman]).catch(() => {});
}

async function optOut(lead: Lead) {
  if (!isLive(lead)) await sendSms(lead, T.optOutAck(), { workflow: "WF2" }); // GHL sends its own STOP confirmation
  store.updateLead(lead.id, { optedOut: true, autoplay: false });
  addTag(lead, TAGS.optedOut);
  store.state.jobs.filter((j) => j.leadId === lead.id).forEach((j) => store.removeJob(j.id));
  store.log(lead.id, "optout", "Opted out (STOP) · all automations stopped, DND on", { workflow: "WF2" });
  setStage(lead, "nurture", "WF2");
}

// ===========================================================================
// Appointments
// ===========================================================================
export async function bookSlot(lead: Lead, slot: SlotRef, by: string) {
  let ghlEventId: string | undefined;
  if (isLive(lead)) {
    try {
      const appt = await ghl.createAppointment({
        contactId: lead.ghlContactId!,
        startIso: isoWithOffset(slot.start),
        endIso: isoWithOffset(slot.end),
        title: `Consultation · ${lead.firstName} ${lead.lastName} · ${treatmentById(lead.fields.treatment)?.short ?? ""}`,
      });
      ghlEventId = appt.id;
    } catch (err) {
      store.log(lead.id, "warning", "GHL rejected the booking", { detail: errMsg(err), workflow: "WF4" });
      const alts = (await getSlots(lead)).filter((s) => s.start !== slot.start).slice(0, 2);
      store.updateLead(lead.id, { lastOfferedSlots: alts });
      await sendSms(lead, T.slotTaken(lead, alts.map((a) => a.label)), { sender: "ai", workflow: "WF2" });
      return;
    }
  }
  applyBooking(lead, { start: slot.start, end: slot.end, ghlEventId }, by);
  if (isLive(lead)) {
    if (lead.ghlContactId) await ghl.addTags(lead.ghlContactId, [TAGS.aiBooked]).catch(() => {});
    store.log(lead.id, "booking", "Appointment created in GHL calendar → WF4 confirmations firing", { detail: `eventId ${ghlEventId}`, workflow: "WF4" });
  } else {
    await simBookingConfirmations(store.lead(lead.id)!);
  }
}

/** Shared bookkeeping for a new booking (AI, staff, or a GHL-originated booking). */
function applyBooking(lead: Lead, a: { start: number; end: number; ghlEventId?: string; status?: "booked" | "confirmed" }, by: string) {
  const prev = lead.appointment;
  const wasNoShow = lead.stage === "no_show" || prev?.status === "noshow";
  store.updateLead(lead.id, (l) => {
    if (prev) l.pastAppointments.push(prev);
    l.appointment = {
      id: uid(),
      ghlEventId: a.ghlEventId,
      start: a.start,
      end: a.end,
      status: a.status ?? "booked",
      title: `${BUSINESS.offer} · ${treatmentById(l.fields.treatment)?.short}`,
      rescheduledFrom: prev?.id,
    };
    l.lastOfferedSlots = undefined;
  });
  addTag(lead, TAGS.aiBooked);
  setStage(lead, a.status === "confirmed" ? "confirmed" : "booked", "WF4");
  store.log(lead.id, "booking", `Consultation booked · ${fmtSlot(a.start)}`, { detail: `Booked by ${by}`, workflow: "WF4" });
  cancelJobs(lead.id, ["nudge", "noshow_followup", "nurture_checkin", "reminder_24h", "reminder_2h", "appointment_outcome"]);
  if (wasNoShow) {
    store.updateLead(lead.id, { recoveredNoShow: true });
    addTag(lead, TAGS.noShowRecovered);
    store.log(lead.id, "noshow", "No-show recovered: rebooked automatically", { workflow: "WF6" });
  }
  if (lead.dormant && !lead.reactivated) {
    store.updateLead(lead.id, { reactivated: true });
    addTag(lead, TAGS.reactivated);
    store.log(lead.id, "reactivation", `Dormant lead reactivated · $${lead.value.toLocaleString()} back in pipeline`, { workflow: "WF7" });
  }
  rescore(store.lead(lead.id)!, store.lead(lead.id)!.qualification);
}

/** SIMULATION: GHL WF4 (confirmation) + WF5 (reminder chain). */
async function simBookingConfirmations(lead: Lead) {
  const appt = lead.appointment!;
  await sleep(700);
  await sendSms(lead, T.bookedSms(lead, appt.start), { workflow: "WF4" });
  await sendEmail(
    lead,
    { ...T.bookedEmail(lead, appt.start), invite: { start: appt.start, end: appt.end, title: `Consultation at ${BUSINESS.name}`, uid: appt.id } },
    { workflow: "WF4" },
  );
  store.log(lead.id, "sms", "Booking confirmation sent (SMS + email + calendar invite)", { workflow: "WF4" });
  notifyStaff(lead, `📅 Booked: ${lead.firstName} ${lead.lastName} · ${fmtSlot(appt.start)}`, "WF4");
  scheduleReminder(lead, "reminder_24h");
  afterOutbound(lead);
}

function scheduleReminder(lead: Lead, kind: "reminder_24h" | "reminder_2h" | "appointment_outcome") {
  const appt = lead.appointment!;
  // The first wait is real (booking → 24h before). Later waits are measured on the
  // simulated timeline, because the real clock hasn't advanced to "tomorrow".
  const nominal =
    kind === "reminder_24h" ? Math.max(appt.start - DAY - Date.now(), 10 * MIN) : kind === "reminder_2h" ? 22 * HOUR : 2 * HOUR + (appt.end - appt.start);
  const title = kind === "reminder_24h" ? "24-hour reminder (reply C to confirm)" : kind === "reminder_2h" ? "2-hour reminder" : "Appointment time";
  schedule(lead.id, kind, nominal, title, "WF5", { apptId: appt.id });
}

export async function confirmAppointment(leadId: string, reply = "") {
  const lead = store.lead(leadId);
  if (!lead?.appointment || !["booked", "confirmed"].includes(lead.appointment.status)) return;
  if (isLive(lead) && lead.appointment.ghlEventId) await ghl.setAppointmentStatus(lead.appointment.ghlEventId, "confirmed").catch((e) => store.log(leadId, "warning", "GHL status update failed", { detail: errMsg(e) }));
  store.updateLead(leadId, (l) => (l.appointment!.status = "confirmed"));
  setStage(lead, "confirmed", "WF5");
  store.log(leadId, "booking", "Appointment confirmed by lead", { workflow: "WF5" });
  await sendSms(lead, reply || T.confirmedAck(lead, lead.appointment.start), { sender: reply ? "ai" : "automation", workflow: "WF5" });
}

async function cancelAppointment(lead: Lead, reply: string) {
  if (!lead.appointment) return;
  if (isLive(lead) && lead.appointment.ghlEventId) await ghl.setAppointmentStatus(lead.appointment.ghlEventId, "cancelled").catch(() => {});
  store.updateLead(lead.id, (l) => (l.appointment!.status = "cancelled"));
  cancelJobs(lead.id, ["reminder_24h", "reminder_2h", "appointment_outcome"]);
  setStage(lead, "qualified", "WF4");
  store.log(lead.id, "booking", "Appointment cancelled by lead", { workflow: "WF4" });
  if (reply) await sendSms(lead, reply, { sender: "ai", workflow: "WF2" });
}

export async function markShowed(leadId: string) {
  const lead = store.lead(leadId);
  if (!lead?.appointment) return;
  if (isLive(lead) && lead.appointment.ghlEventId) await ghl.setAppointmentStatus(lead.appointment.ghlEventId, "showed").catch((e) => store.log(leadId, "warning", "GHL status update failed", { detail: errMsg(e) }));
  cancelJobs(leadId, ["reminder_24h", "reminder_2h", "appointment_outcome"]);
  store.updateLead(leadId, (l) => (l.appointment!.status = "showed"));
  setStage(lead, "showed", "WF8");
  store.log(leadId, "booking", "Client showed up → post-visit flow", { workflow: "WF8" });
  if (!isLive(lead)) {
    schedule(leadId, "mark_won", 1 * HOUR, "Treatment sold → Won", "WF8");
    schedule(leadId, "review_request", 2 * HOUR, "Review request SMS", "WF8");
  }
}

export async function markNoShow(leadId: string) {
  const lead = store.lead(leadId);
  if (!lead?.appointment) return;
  if (isLive(lead) && lead.appointment.ghlEventId) await ghl.setAppointmentStatus(lead.appointment.ghlEventId, "noshow").catch((e) => store.log(leadId, "warning", "GHL status update failed", { detail: errMsg(e) }));
  cancelJobs(leadId, ["reminder_24h", "reminder_2h", "appointment_outcome"]);
  store.updateLead(leadId, (l) => {
    l.appointment!.status = "noshow";
    l.aiPaused = false;
  });
  setStage(lead, "no_show", "WF6");
  store.log(leadId, "noshow", "Marked no-show → recovery sequence started", { workflow: "WF6" });
  if (!isLive(lead)) schedule(leadId, "noshow_followup", 15 * MIN, "“We missed you” SMS", "WF6", { step: 1 });
}

// ===========================================================================
// Online booking page (/book)
// ===========================================================================
export type OnlineBookingError = "slot_taken" | "not_found" | "opted_out" | "live_mode";

/** What the booking page may show about a lead: first name and their booking, nothing else. */
export function bookingView(leadId: string) {
  const lead = store.lead(leadId);
  if (!lead) return null;
  const a = lead.appointment;
  return {
    firstName: lead.firstName,
    treatment: lead.fields.treatment,
    appointment: a && ["booked", "confirmed"].includes(a.status) ? { start: a.start, end: a.end, status: a.status, label: fmtSlot(a.start) } : null,
  };
}

/**
 * A visitor picks a time on the booking page. With leadId it books (or moves) that lead's
 * appointment; otherwise it creates the lead first. The same confirmations, reminders and
 * pipeline moves run as when the AI books by text.
 */
export async function bookOnline(
  start: number,
  who: { leadId: string } | { contact: NewLeadInput },
): Promise<{ ok: true; leadId: string; label: string } | { ok: false; error: OnlineBookingError }> {
  boot();
  if (config.mode === "live") return { ok: false, error: "live_mode" };
  const slot = bookableSlots().find((s) => s.start === start);
  if (!slot) return { ok: false, error: "slot_taken" };

  let lead: Lead | undefined;
  if ("leadId" in who) {
    lead = store.lead(who.leadId);
    if (!lead) return { ok: false, error: "not_found" };
    if (lead.optedOut) return { ok: false, error: "opted_out" };
  } else {
    lead = await createLead({ ...who.contact, source: "Online booking page" }, { skipSpeedToLead: true });
  }
  const L = lead;
  const moving = Boolean(L.appointment && ["booked", "confirmed"].includes(L.appointment.status));
  await withLock(L.id, async () => {
    store.log(L.id, "booking", moving ? "Lead moved their appointment on the booking page" : "Lead picked a time on the online booking page", {
      detail: slot.label,
      workflow: "WF4",
    });
    if (moving && L.appointment) store.updateLead(L.id, (l) => (l.appointment!.status = "cancelled"));
    await bookSlot(store.lead(L.id)!, slot, "the client (online booking page)");
    const fresh = store.lead(L.id)!;
    if (!fresh.firstResponseAt) {
      const at = Date.now();
      store.updateLead(L.id, { firstResponseAt: at, speedToLeadMs: at - fresh.createdAt });
    }
  });
  return { ok: true, leadId: L.id, label: slot.label };
}

/** The lead confirms from the link in their reminder email. */
export async function confirmOnline(leadId: string): Promise<boolean> {
  const lead = store.lead(leadId);
  if (!lead?.appointment || !["booked", "confirmed"].includes(lead.appointment.status)) return false;
  if (lead.appointment.status === "confirmed") return true;
  await withLock(leadId, () => confirmAppointment(leadId));
  return true;
}

// ===========================================================================
// Scheduled steps (simulation)
// ===========================================================================
async function runJob(job: ScheduledJob) {
  const lead = store.lead(job.leadId);
  if (!lead || lead.optedOut) return;
  const step = Number(job.payload?.step ?? 1);
  switch (job.kind) {
    case "nudge": {
      if (lead.repliedAt) return;
      if (step === 1) {
        await sendSms(lead, T.nudge1(lead), { workflow: "WF1" });
        schedule(lead.id, "nudge", 1 * DAY, "Day-1 follow-up email", "WF1", { step: 2 });
      } else if (step === 2) {
        await sendEmail(lead, T.nudge2(lead), { workflow: "WF1" });
        schedule(lead.id, "nudge", 2 * DAY, "Day-3 follow-up SMS", "WF1", { step: 3 });
      } else if (step === 3) {
        await sendSms(lead, T.nudge3(lead), { workflow: "WF1" });
        schedule(lead.id, "nudge", 4 * DAY, "Day-7 break-up SMS", "WF1", { step: 4 });
      } else {
        await sendSms(lead, T.breakup(lead), { workflow: "WF1" });
        setStage(lead, "nurture", "WF1");
        store.log(lead.id, "goal", "No response after 7 days → moved to Nurture (eligible for reactivation)", { workflow: "WF1" });
        return;
      }
      store.log(lead.id, step === 2 ? "email" : "sms", `No reply yet → ${job.title.replace(" if no reply", "")} sent (${job.label})`, { workflow: "WF1" });
      afterOutbound(lead);
      return;
    }
    case "reminder_24h":
    case "reminder_2h": {
      const appt = lead.appointment;
      if (!appt || appt.id !== job.payload?.apptId || !["booked", "confirmed"].includes(appt.status)) return;
      await sendSms(lead, job.kind === "reminder_24h" ? T.reminder24h(lead, appt.start) : T.reminder2h(lead, appt.start), { workflow: "WF5" });
      if (lead.email) await sendEmail(lead, job.kind === "reminder_24h" ? T.reminder24hEmail(lead, appt.start) : T.reminder2hEmail(lead, appt.start), { workflow: "WF5" });
      store.log(lead.id, "reminder", `${job.kind === "reminder_24h" ? "24-hour" : "2-hour"} reminder sent (SMS${lead.email ? " + email" : ""})`, { workflow: "WF5" });
      scheduleReminder(lead, job.kind === "reminder_24h" ? "reminder_2h" : "appointment_outcome");
      afterOutbound(lead);
      return;
    }
    case "appointment_outcome": {
      const appt = lead.appointment;
      if (!appt || appt.id !== job.payload?.apptId) return;
      if (lead.scenario === "no_show" && !lead.recoveredNoShow) return markNoShow(lead.id);
      if (lead.scenario || lead.dormant) return markShowed(lead.id);
      store.log(lead.id, "reminder", "Appointment time reached: mark Showed or No-show", {
        detail: "In GHL the front desk sets the appointment status; that triggers WF6 or WF8.",
        workflow: "WF5",
      });
      return;
    }
    case "noshow_followup": {
      if (lead.stage !== "no_show") return;
      if (step === 1) {
        await sendSms(lead, T.noShow1(lead), { workflow: "WF6" });
        schedule(lead.id, "noshow_followup", 1 * DAY, "Reschedule email", "WF6", { step: 2 });
      } else if (step === 2) {
        await sendEmail(lead, T.noShow2(lead), { workflow: "WF6" });
        schedule(lead.id, "noshow_followup", 2 * DAY, "Final reschedule SMS", "WF6", { step: 3 });
      } else {
        await sendSms(lead, T.noShow3(lead), { workflow: "WF6" });
      }
      store.log(lead.id, step === 2 ? "email" : "sms", `No-show recovery: ${job.title} sent (${job.label})`, { workflow: "WF6" });
      afterOutbound(lead);
      return;
    }
    case "mark_won":
      if (lead.stage !== "showed") return;
      setStage(lead, "won", "WF8");
      store.log(lead.id, "won", `Treatment sold · $${lead.value.toLocaleString()} won`, { workflow: "WF8" });
      return;
    case "review_request":
      await sendSms(lead, T.reviewRequest(lead), { workflow: "WF8" });
      store.log(lead.id, "sms", "Review request sent", { workflow: "WF8" });
      return;
    case "nurture_checkin":
      await sendSms(lead, T.nurtureCheckin(lead), { workflow: "WF7" });
      store.log(lead.id, "sms", `Nurture check-in sent (${job.label})`, { workflow: "WF7" });
      return;
    case "persona_reply":
      return runPersona(lead);
  }
}

// ===========================================================================
// Simulated leads (hands-free scenarios)
// ===========================================================================
const PERSONA_MAX_TURNS = 12;

function afterOutbound(lead: Lead) {
  if (!lead.autoplay || lead.optedOut || (!lead.scenario && !lead.personaOverride)) return;
  if (lead.replyCount >= PERSONA_MAX_TURNS) return;
  cancelJobs(lead.id, ["persona_reply"]);
  schedule(lead.id, "persona_reply", 0, "Lead is typing", "WF2", undefined, { realDelayMs: jitter(3500, 6000) });
}

async function runPersona(lead: Lead) {
  if (lead.thinking) {
    afterOutbound(lead); // wait for the AI turn to finish, then answer the newest text
    return;
  }
  let text: string;
  const transcript = store.messagesFor(lead.id);
  if (lead.personaOverride === "stop") text = "STOP";
  else text = await personaReply(lead.scenario ?? "ideal", { lead, transcript, slots: [], now: Date.now(), context: contextFor(lead) });
  // A real person doesn't send the exact same text twice in a row: treat it as the conversation ending.
  const lastIn = [...transcript].reverse().find((m) => m.direction === "in");
  if (text && lastIn?.body.trim().toLowerCase() === text.trim().toLowerCase()) return;
  if (text) await inbound(lead.id, text);
}

export async function launchScenario(scenario: ScenarioId) {
  boot();
  const people = SCENARIO_PEOPLE[scenario];
  const used = new Set(store.state.leads.map((l) => `${l.firstName} ${l.lastName}`));
  const p = people.find((x) => !used.has(`${x.firstName} ${x.lastName}`)) ?? people[0];
  return createLead({
    firstName: p.firstName,
    lastName: p.lastName,
    phone: fakePhone(),
    email: emailFor(p.firstName, p.lastName),
    treatment: p.treatment,
    message: p.message,
    source: scenario === "price_shopper" ? "Facebook Lead Ad" : scenario === "ghost" ? "Instagram Lead Form" : "Website form",
    scenario,
  });
}

// ===========================================================================
// Reactivation (WF7)
// ===========================================================================
export function seedDormant() {
  if (store.state.leads.some((l) => l.dormant)) return;
  for (const d of DORMANT_LEADS) {
    const lead = newLead(
      { firstName: d.firstName, lastName: d.lastName, phone: fakePhone(), email: emailFor(d.firstName, d.lastName), treatment: d.treatment, source: "Database (past inquiry)" },
      "simulation",
    );
    const since = Date.now() - d.monthsAgo * 30 * DAY;
    Object.assign(lead, {
      createdAt: since,
      lastActivityAt: since,
      stage: "nurture" as Stage,
      dormant: true,
      dormantSince: since,
      tags: ["dormant"],
      replyCount: 1,
      fields: { ...lead.fields, priorTreatment: d.monthsAgo > 10 ? true : null },
      scenario: d.responder === "yes" ? ("ideal" as ScenarioId) : undefined,
      personaOverride: d.responder === "stop" ? ("stop" as const) : undefined,
      autoplay: false,
    });
    const s = score(lead);
    lead.score = s.score;
    lead.scoreReasons = s.reasons;
    store.state.leads.push(lead);
  }
  store.touch();
}

export async function launchReactivation(leadIds?: string[]) {
  boot();
  const targets = store.state.leads.filter((l) =>
    leadIds?.length ? leadIds.includes(l.id) : l.dormant && !l.tags.includes("reactivation-sent") && !l.optedOut,
  );
  for (const lead of targets) {
    if (isLive(lead)) {
      if (!lead.ghlContactId) continue;
      await ghl.addTags(lead.ghlContactId, [TAGS.reactivate]).catch((e) => store.log(lead.id, "warning", "Could not tag contact in GHL", { detail: errMsg(e) }));
      store.updateLead(lead.id, { dormant: true });
      store.log(lead.id, "reactivation", `Tagged "${TAGS.reactivate}" → GHL WF7 reactivation started`, { workflow: "WF7" });
      continue;
    }
    store.updateLead(lead.id, (l) => {
      l.tags = [...new Set([...l.tags, "reactivation-sent"])];
      l.autoplay = Boolean(l.scenario || l.personaOverride);
      l.dormant = true;
    });
    await sendSms(lead, T.reactivation(lead), { workflow: "WF7" });
    store.log(lead.id, "reactivation", "Reactivation offer sent", { detail: BUSINESS.reactivationOffer, workflow: "WF7" });
    afterOutbound(store.lead(lead.id)!);
    await sleep(450);
  }
  return targets.length;
}

// ===========================================================================
// Console actions
// ===========================================================================
export async function setAiPaused(leadId: string, paused: boolean) {
  const lead = store.updateLead(leadId, { aiPaused: paused });
  if (lead) store.log(leadId, "handoff", paused ? "AI paused by staff" : "AI resumed by staff", { workflow: "WF3" });
}

export async function staffReply(leadId: string, text: string) {
  const lead = store.lead(leadId);
  if (!lead) return;
  await sendSms(lead, text, { sender: "staff" });
  store.log(leadId, "sms", "Staff replied manually");
}

export async function runJob_(jobId: string) {
  boot();
  await runJobNow(jobId);
}

export function setTimeWarp(mode: "auto" | "manual") {
  store.state.settings.timeWarp = mode;
  if (mode === "auto") {
    // Re-space anything that piled up while paused so steps don't all fire at once.
    let t = Date.now();
    for (const j of [...store.state.jobs].sort((a, b) => a.dueAt - b.dueAt)) {
      if (j.dueAt < t + 1500) j.dueAt = t += 1500;
    }
  }
  store.touch();
}

export function resetDemo() {
  store.reset();
  seedDormant();
}

// ===========================================================================
// LIVE: GoHighLevel webhooks and sync
// ===========================================================================
export interface GhlEvent {
  event: string;
  wf?: WorkflowId;
  title?: string;
  contactId?: string;
  contact: { firstName?: string; lastName?: string; email?: string; phone?: string; source?: string; treatment?: string };
  message?: string;
  messageType?: string;
  appointment?: { id?: string; start?: number; end?: number; status?: string };
}

export async function handleGhlEvent(e: GhlEvent): Promise<{ ok: boolean; leadId?: string; note?: string }> {
  boot();
  if (!e.contactId) return { ok: false, note: "No contact id in payload" };
  let lead = store.leadByGhlContact(e.contactId) ?? store.leadByPhoneOrEmail(e.contact.phone, e.contact.email);
  if (!lead) {
    // A lead that entered GHL another way (FB lead ad, chat widget, manual import).
    lead = store.addLead({
      ...newLead(
        {
          firstName: e.contact.firstName || "New",
          lastName: e.contact.lastName || "Lead",
          phone: e.contact.phone || "",
          email: e.contact.email || "",
          treatment: matchTreatment(e.contact.treatment) ?? "neurotoxin",
          source: e.contact.source || "GoHighLevel",
        },
        "live",
      ),
      ghlContactId: e.contactId,
    });
    store.log(lead.id, "crm", "Lead discovered via GHL webhook", { detail: e.contact.source });
  } else if (!lead.ghlContactId) {
    store.updateLead(lead.id, { ghlContactId: e.contactId, origin: "live" });
  }
  const wf = e.wf;
  const L = lead;

  switch (e.event) {
    case "first_touch_sent": {
      if (!L.firstResponseAt) {
        const at = Date.now();
        store.updateLead(L.id, { firstResponseAt: at, speedToLeadMs: at - L.createdAt });
        store.log(L.id, "sms", `GHL sent the instant SMS + email in ${((at - L.createdAt) / 1000).toFixed(1)}s`, { detail: "Measured from form submit to WF1 confirmation", workflow: "WF1" });
        setStage(L, "contacted", "WF1");
        void ghl.updateFields(e.contactId, { speedToLead: Math.round((at - L.createdAt) / 1000) }).catch(() => {});
      }
      break;
    }
    case "inbound_message": {
      // Prefer the full text from the Conversations API; the webhook body can be truncated.
      let text = e.message ?? "";
      let msgId: string | undefined;
      let type = e.messageType;
      try {
        const latest = await ghl.latestInbound(e.contactId, L.ghlConversationId);
        if (latest.conversationId && !L.ghlConversationId) store.updateLead(L.id, { ghlConversationId: latest.conversationId });
        if (latest.message?.body) {
          text = latest.message.body;
          msgId = latest.message.id;
          type ??= latest.message.messageType;
        }
      } catch (err) {
        console.warn("[webhook] could not fetch full message, using webhook body:", errMsg(err));
      }
      if (text) await inbound(L.id, text, { ghlMessageId: msgId, channel: ghlChannelFrom(type) });
      break;
    }
    case "appointment_booked":
    case "appointment_confirmed": {
      const status = e.event === "appointment_confirmed" ? "confirmed" : "booked";
      if (e.appointment?.start && (!L.appointment || L.appointment.start !== e.appointment.start)) {
        applyBooking(L, { start: e.appointment.start, end: e.appointment.end ?? e.appointment.start + 30 * MIN, ghlEventId: e.appointment.id, status }, "GHL calendar");
      } else if (L.appointment && status === "confirmed") {
        store.updateLead(L.id, (l) => (l.appointment!.status = "confirmed"));
        setStage(L, "confirmed", "WF5");
        store.log(L.id, "booking", "Appointment confirmed", { workflow: "WF5" });
      }
      break;
    }
    case "appointment_cancelled":
      if (L.appointment) {
        store.updateLead(L.id, (l) => (l.appointment!.status = "cancelled"));
        setStage(L, "qualified", "WF4");
        store.log(L.id, "booking", "Appointment cancelled in GHL", { workflow: "WF4" });
      }
      break;
    case "appointment_showed":
      if (L.appointment) {
        store.updateLead(L.id, (l) => (l.appointment!.status = "showed"));
        setStage(L, "showed", "WF8");
        store.log(L.id, "booking", "Client showed (GHL) → post-visit flow", { workflow: "WF8" });
      }
      break;
    case "appointment_noshow":
      if (L.appointment) {
        store.updateLead(L.id, (l) => (l.appointment!.status = "noshow"));
        setStage(L, "no_show", "WF6");
        store.log(L.id, "noshow", "No-show (GHL) → recovery sequence started", { workflow: "WF6" });
      }
      break;
    case "won":
      setStage(L, "won", "WF8");
      store.log(L.id, "won", `Treatment sold · $${L.value.toLocaleString()} won`, { workflow: "WF8" });
      break;
    default:
      // Generic step report from any workflow (reminders, nudges, reactivation, reviews).
      store.log(L.id, kindFor(e.event), e.title ?? prettyEvent(e.event), { workflow: wf });
  }
  void track(syncLead(L.id));
  return { ok: true, leadId: L.id };
}

/** Pull the GHL conversation so automation/Conversation-AI texts appear in the console. */
export async function syncLead(leadId: string) {
  const lead = store.lead(leadId);
  if (!lead?.ghlContactId || !isLive(lead)) return;
  try {
    const convId = lead.ghlConversationId ?? (await ghl.findConversationId(lead.ghlContactId));
    if (!convId) return;
    if (!lead.ghlConversationId) store.updateLead(leadId, { ghlConversationId: convId });
    const msgs = await ghl.getMessages(convId);
    const existing = store.messagesFor(leadId);
    for (const m of msgs) {
      if (existing.some((x) => x.ghlMessageId === m.id)) continue;
      const at = Date.parse(m.dateAdded) || Date.now();
      const direction = m.direction === "inbound" ? "in" : "out";
      const body = (m.body ?? "").trim();
      // Adopt a message we stored without an id (webhook-delivered inbound) instead of duplicating it.
      const twin = existing.find((x) => !x.ghlMessageId && x.direction === direction && x.body.trim() === body && Math.abs(x.at - at) < 5 * MIN);
      if (twin) {
        twin.ghlMessageId = m.id;
        continue;
      }
      const channel = channelOf(ghlChannelFrom(m.messageType));
      if (!body && channel !== "email") continue;
      store.addMessage({
        leadId,
        direction,
        channel,
        sender: direction === "in" ? "lead" : "automation",
        body: body || "(email)",
        subject: m.meta?.email?.subject,
        ghlMessageId: m.id,
        at,
      });
    }
    store.touch();
  } catch (err) {
    console.warn("[sync] failed", errMsg(err));
  }
}

async function pushToGhl(lead: Lead) {
  if (!isLive(lead) || !lead.ghlContactId) return;
  const f = lead.fields;
  const yn = (b: boolean | null) => (b === null ? null : b ? "yes" : "no");
  const values: Partial<Record<FieldId, string | number | null>> = {
    score: lead.score,
    status: lead.qualification,
    summary: lead.aiSummary ?? null,
    nextAction: lead.nextBestAction ?? null,
    treatment: treatmentById(f.treatment)?.short ?? null,
    timeline: f.timeline,
    budget: f.budgetFit,
    prior: yn(f.priorTreatment),
    pregnancy: yn(f.pregnantOrNursing),
    medical: f.medicalFlags.join(", ") || null,
    preferredTimes: f.preferredTimes,
  };
  try {
    await ghl.updateFields(lead.ghlContactId, values);
    const tags = lead.tags.filter((t) => [TAGS.qualified, TAGS.notEligible, TAGS.needsReview, TAGS.needsHuman] .includes(t as never));
    await ghl.addTags(lead.ghlContactId, tags);
    store.log(lead.id, "crm", "AI results written to GHL contact", { detail: `Score ${lead.score} · ${lead.qualification}${tags.length ? ` · tags: ${tags.join(", ")}` : ""}`, workflow: "WF2" });
  } catch (err) {
    store.log(lead.id, "warning", "Could not write AI results to GHL", { detail: errMsg(err) });
  }
}

// ===========================================================================
// Helpers
// ===========================================================================
function setStage(lead: Lead, stage: Stage, workflow: WorkflowId) {
  const current = store.lead(lead.id);
  if (!current || current.stage === stage) return;
  const from = STAGES.find((s) => s.id === current.stage)?.label;
  const to = STAGES.find((s) => s.id === stage)?.label;
  store.updateLead(lead.id, { stage });
  store.log(lead.id, "stage", `Pipeline: ${from} → ${to}`, { workflow });
}

function addTag(lead: Lead, tag: string) {
  store.updateLead(lead.id, (l) => {
    if (!l.tags.includes(tag)) l.tags.push(tag);
  });
}

function truncate(s: string, n: number) {
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

function matchTreatment(s?: string): TreatmentId | undefined {
  if (!s) return undefined;
  const t = s.toLowerCase();
  return (["neurotoxin", "filler", "laser_hair", "hydrafacial", "chemical_peel", "body_contouring"] as TreatmentId[]).find((id) => {
    const tr = treatmentById(id)!;
    return t.includes(id) || t.includes(tr.short.toLowerCase()) || t.includes(tr.name.toLowerCase());
  });
}

function kindFor(event: string) {
  if (event.includes("reminder")) return "reminder" as const;
  if (event.includes("noshow")) return "noshow" as const;
  if (event.includes("reactivation")) return "reactivation" as const;
  if (event.includes("email")) return "email" as const;
  return "sms" as const;
}

function prettyEvent(event: string) {
  return event.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

export function publicState(): PublicState {
  boot();
  return {
    ...store.state,
    meta: {
      mode: config.mode,
      aiEngine: engineLabel(),
      aiChoice: currentAi(),
      aiOptions: aiOptions(),
      aiReplyMode: config.aiReplyMode,
      business: BUSINESS.name,
      serverTime: Date.now(),
      ghlLocationId: config.mode === "live" ? config.ghl.locationId : undefined,
    },
  };
}

export function boot() {
  if (g.__engineBooted) return;
  g.__engineBooted = true;
  if (!store.state.leads.some((l) => l.dormant)) seedDormant();
}

// Register on every module evaluation so a dev-server hot reload swaps in the latest code.
setRunner(runJob);

export type { JobKind };
