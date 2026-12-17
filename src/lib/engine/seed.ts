import type { TreatmentId } from "../business";
import type { ScenarioId } from "../types";

export const SCENARIO_PEOPLE: Record<ScenarioId, { firstName: string; lastName: string; treatment: TreatmentId; message: string }[]> = {
  ideal: [
    { firstName: "Olivia", lastName: "Bennett", treatment: "neurotoxin", message: "Interested in Botox for my forehead lines." },
    { firstName: "Hannah", lastName: "Price", treatment: "filler", message: "Looking into lip filler, natural look." },
  ],
  price_shopper: [
    { firstName: "Mia", lastName: "Alvarez", treatment: "laser_hair", message: "How much is laser hair removal?" },
    { firstName: "Chloe", lastName: "Turner", treatment: "body_contouring", message: "" },
  ],
  not_eligible: [{ firstName: "Grace", lastName: "Kim", treatment: "neurotoxin", message: "Wanted to ask about Botox." }],
  ghost: [{ firstName: "Ethan", lastName: "Brooks", treatment: "hydrafacial", message: "" }],
  no_show: [{ firstName: "Sophia", lastName: "Reyes", treatment: "neurotoxin", message: "Due for my Botox touch-up." }],
  medical_review: [{ firstName: "Ava", lastName: "Morgan", treatment: "filler", message: "Thinking about cheek filler." }],
};

/** Cold leads from "last year" used by the reactivation campaign. */
export const DORMANT_LEADS: { firstName: string; lastName: string; treatment: TreatmentId; monthsAgo: number; responder?: "yes" | "stop" }[] = [
  { firstName: "Isabella", lastName: "Carter", treatment: "neurotoxin", monthsAgo: 4, responder: "yes" },
  { firstName: "Natalie", lastName: "Foster", treatment: "hydrafacial", monthsAgo: 7 },
  { firstName: "Emma", lastName: "Sullivan", treatment: "filler", monthsAgo: 5, responder: "yes" },
  { firstName: "Lily", lastName: "Hayes", treatment: "laser_hair", monthsAgo: 11 },
  { firstName: "Zoe", lastName: "Patel", treatment: "chemical_peel", monthsAgo: 9, responder: "stop" },
  { firstName: "Madison", lastName: "Ward", treatment: "neurotoxin", monthsAgo: 13 },
  { firstName: "Aria", lastName: "Coleman", treatment: "body_contouring", monthsAgo: 6, responder: "yes" },
  { firstName: "Leah", lastName: "Simmons", treatment: "filler", monthsAgo: 15 },
];

export function fakePhone(): string {
  // 555-01xx numbers are reserved for fiction in the North American Numbering Plan.
  return `+1480555${String(100 + Math.floor(Math.random() * 99)).padStart(4, "0")}`;
}

export function emailFor(first: string, last: string) {
  return `${first}.${last}`.toLowerCase() + "@example.com";
}
