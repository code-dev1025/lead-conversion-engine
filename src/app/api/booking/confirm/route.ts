import { z } from "zod/v4";
import { confirmOnline } from "@/lib/engine";
import { keepAlive } from "@/lib/background";
import { bad, json, rateLimited } from "@/lib/http";
import { syncShared } from "@/lib/shared";

/** "Yes, I'm coming": the confirm button on the booking page (linked from reminder emails). */
export async function POST(req: Request) {
  await syncShared();
  if (rateLimited(req, 10)) return bad("Too many attempts, please try again in a minute.", 429);
  const parsed = z.object({ leadId: z.string().max(80) }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad("Invalid request");
  const ok = await confirmOnline(parsed.data.leadId);
  keepAlive();
  return ok ? json({ ok: true }) : bad("There is no upcoming booking to confirm.", 404);
}
