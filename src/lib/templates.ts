/**
 * Message copy for every automated touch. The same text is documented in
 * docs/04-message-templates.md with GHL merge fields, so the simulation and the
 * real GHL build say exactly the same thing.
 */
import { BUSINESS, treatmentLabel } from "./business";
import { fmtDay, fmtSlot, fmtTime } from "./time";
import { bookingLink } from "./site";
import type { Lead } from "./types";

const A = BUSINESS.assistantName;
const B = BUSINESS.name;

export const T = {
  // WF1 · Speed-to-lead -------------------------------------------------------
  instantSms: (l: Lead) =>
    `Hi ${l.firstName}! This is ${A} with ${B} 👋 Thanks for your interest in ${treatmentLabel(l.fields.treatment)}. ` +
    `I can get you set up with a ${BUSINESS.offer}. Quick question first: have you had ${treatmentLabel(l.fields.treatment)} before, or would this be your first time?`,

  welcomeEmail: (l: Lead) => ({
    subject: `${l.firstName}, your ${BUSINESS.offer} at ${BUSINESS.shortName}`,
    body:
      `Hi ${l.firstName},\n\nThank you for reaching out about ${treatmentLabel(l.fields.treatment)}! ` +
      `I just sent you a text so we can find a time that works for you. Prefer to pick a time yourself? Book online here: ${bookingLink(l.id)}\n\n` +
      `What to expect at your consultation:\n• A one-on-one with a licensed provider\n• A personalized treatment plan and transparent pricing\n• Zero pressure\n\n` +
      `Talk soon,\n${A}\n${B} · ${BUSINESS.address}`,
  }),

  staffAlert: (l: Lead) =>
    `🔔 New lead: ${l.firstName} ${l.lastName} · ${treatmentLabel(l.fields.treatment)} · ${l.phone}. AI concierge is engaging now.`,

  nudge1: (l: Lead) => `Hi ${l.firstName}, just making sure my text came through 🙂 Are you still interested in ${treatmentLabel(l.fields.treatment)}?`,
  nudge2: (l: Lead) => ({
    subject: `Still thinking about ${treatmentLabel(l.fields.treatment)}?`,
    body:
      `Hi ${l.firstName},\n\nTotally understand life gets busy! Here's what most first-time clients ask us about ${treatmentLabel(l.fields.treatment)}: ` +
      `how long results last, what it costs, and whether there's downtime. We cover all of it in a free 30-minute consult.\n\n` +
      `Grab a time: ${bookingLink(l.id)}\n\n${A} · ${B}`,
  }),
  nudge3: (l: Lead) => `${l.firstName}, we have a few consult openings this week. Want me to hold one for you? Just reply with a day that works.`,
  breakup: (l: Lead) =>
    `Hi ${l.firstName}, I don't want to keep bugging you! I'll close out your request for now. If you'd like to book later, just reply to this text anytime 💛`,

  // WF2/WF3 · qualification routing -------------------------------------------
  notEligible: (l: Lead) =>
    `Thank you for sharing that, ${l.firstName} 💛 For your safety, we hold off on ${treatmentLabel(l.fields.treatment)} for now. ` +
    `I've noted your file and we'll check in later. In the meantime our HydraFacial and skincare consults are great options if you'd like.`,
  handoff: (l: Lead) =>
    `Thanks ${l.firstName}, that's a great question for one of our nurse injectors. I've passed your details along and someone will text you shortly.`,
  optOutAck: () => `You've been unsubscribed from ${B} texts. Reply START to resubscribe.`,

  // WF4 · booking confirmation ------------------------------------------------
  bookedSms: (l: Lead, start: number) =>
    `You're all set, ${l.firstName}! ✨ Your ${BUSINESS.offer} for ${treatmentLabel(l.fields.treatment)} is booked for ${fmtSlot(start)}.\n` +
    `📍 ${BUSINESS.address}\nReply R to reschedule. See you soon!`,
  bookedEmail: (l: Lead, start: number) => ({
    subject: `Confirmed: ${fmtDay(start)} at ${fmtTime(start)} · ${BUSINESS.shortName}`,
    body:
      `Hi ${l.firstName},\n\nYour consultation is confirmed for ${fmtSlot(start)} (${BUSINESS.consultLengthMin} min).\n\n` +
      `Location: ${BUSINESS.address}\nTips: arrive 10 minutes early, come with a clean face if possible, and bring any questions.\n\n` +
      `Need to change it? Reply to our text or manage your booking here: ${bookingLink(l.id)}\n\nA calendar invite is attached so you can add it to your calendar.\n\nSee you soon!\n${B}`,
  }),

  // WF5 · reminders -----------------------------------------------------------
  reminder24h: (l: Lead, start: number) =>
    `Reminder: your ${BUSINESS.shortName} consultation is tomorrow at ${fmtTime(start)}. Reply C to confirm or R to reschedule.`,
  reminder24hEmail: (l: Lead, start: number) => ({
    subject: `Reminder: your consultation on ${fmtDay(start)} at ${fmtTime(start)}`,
    body:
      `Hi ${l.firstName},\n\nJust a friendly reminder that your ${BUSINESS.offer} for ${treatmentLabel(l.fields.treatment)} is coming up on ${fmtSlot(start)}.\n\n` +
      `Please confirm you're coming, or pick a different time, here: ${bookingLink(l.id)}\n(You can also reply C to our text to confirm.)\n\n` +
      `Location: ${BUSINESS.address}\n\nSee you soon!\n${A} · ${B}`,
  }),
  reminder2hEmail: (l: Lead, start: number) => ({
    subject: `See you soon, ${l.firstName}: ${fmtSlot(start)}`,
    body:
      `Hi ${l.firstName},\n\nYour consultation starts soon: ${fmtSlot(start)}.\n\n` +
      `Location: ${BUSINESS.address} (free parking behind the building).\nPlease arrive 10 minutes early.\n\n` +
      `Running late or need to change? Let us know here: ${bookingLink(l.id)}\n\n${A} · ${B}`,
  }),
  confirmedAck: (l: Lead, start: number) => `Perfect, you're confirmed for ${fmtSlot(start)}. See you then, ${l.firstName}! 💛`,
  reminder2h: (l: Lead, start: number) =>
    `See you soon, ${l.firstName}! Your consultation starts at ${fmtTime(start)} today. 📍 ${BUSINESS.address} (free parking behind the building).`,

  // WF6 · no-show recovery ----------------------------------------------------
  noShow1: (l: Lead) =>
    `Hi ${l.firstName}, we missed you today! No worries at all, life happens. Would you like to pick a new time? Just reply with a day that works and I'll set it up.`,
  noShow2: (l: Lead) => ({
    subject: `Let's find you a new time, ${l.firstName}`,
    body: `Hi ${l.firstName},\n\nWe saved your consultation notes so you won't have to start over. Pick a new time here: ${bookingLink(l.id)}\nor just reply to our text.\n\n${A} · ${B}`,
  }),
  noShow3: (l: Lead) =>
    `Last check-in from me, ${l.firstName}: I'm holding two openings this week for rescheduled consults. Want one? Reply YES and I'll send times.`,

  // WF7 · reactivation --------------------------------------------------------
  reactivation: (l: Lead) =>
    `Hi ${l.firstName}, it's ${A} from ${B} 👋 You asked about ${treatmentLabel(l.fields.treatment)} a while back. ` +
    `We're opening a few VIP spots this month with ${BUSINESS.reactivationOffer}. Want me to save you one?`,

  nurtureCheckin: (l: Lead) =>
    `Hi ${l.firstName}, it's ${A} from ${B} checking in 💛 Whenever you're ready to revisit ${treatmentLabel(l.fields.treatment)}, just reply here and I'll find you a time.`,

  // WF8 · post-visit ----------------------------------------------------------
  reviewRequest: (l: Lead) =>
    `Thank you for visiting ${BUSINESS.shortName} today, ${l.firstName}! If you have 30 seconds, a quick review means the world to our small team: ${BUSINESS.reviewUrl}`,

  // Booking helpers (used when the AI offers or books times) ------------------
  slotTaken: (l: Lead, alts: string[]) =>
    `So sorry ${l.firstName}, that time was just taken! I can do ${alts.join(" or ")}. Which works better?`,
};
