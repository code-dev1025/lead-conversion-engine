import { confirmAppointment, launchReactivation, markNoShow, markShowed, setAiPaused, staffReply, syncLead } from "@/lib/engine";
import { store } from "@/lib/store";
import { bad, consoleAuthorized, json } from "@/lib/http";
import { keepAlive } from "@/lib/background";
import { syncShared } from "@/lib/shared";

type Body = { action?: string; text?: string };

export async function POST(req: Request, ctx: RouteContext<"/api/leads/[id]/action">) {
  await syncShared();
  if (!consoleAuthorized(req)) return bad("Unauthorized", 401);
  const { id } = await ctx.params;
  if (!store.lead(id)) return bad("Lead not found", 404);
  const { action, text } = (await req.json().catch(() => ({}))) as Body;
  keepAlive();

  switch (action) {
    case "showed":
      await markShowed(id);
      break;
    case "noshow":
      await markNoShow(id);
      break;
    case "confirm":
      await confirmAppointment(id);
      break;
    case "pause":
      await setAiPaused(id, true);
      break;
    case "resume":
      await setAiPaused(id, false);
      break;
    case "reactivate":
      await launchReactivation([id]);
      break;
    case "sync":
      await syncLead(id);
      break;
    case "staff_reply":
      if (!text?.trim()) return bad("Empty message");
      await staffReply(id, text.trim());
      break;
    default:
      return bad(`Unknown action: ${action}`);
  }
  return json({ ok: true });
}
