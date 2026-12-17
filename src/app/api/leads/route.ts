import { z } from "zod/v4";
import { TREATMENT_IDS } from "@/lib/business";
import { createLead } from "@/lib/engine";
import { bad, json, rateLimited } from "@/lib/http";
import { keepAlive } from "@/lib/background";
import { syncShared } from "@/lib/shared";

const LeadForm = z.object({
  firstName: z.string().trim().min(1, "First name is required").max(60),
  lastName: z.string().trim().max(60).optional().default(""),
  phone: z
    .string()
    .trim()
    .refine((p) => p.replace(/\D/g, "").length >= 10, "Enter a valid mobile number"),
  email: z.union([z.literal(""), z.email("Enter a valid email")]).optional().default(""),
  treatment: z.enum(TREATMENT_IDS),
  message: z.string().trim().max(500).optional(),
  consent: z.literal(true, { message: "Please agree to receive texts so we can reach you" }),
  source: z.string().max(60).optional(),
});

/** Public endpoint behind the landing-page form. */
export async function POST(req: Request) {
  await syncShared();
  if (rateLimited(req)) return bad("Too many submissions, please try again in a minute.", 429);
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return bad("Invalid JSON");
  }
  const parsed = LeadForm.safeParse(body);
  if (!parsed.success) return bad(parsed.error.issues[0]?.message ?? "Invalid form");
  const f = parsed.data; // consent is validated above; it isn't stored separately in this demo
  const lead = await createLead({
    firstName: f.firstName,
    lastName: f.lastName,
    phone: f.phone,
    email: f.email,
    treatment: f.treatment,
    message: f.message,
    source: f.source ?? "Website form",
  });
  keepAlive();
  return json({ ok: true, leadId: lead.id, firstName: lead.firstName });
}
