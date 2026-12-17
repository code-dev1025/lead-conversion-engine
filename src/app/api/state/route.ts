import { connection } from "next/server";
import { publicState } from "@/lib/engine";
import { store } from "@/lib/store";
import { bad, consoleAuthorized, json } from "@/lib/http";
import { syncShared } from "@/lib/shared";

/**
 * Full demo state (console), or a single lead's response timer with ?lead=<id>
 * (used by the public landing page, so it exposes no personal data).
 */
export async function GET(req: Request) {
  await connection();
  await syncShared();
  const leadId = new URL(req.url).searchParams.get("lead");
  if (leadId) {
    const lead = store.lead(leadId);
    return json({ leads: lead ? [{ id: lead.id, speedToLeadMs: lead.speedToLeadMs, stage: lead.stage }] : [] });
  }
  if (!consoleAuthorized(req)) return bad("Unauthorized: open the console with ?key=<CONSOLE_KEY>", 401);
  return json(publicState());
}
