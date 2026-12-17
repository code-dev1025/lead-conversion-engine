import { inbound } from "@/lib/engine";
import { store } from "@/lib/store";
import { bad, consoleAuthorized, json } from "@/lib/http";
import { keepAlive, track } from "@/lib/background";
import { syncShared } from "@/lib/shared";

/** Simulation: the presenter (or the client) types as the lead in the console's phone. */
export async function POST(req: Request, ctx: RouteContext<"/api/leads/[id]/reply">) {
  await syncShared();
  if (!consoleAuthorized(req)) return bad("Unauthorized", 401);
  const { id } = await ctx.params;
  const lead = store.lead(id);
  if (!lead) return bad("Lead not found", 404);
  if (lead.origin === "live") return bad("This is a live GHL lead: reply from the real phone or chat widget.", 409);
  const { text } = (await req.json().catch(() => ({}))) as { text?: string };
  if (!text?.trim()) return bad("Empty message");
  // Don't hold the request open for the AI turn; the console updates over SSE.
  void track(inbound(id, text.slice(0, 600)));
  keepAlive();
  return json({ ok: true });
}
