/**
 * The demo business profile. Everything customer-facing (landing page copy, AI prompts,
 * message templates, pricing answers) reads from here, so re-skinning the demo for a
 * different prospect is a one-file change.
 *
 * "Solenne Aesthetics" is a fictional brand created for this demo.
 */

export type TreatmentId =
  | "neurotoxin"
  | "filler"
  | "laser_hair"
  | "hydrafacial"
  | "chemical_peel"
  | "body_contouring";

export interface Treatment {
  id: TreatmentId;
  name: string;
  short: string;
  blurb: string;
  priceFrom: string;
  /** Typical first-visit ticket, used as the opportunity value in the pipeline. */
  avgTicket: number;
  /** Treatments that are typically deferred during pregnancy / nursing. */
  pregnancySensitive: boolean;
  durationMin: number;
}

export const BUSINESS = {
  name: "Solenne Aesthetics",
  shortName: "Solenne",
  tagline: "Medical aesthetics, beautifully natural.",
  city: "Scottsdale, AZ",
  address: "7014 E Camelback Rd, Suite 210, Scottsdale, AZ 85251",
  phoneDisplay: "(480) 555-0142",
  /** Arizona does not observe DST, which keeps the demo calendar simple. */
  timezone: "America/Phoenix",
  hours: { open: 9, close: 18, days: [1, 2, 3, 4, 5, 6] as number[] }, // Mon–Sat, 9am–6pm
  assistantName: "Sophie",
  consultLengthMin: 30,
  offer: "complimentary 30-minute consultation",
  reactivationOffer: "$50 off any treatment booked this month",
  bookingUrl: "https://solenne.example/book",
  reviewUrl: "https://solenne.example/review",
  fictional: true,
};

export const TREATMENTS: Treatment[] = [
  {
    id: "neurotoxin",
    name: "Botox & Dysport",
    short: "Botox",
    blurb: "Soften expression lines on the forehead, frown lines and crow's feet.",
    priceFrom: "from $12/unit (most visits $300–$550)",
    avgTicket: 420,
    pregnancySensitive: true,
    durationMin: 30,
  },
  {
    id: "filler",
    name: "Dermal Fillers",
    short: "dermal fillers",
    blurb: "Restore volume and contour to lips, cheeks and jawline.",
    priceFrom: "from $650 per syringe",
    avgTicket: 1300,
    pregnancySensitive: true,
    durationMin: 45,
  },
  {
    id: "laser_hair",
    name: "Laser Hair Removal",
    short: "laser hair removal",
    blurb: "Long-lasting smoothness with a series of quick sessions.",
    priceFrom: "from $199 per session (packages available)",
    avgTicket: 1200,
    pregnancySensitive: true,
    durationMin: 30,
  },
  {
    id: "hydrafacial",
    name: "HydraFacial",
    short: "HydraFacial",
    blurb: "Deep cleanse, exfoliate and hydrate in a single glow-up session.",
    priceFrom: "from $199",
    avgTicket: 229,
    pregnancySensitive: false,
    durationMin: 60,
  },
  {
    id: "chemical_peel",
    name: "Chemical Peels",
    short: "chemical peels",
    blurb: "Even tone and texture, fade sun damage and dark spots.",
    priceFrom: "from $150",
    avgTicket: 250,
    pregnancySensitive: true,
    durationMin: 45,
  },
  {
    id: "body_contouring",
    name: "Body Contouring",
    short: "body contouring",
    blurb: "Non-surgical fat reduction for stubborn areas.",
    priceFrom: "from $750 per area",
    avgTicket: 1800,
    pregnancySensitive: true,
    durationMin: 60,
  },
];

export const TREATMENT_IDS = TREATMENTS.map((t) => t.id) as [TreatmentId, ...TreatmentId[]];

export function treatmentById(id: string | null | undefined): Treatment | undefined {
  return TREATMENTS.find((t) => t.id === id);
}

export function treatmentLabel(id: string | null | undefined): string {
  return treatmentById(id)?.short ?? "your treatment";
}
