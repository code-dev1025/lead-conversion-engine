import { z } from "zod/v4";
import { TREATMENT_IDS } from "../business";

export const Intent = z.enum([
  "interested",
  "question",
  "price_objection",
  "availability",
  "booking_request",
  "confirm_appointment",
  "reschedule",
  "cancel",
  "not_interested",
  "opt_out",
  "human_requested",
  "other",
]);

export const Action = z.enum([
  "none",
  "offer_slots",
  "book_slot",
  "confirm_appointment",
  "cancel_appointment",
  "handoff",
  "mark_not_eligible",
  "opt_out",
]);

/** New facts learned from the latest messages. null = nothing new learned about that field. */
export const Extracted = z.object({
  treatment: z.enum(TREATMENT_IDS).nullable(),
  treatmentArea: z.string().nullable(),
  timeline: z.enum(["asap", "two_weeks", "month", "quarter", "researching"]).nullable(),
  budgetFit: z.enum(["aligned", "flexible", "below", "unknown"]).nullable(),
  priorTreatment: z.boolean().nullable(),
  pregnantOrNursing: z.boolean().nullable(),
  isAdult: z.boolean().nullable(),
  local: z.boolean().nullable(),
  newMedicalFlags: z.array(z.string()),
  preferredTimes: z.string().nullable(),
  newObjections: z.array(z.string()),
});

export const Decision = z.object({
  reply: z.string().describe("The SMS to send to the lead. Empty string when no reply should be sent."),
  intent: Intent,
  action: Action,
  slotId: z.string().nullable().describe("When action is book_slot: the id of the chosen slot from AVAILABLE SLOTS."),
  offeredSlotIds: z.array(z.string()).describe("When action is offer_slots: ids of the slots your reply offers, in the order mentioned."),
  extracted: Extracted,
  summary: z.string().describe("1–2 sentence CRM note for staff, third person."),
  nextBestAction: z.string().describe("Short instruction for staff, e.g. 'Confirm budget, offer Thu PM'."),
  sentiment: z.enum(["positive", "neutral", "negative"]),
});

export type Decision = z.infer<typeof Decision>;
export type Extracted = z.infer<typeof Extracted>;

export const PersonaReply = z.object({
  reply: z.string().describe("The lead's next SMS. Empty string if this persona would not reply."),
});
export type PersonaReply = z.infer<typeof PersonaReply>;

export const EMPTY_EXTRACTED: Extracted = {
  treatment: null,
  treatmentArea: null,
  timeline: null,
  budgetFit: null,
  priorTreatment: null,
  pregnantOrNursing: null,
  isAdult: null,
  local: null,
  newMedicalFlags: [],
  preferredTimes: null,
  newObjections: [],
};
