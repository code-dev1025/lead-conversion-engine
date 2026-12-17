import { runJob_ } from "@/lib/engine";
import { bad, consoleAuthorized, json } from "@/lib/http";
import { keepAlive, track } from "@/lib/background";
import { syncShared } from "@/lib/shared";

/** "Run now": fast-forward a waiting workflow step. */
export async function POST(req: Request, ctx: RouteContext<"/api/jobs/[id]/run">) {
  await syncShared();
  if (!consoleAuthorized(req)) return bad("Unauthorized", 401);
  const { id } = await ctx.params;
  void track(runJob_(id));
  keepAlive();
  return json({ ok: true });
}
