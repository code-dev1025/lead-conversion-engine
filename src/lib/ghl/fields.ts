/**
 * The GHL custom fields and tags this system reads and writes.
 * `npm run ghl:setup` creates any that are missing in the sub-account.
 *
 * All fields are TEXT / LARGE_TEXT / NUMERICAL on purpose: GHL's API cannot set the
 * options of dropdown fields, and plain fields keep workflow filters simple
 * ("AI Qualification Status is qualified").
 */

export type FieldDataType = "TEXT" | "LARGE_TEXT" | "NUMERICAL";

export const FIELDS = {
  treatment: { name: "Treatment Interest", dataType: "TEXT" },
  leadMessage: { name: "Lead Message", dataType: "LARGE_TEXT" },
  score: { name: "AI Lead Score", dataType: "NUMERICAL" },
  status: { name: "AI Qualification Status", dataType: "TEXT" },
  summary: { name: "AI Summary", dataType: "LARGE_TEXT" },
  nextAction: { name: "AI Next Best Action", dataType: "TEXT" },
  timeline: { name: "Treatment Timeline", dataType: "TEXT" },
  budget: { name: "Budget Fit", dataType: "TEXT" },
  prior: { name: "Prior Treatment", dataType: "TEXT" },
  pregnancy: { name: "Pregnant or Nursing", dataType: "TEXT" },
  medical: { name: "Medical Flags", dataType: "LARGE_TEXT" },
  preferredTimes: { name: "Preferred Times", dataType: "TEXT" },
  speedToLead: { name: "Speed to Lead Seconds", dataType: "NUMERICAL" },
} as const satisfies Record<string, { name: string; dataType: FieldDataType }>;

export type FieldId = keyof typeof FIELDS;

/** Tags are the contract between this middleware ("brain") and GHL workflows ("muscles"). */
export const TAGS = {
  newLead: "lead-new", // set on form intake → triggers WF1 Speed-to-Lead
  srcWebsite: "src-website",
  qualified: "ai-qualified", // → WF3 moves opportunity to Qualified
  notEligible: "ai-not-eligible", // → WF3 moves to Not Eligible + nurture
  needsReview: "ai-needs-review", // → WF3 creates task for nurse
  needsHuman: "needs-human", // → WF3 internal notification, pauses bot
  aiBooked: "ai-booked", // set when the custom AI books via API
  noShowRecovered: "no-show-recovered",
  reactivate: "reactivate", // → WF7 Reactivation campaign
  reactivated: "reactivated",
  optedOut: "opted-out",
} as const;

export const ALL_TAGS = Object.values(TAGS);
