/**
 * Offline fallback brain: a deterministic rules engine that follows the same playbook
 * as the Claude concierge. It keeps the demo fully functional with no API key and
 * acts as a safety net if the model API is unreachable mid-demo.
 */
import { BUSINESS, treatmentById, treatmentLabel, TREATMENTS, type TreatmentId } from "../business";
import { missingInfo, type BrainInput, type Slot } from "./context";
import { filterByPreference } from "../calendar";
import { EMPTY_EXTRACTED, type Decision, type Extracted } from "./schema";
import type { Lead, Message, ScenarioId } from "../types";

const has = (s: string, re: RegExp) => re.test(s);
const YES = /\b(yes|yeah|yep|yup|ya|sure|definitely|absolutely|of course|ok|okay|sounds good|correct|i am|i'm 18|18\+)\b/i;

function lastOutbound(transcript: Message[]): string {
  for (let i = transcript.length - 1; i >= 0; i--) {
    if (transcript[i].direction === "out" && transcript[i].channel !== "internal" && transcript[i].channel !== "email") return transcript[i].body.toLowerCase();
  }
  return "";
}

function lastInbound(transcript: Message[]): string {
  for (let i = transcript.length - 1; i >= 0; i--) if (transcript[i].direction === "in") return transcript[i].body;
  return "";
}

function detectTreatment(text: string): TreatmentId | null {
  const t = text.toLowerCase();
  if (/botox|dysport|tox|wrinkle|forehead|crow/.test(t)) return "neurotoxin";
  if (/filler|lip|cheek|jaw/.test(t)) return "filler";
  if (/laser|hair removal/.test(t)) return "laser_hair";
  if (/hydra ?facial|facial/.test(t)) return "hydrafacial";
  if (/peel/.test(t)) return "chemical_peel";
  if (/contour|sculpt|fat|body/.test(t)) return "body_contouring";
  return null;
}

function detectTimeline(t: string): Extracted["timeline"] {
  if (/\b(asap|right away|this week|today|tomorrow|soon as possible|immediately|right now)\b/i.test(t)) return "asap";
  if (/\b(next week|two weeks|2 weeks|couple (of )?weeks|soon)\b/i.test(t)) return "two_weeks";
  if (/\b(month|30 days|few weeks|3 weeks|three weeks)\b/i.test(t)) return "month";
  if (/\b(months|spring|summer|fall|winter|later this year|after the holidays)\b/i.test(t)) return "quarter";
  if (/\b(just looking|researching|research|not sure|no rush|browsing|someday)\b/i.test(t)) return "researching";
  return null;
}

export const MEDICAL = /blood thinner|warfarin|eliquis|accutane|isotretinoin|autoimmune|lupus|allerg|medication|diabet|cancer|chemo|keloid|cold sore|herpes|myasthenia|infection|antibiotic/i;
const LOCAL = /scottsdale|phoenix|tempe|mesa|chandler|gilbert|paradise valley|glendale|peoria|nearby|close by|in town|local|down the street/i;

function pickSlot(text: string, offered: Slot[]): Slot | null {
  if (!offered.length) return null;
  const t = text.toLowerCase();
  const idx = /\b(2nd|second|middle|option 2|#2)\b|^\s*2\s*$/.test(t)
    ? 1
    : /\b(3rd|third|last|option 3|#3)\b|^\s*3\s*$/.test(t)
      ? 2
      : /\b(1st|first|earliest|option 1|#1)\b|^\s*1\s*$/.test(t)
        ? 0
        : -1;
  if (idx >= 0 && offered[idx]) return offered[idx];
  // Match by weekday or time mentioned.
  for (const s of offered) {
    const label = s.label.toLowerCase();
    const day = label.slice(0, 3);
    const time = label.split(" at ")[1]?.replace(/\s/g, "") ?? "";
    if ((t.includes(day) && /\b(mon|tue|wed|thu|fri|sat|sun)/.test(t)) || (time && t.replace(/\s/g, "").includes(time.replace(":00", "")))) return s;
  }
  if (/works|perfect|book (it|me)|sounds good|that one|let's do/.test(t)) return offered[0];
  return null;
}

export function offerText(lead: Lead, slots: Slot[], lead_in = "I can get you in"): string {
  const picks = slots.slice(0, 3).map((s) => s.label);
  const list = picks.length === 1 ? picks[0] : `${picks.slice(0, -1).join(", ")} or ${picks.at(-1)}`;
  return `${lead_in} ${list}. Which works best for you?`;
}

function nextQuestion(lead: Lead, f: Lead["fields"], priceShared = false): string | null {
  const t = treatmentById(f.treatment);
  const name = treatmentLabel(f.treatment);
  if (!f.treatment) return `Which treatment are you most interested in? We offer ${TREATMENTS.map((x) => x.short).join(", ")}.`;
  if (f.priorTreatment === null) return `Have you had ${name} before, or would this be your first time?`;
  if (!f.timeline) return `When were you hoping to get it done, in the next couple of weeks or a bit further out?`;
  const needsPreg = t ? t.pregnancySensitive : true;
  if ((needsPreg && f.pregnantOrNursing === null) || f.isAdult === null)
    return needsPreg
      ? `Two quick safety questions we ask everyone: are you 18 or older, and are you currently pregnant or nursing?`
      : `Quick question we ask everyone: are you 18 or older?`;
  if (f.budgetFit === "unknown")
    return priceShared
      ? `And does that price range (${t?.priceFrom ?? ""}) fit what you had in mind?`
      : `Pricing for ${t?.short ?? "treatment"} at our clinic starts ${t?.priceFrom ?? ""}. Does that fit what you had in mind?`;
  return null;
}

export function scriptedDecide(input: BrainInput): Decision {
  const { lead, transcript, slots } = input;
  const text = lastInbound(transcript);
  const t = text.toLowerCase();
  const asked = lastOutbound(transcript);
  const ex: Extracted = structuredClone(EMPTY_EXTRACTED);
  const base = { slotId: null, sentiment: "neutral" as const, offeredSlotIds: slots.slice(0, 3).map((s) => s.id) };
  const out = (d: Partial<Decision> & Pick<Decision, "reply" | "intent" | "action">): Decision => ({
    ...base,
    extracted: ex,
    summary: summarize(lead, ex),
    nextBestAction: d.action === "handoff" ? "Nurse to text the lead back" : "Let the concierge continue",
    ...d,
  });

  // --- hard stops ---------------------------------------------------------
  if (/^\s*(stop|stopall|unsubscribe|cancel texts|quit|end)\s*$/i.test(text) || /stop texting|don't text|do not text/i.test(t))
    return out({ reply: "", intent: "opt_out", action: "opt_out" });
  if (/human|real person|call me|speak (to|with) (someone|a person)|talk to someone/i.test(t))
    return out({ reply: `Of course! I've asked one of our coordinators to reach out to you directly. They'll text you shortly.`, intent: "human_requested", action: "handoff" });

  // --- extraction ---------------------------------------------------------
  const tr = detectTreatment(text);
  if (tr && !lead.fields.treatment) ex.treatment = tr;
  if (has(t, LOCAL)) ex.local = true;
  const tl = detectTimeline(t);
  if (tl) ex.timeline = tl;
  if (has(t, MEDICAL)) ex.newMedicalFlags.push(text.match(MEDICAL)?.[0] ?? "medical condition");

  if (lead.fields.priorTreatment === null) {
    // Unambiguous phrasings count anywhere; bare yes/no only as an answer to the question.
    if (/first time|never (had|done|tried)|new to (it|this)|haven't (had|done|tried)/i.test(t)) ex.priorTreatment = false;
    else if (/had it (before|done)|done it before|get it (done )?(regularly|every|a couple)|times a year|touch-?up|last (time|year)|years? ago/i.test(t)) ex.priorTreatment = true;
    else if (asked.includes("before")) {
      if (/never|haven't|have not|\bno\b|nope/i.test(t)) ex.priorTreatment = false;
      else if (YES.test(t) || /had it|done it|got it|before/i.test(t)) ex.priorTreatment = true;
    }
  }
  if (/pregnan|nursing|breastfeed|expecting/i.test(t)) {
    ex.pregnantOrNursing = !/not (currently )?(pregnant|nursing|breastfeeding)|no(,|\b).*pregnan|neither|nope/i.test(t);
  } else if (asked.includes("pregnant") && (/\bno\b|neither|nope|not/i.test(t) || /\b(1[89]|[2-9]\d)\b/.test(t))) {
    ex.pregnantOrNursing = false;
  }
  if (/\b(1[89]|[2-9]\d)\b/.test(t) || /18\+|over 18|i'm an adult/i.test(t) || (asked.includes("18") && YES.test(t))) ex.isAdult = true;
  if (/\b(1[0-7])\b.*(years|yo|y\/o)|under 18|i'm 1[0-7]\b/i.test(t)) ex.isAdult = false;

  if (asked.includes("fit what you had in mind") || asked.includes("does that fit")) {
    if (/can't afford|too (much|expensive)|out of (my )?budget/i.test(t)) ex.budgetFit = "below";
    else if (/payment|financ|special|discount|cheaper|more than|bit much|hoped|options/i.test(t)) ex.budgetFit = "flexible";
    else if (YES.test(t) || /fine|works|good|great|perfect|no problem/i.test(t)) ex.budgetFit = "aligned";
  }

  const f = mergeFields(lead.fields, ex);
  const t2 = treatmentById(f.treatment);

  // --- routing ------------------------------------------------------------
  if (lead.stage === "not_eligible")
    return out({ reply: /thank|thx|ty\b|appreciate/i.test(t) ? "" : `You're so welcome! We'll be here whenever you're ready 💛`, intent: "other", action: "none", sentiment: "positive" });
  if (ex.newMedicalFlags.length)
    return out({
      reply: `Thanks for telling me, that's an important question for one of our nurse injectors. I've passed it along and they'll text you shortly to talk it through.`,
      intent: "question",
      action: "handoff",
    });
  if ((f.pregnantOrNursing === true && t2?.pregnancySensitive) || f.isAdult === false)
    return out({
      reply: f.pregnantOrNursing === true ? `Congratulations, and thank you for letting me know! 💛` : `Thank you for letting me know!`,
      intent: "other",
      action: "mark_not_eligible",
      sentiment: "positive",
    });

  const appt = lead.appointment && ["booked", "confirmed"].includes(lead.appointment.status) ? lead.appointment : undefined;
  if (appt && (/^\s*c\s*$/i.test(text) || /confirm|see you then|i'll be there|will be there/i.test(t)))
    return out({ reply: "", intent: "confirm_appointment", action: "confirm_appointment", sentiment: "positive" });
  if (appt && /cancel/i.test(t) && !/reschedul/i.test(t))
    return out({ reply: `No problem, I've cancelled that for you. If you'd like to come in another time, just text me!`, intent: "cancel", action: "cancel_appointment" });

  const offered = lead.lastOfferedSlots ?? [];
  const hasBooking = Boolean(appt) || lead.stage === "no_show";
  const wantsNew = hasBooking && (/^\s*r\s*$/i.test(text) || /reschedul|another time|different time|can't make|next week|instead|other (day|time)|afternoon|morning/i.test(t));
  const prefSlots = filterByPreference(slots, text);

  // Picking from offered times (the engine re-checks availability before booking).
  if (offered.length && asked.includes("which works")) {
    const s = pickSlot(t, offered);
    if (s) return out({ reply: `Perfect, booking that for you now!`, intent: "booking_request", action: "book_slot", slotId: s.id, sentiment: "positive" });
  }

  const asksPrice = /how much|what.{0,20}(cost|price|charge)|pricing\?|price\?|cost\?|\bexpensive\?/i.test(t);
  if (asksPrice && t2) {
    if (f.budgetFit === "unknown") {
      const q = nextQuestion(lead, { ...f, budgetFit: "aligned" });
      return out({
        reply: `Great question! Pricing for ${t2.short} starts ${t2.priceFrom}, and your consultation is free so you'll get an exact quote first.${q ? " " + q : ""}`,
        intent: "price_objection",
        action: "none",
      });
    }
  }

  if (wantsNew || input.context === "no_show_recovery") {
    if (prefSlots.length)
      return out({ reply: offerText(lead, prefSlots, "No problem at all! I can do"), intent: "reschedule", action: "offer_slots", offeredSlotIds: prefSlots.slice(0, 3).map((s) => s.id) });
  }
  if (input.context === "reactivation" && (YES.test(t) || /interested|save|please|book/i.test(t)) && slots.length) {
    return out({ reply: offerText(lead, prefSlots, "Amazing! I have"), intent: "interested", action: "offer_slots", sentiment: "positive", offeredSlotIds: prefSlots.slice(0, 3).map((s) => s.id) });
  }
  if (/not interested|no thanks|changed my mind|don't need/i.test(t))
    return out({ reply: `Totally understand! If anything changes, just text me back anytime. Have a lovely day 💛`, intent: "not_interested", action: "none" });

  const priceShared = Boolean(t2) && transcript.some((m) => m.direction === "out" && m.body.includes(t2!.priceFrom));
  const q = nextQuestion(lead, f, priceShared);
  if (q) {
    const ack = ex.priorTreatment === false ? "Welcome, you're in great hands! " : ex.priorTreatment === true ? "Great, so you know the drill! " : ex.timeline ? "Perfect. " : ex.budgetFit === "flexible" ? `Good news: your consult is free and we offer monthly payment plans. ` : "";
    return out({ reply: (ack + q).trim(), intent: "interested", action: "none", sentiment: "positive" });
  }
  if (appt) return out({ reply: `You're all set for your appointment! Anything else I can help with?`, intent: "other", action: "none" });
  if (slots.length) {
    const lead_in = ex.budgetFit === "flexible" ? "Good news: your consult is free and we offer monthly payment plans! I can get you in" : "You'd be a great fit! I can get you in";
    return out({ reply: offerText(lead, prefSlots, lead_in), intent: "interested", action: "offer_slots", sentiment: "positive", offeredSlotIds: prefSlots.slice(0, 3).map((s) => s.id) });
  }
  return out({ reply: `What days and times usually work best for you? I'll check our calendar.`, intent: "availability", action: "none" });
}

export function mergeFields(f: Lead["fields"], ex: Extracted): Lead["fields"] {
  return {
    treatment: ex.treatment ?? f.treatment,
    treatmentArea: ex.treatmentArea ?? f.treatmentArea,
    timeline: ex.timeline ?? f.timeline,
    budgetFit: ex.budgetFit && ex.budgetFit !== "unknown" ? ex.budgetFit : f.budgetFit,
    priorTreatment: ex.priorTreatment ?? f.priorTreatment,
    pregnantOrNursing: ex.pregnantOrNursing ?? f.pregnantOrNursing,
    isAdult: ex.isAdult ?? f.isAdult,
    local: ex.local ?? f.local,
    medicalFlags: [...new Set([...f.medicalFlags, ...ex.newMedicalFlags])],
    preferredTimes: ex.preferredTimes ?? f.preferredTimes,
    objections: [...new Set([...f.objections, ...ex.newObjections])],
  };
}

function summarize(lead: Lead, ex: Extracted): string {
  const f = mergeFields(lead.fields, ex);
  const bits = [
    `${lead.firstName} is interested in ${treatmentLabel(f.treatment)}`,
    f.priorTreatment === true ? "has had it before" : f.priorTreatment === false ? "first-time client" : null,
    f.timeline ? `timeline: ${f.timeline.replace("_", " ")}` : null,
    f.budgetFit !== "unknown" ? `budget ${f.budgetFit}` : null,
    f.medicalFlags.length ? `flags: ${f.medicalFlags.join(", ")}` : null,
  ].filter(Boolean);
  const missing = missingInfo({ ...lead, fields: f });
  return `${bits.join("; ")}.${missing.length ? ` Still to learn: ${missing[0]}.` : ""}`;
}

// ---------------------------------------------------------------------------
// Scripted lead personas (used for hands-free demo scenarios without Claude).
// ---------------------------------------------------------------------------
export function scriptedPersona(scenario: ScenarioId, lead: Lead, transcript: Message[]): string {
  if (scenario === "ghost") return "";
  const asked = lastOutbound(transcript);
  const repliesSoFar = transcript.filter((m) => m.direction === "in").length;
  const a = (s: string) => s;

  if (asked.includes("missed you")) return scenario === "no_show" ? a("omg so sorry, work emergency 😩 could we do something next week in the afternoon?") : "";
  if (asked.includes("just taken")) return a("oh no! ok the first one then");
  if (asked.includes("which works")) {
    if (scenario === "no_show" && lead.pastAppointments.length) return a("the first one works");
    return scenario === "ideal" ? a("the second one works!") : a("first one please");
  }
  if (asked.includes("reply c to confirm")) return scenario === "no_show" ? "" : "C";
  if (asked.includes("you're all set") || asked.includes("confirmed for") || asked.includes("booking that")) return "";
  if (asked.includes("vip spots")) return a("omg yes, I've been meaning to come in! please save me one");

  if (scenario === "price_shopper" && repliesSoFar === 0) return a("hi! how much does it cost?");
  if (asked.includes("before")) {
    return { ideal: "yes once, about 2 years ago", price_shopper: "never done it", not_eligible: "first time!", no_show: "yep I get it a couple times a year", medical_review: "never, first time", ghost: "" }[scenario];
  }
  if (asked.includes("when were you hoping") || asked.includes("timeline")) {
    return { ideal: "in the next two weeks ideally, I live in scottsdale", price_shopper: "maybe within a month? I'm in tempe", not_eligible: "soon as possible", no_show: "next week or two, I'm in phoenix", medical_review: "within the month", ghost: "" }[scenario];
  }
  if (asked.includes("pregnant") || asked.includes("18 or older")) {
    return {
      ideal: "yes I'm 34, not pregnant or nursing",
      price_shopper: "29 and no",
      not_eligible: "I'm 31, but actually I'm 5 months pregnant right now",
      no_show: "41, neither",
      medical_review: "I'm 38 and not pregnant, but I take blood thinners. is that a problem?",
      ghost: "",
    }[scenario];
  }
  if (asked.includes("fit what you had in mind") || asked.includes("does that fit")) {
    return scenario === "price_shopper" ? a("hmm that's a bit more than I hoped. do you have any specials or payment options?") : a("yes that's fine");
  }
  if (asked.includes("treatment are you most interested")) return treatmentLabel(lead.fields.treatment);
  if (asked.includes("congratulations") || asked.includes("safety")) return scenario === "not_eligible" ? a("thank you so much! 💛") : "";
  return "";
}

export const ASSISTANT = BUSINESS.assistantName;
