import { treatmentById, treatmentLabel } from "../business";
import { eligibility } from "../scoring";
import { fmtSlot } from "../time";
import type { Lead, Message, SlotRef } from "../types";

export type Slot = SlotRef;

export type BrainContext = "reply" | "no_show_recovery" | "reactivation";

export interface BrainInput {
  lead: Lead;
  transcript: Message[];
  slots: Slot[];
  now: number;
  context: BrainContext;
}

/** What the concierge still needs to learn, in playbook order. */
export function missingInfo(lead: Lead): string[] {
  const f = lead.fields;
  const t = treatmentById(f.treatment);
  const out: string[] = [];
  if (!f.treatment) out.push("which treatment they want");
  if (f.priorTreatment === null) out.push("whether they've had this treatment before");
  if (!f.timeline) out.push("when they'd like to get it done (timeline)");
  const needsPregnancy = t ? t.pregnancySensitive : true;
  if ((needsPregnancy && f.pregnantOrNursing === null) || f.isAdult === null)
    out.push("safety screening: are they 18+ and (for this treatment) currently pregnant or nursing");
  if (f.budgetFit === "unknown" || f.budgetFit === null) out.push("comfort with the starting price");
  if (f.local === null) out.push("whether they can visit the Scottsdale clinic (optional, infer from context)");
  return out;
}

export function renderLeadState(input: BrainInput): string {
  const { lead, slots, now, context } = input;
  const checks = eligibility(lead.fields)
    .map((c) => `  - ${c.label}: ${c.state}${c.detail ? ` (${c.detail})` : ""}`)
    .join("\n");
  const appt = lead.appointment;
  const lines = [
    `NOW: ${fmtSlot(now)} (clinic local time)`,
    `CONTEXT: ${context}`,
    `LEAD: ${lead.firstName} ${lead.lastName}, source: ${lead.source}`,
    lead.message ? `FORM MESSAGE: "${lead.message}"` : null,
    `INTERESTED IN: ${treatmentLabel(lead.fields.treatment)}`,
    `PIPELINE STAGE: ${lead.stage}`,
    appt ? `APPOINTMENT: ${appt.status} for ${fmtSlot(appt.start)}` : "APPOINTMENT: none",
    `KNOWN FACTS: ${JSON.stringify(lead.fields)}`,
    `ELIGIBILITY CHECKS:\n${checks}`,
    `STILL NEED TO LEARN (in order): ${missingInfo(lead).join("; ") || "nothing, ready to book"}`,
    slots.length
      ? `AVAILABLE SLOTS (offer at most 3, only these):\n${slots.map((s) => `  ${s.id}: ${s.label}`).join("\n")}`
      : "AVAILABLE SLOTS: none loaded",
  ];
  return lines.filter(Boolean).join("\n");
}

export function renderTranscript(transcript: Message[]): string {
  return transcript
    .filter((m) => m.channel !== "internal")
    .map((m) => {
      const who = m.direction === "in" ? "LEAD" : m.sender === "ai" ? "SOPHIE" : "AUTOMATION";
      const ch = m.channel === "email" ? ` [email: ${m.subject ?? ""}]` : "";
      return `${who}${ch}: ${m.body}`;
    })
    .join("\n");
}

/** User turn for the concierge (every AI provider gets the same text). */
export function decidePrompt(input: BrainInput): string {
  return `${renderLeadState(input)}

SMS TRANSCRIPT (oldest first):
${renderTranscript(input.transcript) || "(no messages yet)"}

Decide the next text to ${input.lead.firstName} and report what you learned.`;
}

/** User turn for a simulated lead persona: the transcript seen from the lead's side. */
export function personaPrompt(input: BrainInput): string {
  const transcript = renderTranscript(input.transcript)
    .replaceAll("LEAD:", "YOU:")
    .replaceAll("SOPHIE:", "MED SPA:")
    .replaceAll("AUTOMATION:", "MED SPA:");
  return `Conversation so far (oldest first):\n${transcript}\n\nWrite your next text.`;
}
