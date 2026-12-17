import { connection } from "next/server";
import { z } from "zod/v4";
import { TREATMENT_IDS } from "@/lib/business";
import { bookableSlots } from "@/lib/calendar";
import { config } from "@/lib/config";
import { bookingView, bookOnline } from "@/lib/engine";
import { keepAlive } from "@/lib/background";
import { bad, json, rateLimited } from "@/lib/http";
import { syncShared } from "@/lib/shared";

/** Open times for the public booking page (+ the visitor's own booking with ?lead=<id>). */
export async function GET(req: Request) {
  await connection();
  await syncShared();
  const leadId = new URL(req.url).searchParams.get("lead");
  const lead = leadId ? bookingView(leadId) : null;
  return json({
    live: config.mode === "live",
    slots: config.mode === "live" ? [] : bookableSlots().map((s) => ({ start: s.start, end: s.end, label: s.label })),
    lead,
  });
}

const Contact = z.object({
  firstName: z.string().trim().min(1, "First name is required").max(60),
  lastName: z.string().trim().max(60).optional().default(""),
  phone: z
    .string()
    .trim()
    .refine((p) => p.replace(/\D/g, "").length >= 10, "Enter a valid mobile number"),
  email: z.email("Enter a valid email so we can send your confirmation"),
  treatment: z.enum(TREATMENT_IDS),
  consent: z.literal(true, { message: "Please agree to receive reminders so we can confirm your visit" }),
});

const Body = z.object({
  start: z.number().int().positive(),
  leadId: z.string().max(80).optional(),
  contact: z.unknown().optional(),
});

const ERRORS = {
  slot_taken: ["That time was just taken. Please pick another one.", 409],
  not_found: ["We couldn't find your booking. Please book as a new client.", 404],
  opted_out: ["You've unsubscribed from our messages. Please call us to book.", 409],
  live_mode: ["Online booking runs through the GoHighLevel calendar in live mode.", 409],
} as const;

/** A visitor books (or moves) a consultation. */
export async function POST(req: Request) {
  await syncShared();
  if (rateLimited(req, 6)) return bad("Too many attempts, please try again in a minute.", 429);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad("Invalid request");
  const { start, leadId } = parsed.data;

  let who: Parameters<typeof bookOnline>[1];
  if (leadId) who = { leadId };
  else {
    const c = Contact.safeParse(parsed.data.contact);
    if (!c.success) return bad(c.error.issues[0]?.message ?? "Please check your details");
    who = { contact: { ...c.data } };
  }

  const res = await bookOnline(start, who);
  keepAlive();
  if (!res.ok) {
    const [message, status] = ERRORS[res.error];
    return bad(message, status);
  }
  return json(res);
}
