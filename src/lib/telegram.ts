/**
 * Real Telegram delivery for the demo (simulation mode), through a Telegram bot.
 *
 * Set TELEGRAM_BOT_TOKEN (from @BotFather), deploy, then open
 * /api/telegram?setup=1&key=<CONSOLE_KEY> once to connect the bot to this site.
 *
 * After filling in the form, a person taps "Get my messages on Telegram" on the thank-you
 * page. That links their Telegram chat to their lead: the texts sent so far are replayed,
 * every later text also goes to Telegram, and whatever they write to the bot goes to the AI.
 * Scenario characters and dormant demo leads never get real messages.
 * In live mode GoHighLevel sends the texts instead.
 */
import { createHash } from "node:crypto";
import type { Lead } from "./types";

function env(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() !== "" ? v.trim() : undefined;
}

export const telegramConfig = {
  get enabled() {
    return Boolean(env("TELEGRAM_BOT_TOKEN"));
  },
};

/** Secret Telegram echoes back on every webhook call, derived from the bot token. */
export function webhookSecret(): string {
  return createHash("sha256").update(`lead-engine-telegram:${env("TELEGRAM_BOT_TOKEN") ?? ""}`).digest("hex").slice(0, 48);
}

/** Only real people who used the form get real messages; demo characters never do. */
export function wantsRealTelegram(lead: Lead): boolean {
  return telegramConfig.enabled && lead.origin === "simulation" && !lead.scenario && !lead.dormant;
}

async function call<T = unknown>(method: string, body: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(`https://api.telegram.org/bot${env("TELEGRAM_BOT_TOKEN")}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string };
  if (!data.ok) throw new Error(data.description ?? `Telegram ${method} failed (${res.status})`);
  return data.result as T;
}

/** Send one Telegram message. Resolves to a short status line for the activity log. */
export async function sendTelegram(chatId: number, text: string): Promise<{ ok: boolean; note: string }> {
  try {
    await call("sendMessage", { chat_id: chatId, text });
    return { ok: true, note: "Delivered to Telegram" };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, note: /blocked/i.test(msg) ? "The person has stopped the Telegram bot" : msg };
  }
}

const g = globalThis as unknown as { __tgBot?: string };

/** The bot's @username (for t.me links), looked up once. */
export async function botUsername(): Promise<string | null> {
  if (!telegramConfig.enabled) return null;
  if (!g.__tgBot) {
    try {
      g.__tgBot = (await call<{ username: string }>("getMe")).username;
    } catch {
      return null;
    }
  }
  return g.__tgBot;
}

/** Point the bot's webhook at this site. */
export async function connectWebhook(url: string) {
  await call("setWebhook", { url, secret_token: webhookSecret(), allowed_updates: ["message"], drop_pending_updates: true });
  return { bot: await botUsername(), webhook: url };
}
