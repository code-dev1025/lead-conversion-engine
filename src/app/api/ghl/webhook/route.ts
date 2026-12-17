import { connection } from "next/server";
import { config } from "@/lib/config";
import { handleGhlEvent } from "@/lib/engine";
import { parseGhlWebhook } from "@/lib/ghl/webhook";
import { bad, json } from "@/lib/http";
import { keepAlive, track } from "@/lib/background";
import { syncShared } from "@/lib/shared";

/**
 * Receives every GoHighLevel workflow webhook.
 * URL format: /api/ghl/webhook?event=<event>&wf=<WF#>&secret=<GHL_WEBHOOK_SECRET>
 */
export async function POST(req: Request) {
  await syncShared();
  const url = new URL(req.url);
  const secret = config.ghl.webhookSecret;
  if (secret && url.searchParams.get("secret") !== secret && req.headers.get("x-webhook-secret") !== secret) {
    return bad("Invalid webhook secret", 401);
  }

  const raw = await req.text();
  let body: unknown = {};
  try {
    body = raw ? JSON.parse(raw) : {};
  } catch {
    // Some setups send form-encoded data.
    body = Object.fromEntries(new URLSearchParams(raw));
  }

  const event = parseGhlWebhook(body, url.searchParams);
  if (process.env.LOG_WEBHOOKS === "1") console.log("[ghl webhook]", event.event, JSON.stringify(body).slice(0, 2000));
  if (!event.contactId) return bad("Payload has no contact id. Add Custom Data contact_id = {{contact.id}} to the webhook action.", 422);

  // Acknowledge fast; GHL doesn't need to wait for the AI turn.
  keepAlive();
  void track(handleGhlEvent(event)).catch((err) => console.error("[ghl webhook] handler failed", err));
  return json({ ok: true, event: event.event });
}

/** Lets you open the URL in a browser to confirm the tunnel/deployment is reachable. */
export async function GET() {
  await connection();
  return json({ ok: true, endpoint: "ghl-webhook", mode: config.mode });
}
