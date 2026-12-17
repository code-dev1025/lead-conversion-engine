import { treatmentById } from "./business";
import type { Lead, QualFields, QualStatus } from "./types";

export interface EligibilityCheck {
  id: string;
  label: string;
  state: "pass" | "fail" | "review" | "unknown";
  detail?: string;
}

/**
 * Hard eligibility rules (med-spa safety screening). These never come from the model's
 * opinion: the model only extracts facts, the rules decide.
 */
export function eligibility(f: QualFields): EligibilityCheck[] {
  const t = treatmentById(f.treatment);
  return [
    {
      id: "treatment",
      label: "Treatment we offer",
      state: f.treatment ? "pass" : "unknown",
      detail: t?.name,
    },
    {
      id: "adult",
      label: "18 or older",
      state: f.isAdult === true ? "pass" : f.isAdult === false ? "fail" : "unknown",
    },
    {
      id: "pregnancy",
      label: "Not pregnant / nursing",
      state:
        f.pregnantOrNursing === false
          ? "pass"
          : f.pregnantOrNursing === true
            ? t && !t.pregnancySensitive
              ? "pass"
              : "fail"
            : t && !t.pregnancySensitive
              ? "pass"
              : "unknown",
      detail: f.pregnantOrNursing === true && t && !t.pregnancySensitive ? "Treatment is pregnancy-safe" : undefined,
    },
    {
      id: "medical",
      label: "No medical flags",
      state: f.medicalFlags.length ? "review" : "pass",
      detail: f.medicalFlags.join(", ") || undefined,
    },
    {
      id: "local",
      label: "Can visit the clinic",
      state: f.local === true ? "pass" : f.local === false ? "fail" : "unknown",
    },
  ];
}

export function score(lead: Pick<Lead, "fields" | "replyCount" | "appointment">): { score: number; reasons: string[] } {
  const f = lead.fields;
  const reasons: string[] = [];
  let s = 0;
  const add = (n: number, why: string) => {
    s += n;
    reasons.push(`${n > 0 ? "+" : ""}${n} ${why}`);
  };

  if (f.treatment) add(20, "treatment identified");
  switch (f.timeline) {
    case "asap":
      add(25, "wants it ASAP");
      break;
    case "two_weeks":
      add(22, "ready within 2 weeks");
      break;
    case "month":
      add(15, "ready within 30 days");
      break;
    case "quarter":
      add(5, "1–3 month timeline");
      break;
  }
  if (f.budgetFit === "aligned") add(20, "budget aligned with pricing");
  else if (f.budgetFit === "flexible") add(10, "budget flexible");
  else if (f.budgetFit === "below") add(-5, "budget below pricing");
  if (lead.replyCount >= 2) add(10, "actively engaged");
  else if (lead.replyCount === 1) add(5, "replied");
  if (f.priorTreatment === true) add(5, "experienced client");
  if (f.local === true) add(10, "local to clinic");
  if (f.preferredTimes) add(5, "shared availability");
  if (lead.appointment && lead.appointment.status !== "cancelled") add(10, "booked");

  return { score: Math.max(0, Math.min(100, s)), reasons };
}

export const QUALIFIED_THRESHOLD = 60;

export function qualificationStatus(lead: Pick<Lead, "fields" | "replyCount" | "appointment">): QualStatus {
  const checks = eligibility(lead.fields);
  if (checks.some((c) => c.state === "fail")) return "not_eligible";
  if (checks.some((c) => c.state === "review")) return "needs_review";
  const { score: sc } = score(lead);
  // A booked consultation counts as qualified: remaining screening happens with the provider.
  if (lead.appointment && lead.appointment.status !== "cancelled") return "qualified";
  const coreKnown = checks.filter((c) => ["treatment", "pregnancy"].includes(c.id)).every((c) => c.state === "pass");
  if (coreKnown && sc >= QUALIFIED_THRESHOLD) return "qualified";
  return "pending";
}
