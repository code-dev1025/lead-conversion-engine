import { config } from "@/lib/config";
import { inbound } from "@/lib/engine";
import { store } from "@/lib/store";
import { BUSINESS } from "@/lib/business";
import { siteUrl } from "@/lib/site";
import { bad, consoleAuthorized, json } from "@/lib/http";
import { keepAlive, track } from "@/lib/background";
import { syncShared } from "@/lib/shared";
import { connectWebhook, sendTelegram, telegramConfig, wantsRealTelegram, webhookSecret } from "@/lib/telegram";

/**
 * Open /api/telegram?setup=1&key=<CONSOLE_KEY> once after deploying with TELEGRAM_BOT_TOKEN
 * set: it points the bot's webhook at this site.
 */
export async function GET(req: Request) {
  if (!consoleAuthorized(req)) return bad("Unauthorized", 401);
  if (!telegramConfig.enabled) return bad("Set TELEGRAM_BOT_TOKEN first", 400);
  if (new URL(req.url).searchParams.get("setup") !== "1") return json({ ok: true, hint: "Add ?setup=1 to connect the bot" });
  try {
    return json({ ok: true, ...(await connectWebhook(`${siteUrl()}/api/telegram`)) });
  } catch (err) {
    return bad(err instanceof Error ? err.message : String(err), 502);
  }
}

interface TgUpdate {
  message?: { message_id: number; chat: { id: number }; text?: string };
}

/** Messages people write to the bot. Always answers 200 so Telegram doesn't retry. */
export async function POST(req: Request) {
  if (req.headers.get("x-telegram-bot-api-secret-token") !== webhookSecret()) return bad("Unauthorized", 401);
  if (!telegramConfig.enabled || config.mode === "live") return json({ ok: true });
  await syncShared();

  const update = (await req.json().catch(() => ({}))) as TgUpdate;
  const m = update.message;
  if (!m) return json({ ok: true });
  const chatId = m.chat.id;
  const text = m.text?.trim() ?? "";
  const howToStart = `Hi! This is the ${BUSINESS.assistantName} demo assistant for ${BUSINESS.name} (a fictional clinic). To start, fill in the form at ${siteUrl()} and tap "Get my messages on Telegram" on the thank-you page.`;

  if (text.startsWith("/start")) {
    const lead = store.lead(text.split(/\s+/)[1] ?? "");
    if (!lead || !wantsRealTelegram(lead)) {
      void track(sendTelegram(chatId, howToStart));
    } else {
      // Link this chat to the lead (and only this lead), then replay the texts sent so far.
      // Both happen in the same tick, so a text sent meanwhile is neither lost nor doubled.
      const sent = store.messagesFor(lead.id).filter((x) => x.direction === "out" && x.channel === "sms").map((x) => x.body);
      for (const other of store.state.leads) if (other.telegramChatId === chatId && other.id !== lead.id) store.updateLead(other.id, { telegramChatId: undefined });
      store.updateLead(lead.id, { telegramChatId: chatId });
      store.log(lead.id, "sms", "Lead connected Telegram", { detail: "Texts now also arrive in their Telegram, and their replies go to the AI" });
      void track(
        (async () => {
          await sendTelegram(chatId, `You're connected, ${lead.firstName}! ${BUSINESS.assistantName}'s texts will arrive here, and you can reply here to chat with her.`);
          for (const body of sent) await sendTelegram(chatId, body);
        })(),
      );
    }
  } else {
    const lead = store.state.leads.find((l) => l.telegramChatId === chatId && wantsRealTelegram(l));
    if (!lead) void track(sendTelegram(chatId, howToStart));
    else if (!text) void track(sendTelegram(chatId, "Sorry, I can only read text messages in this demo."));
    else void track(inbound(lead.id, text.slice(0, 600), { ghlMessageId: `tg:${chatId}:${m.message_id}` }));
  }
  keepAlive();
  return json({ ok: true });
}
