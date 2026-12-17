import { launchReactivation, launchScenario, resetDemo, setTimeWarp } from "@/lib/engine";
import { resetBrain, setAi } from "@/lib/ai/brain";
import { bad, consoleAuthorized, json } from "@/lib/http";
import { keepAlive } from "@/lib/background";
import type { AiProvider, ScenarioId } from "@/lib/types";
import { syncShared } from "@/lib/shared";

const SCENARIOS: ScenarioId[] = ["ideal", "price_shopper", "not_eligible", "ghost", "no_show", "medical_review"];

export async function POST(req: Request) {
  await syncShared();
  if (!consoleAuthorized(req)) return bad("Unauthorized", 401);
  keepAlive();
  const body = (await req.json().catch(() => ({}))) as { action?: string; scenario?: string; mode?: string; provider?: string; model?: string };

  switch (body.action) {
    case "scenario": {
      if (!SCENARIOS.includes(body.scenario as ScenarioId)) return bad("Unknown scenario");
      const lead = await launchScenario(body.scenario as ScenarioId);
      return json({ ok: true, leadId: lead.id });
    }
    case "reactivation": {
      const n = await launchReactivation();
      return json({ ok: true, sent: n });
    }
    case "reset":
      resetDemo();
      return json({ ok: true });
    case "timewarp":
      if (body.mode !== "auto" && body.mode !== "manual") return bad("mode must be auto or manual");
      setTimeWarp(body.mode);
      return json({ ok: true });
    case "set_ai":
      if (!setAi({ provider: body.provider as AiProvider, model: String(body.model ?? "") })) return bad("That model isn't available (is its API key set?)");
      return json({ ok: true });
    case "retry_ai":
      resetBrain();
      return json({ ok: true });
    default:
      return bad(`Unknown action: ${body.action}`);
  }
}
