/**
 * Brain provider for any OpenAI-compatible chat completions API.
 * Default: Google Gemini's free tier (https://generativelanguage.googleapis.com/v1beta/openai).
 * The same code works with OpenAI, Groq, OpenRouter or a local model by changing LLM_BASE_URL.
 *
 * Free tiers are strict and providers differ in what they accept, so this module:
 *   - keeps under the per-minute limit (LLM_RPM) and gives the concierge priority over personas,
 *   - steps down gracefully when a request feature is rejected (reasoning_effort → json_schema →
 *     json_object → plain JSON instructions) and remembers what worked,
 *   - validates and repairs the JSON answer so a small model's slip never crashes a turn.
 */
import { z } from "zod/v4";
import { config } from "../config";
import { CONCIERGE_SYSTEM, personaSystem } from "./prompts";
import { Action, Decision, EMPTY_EXTRACTED, Extracted, Intent, PersonaReply } from "./schema";
import { decidePrompt, personaPrompt, type BrainInput } from "./context";
import { AiRateLimitError, AiUnavailableError } from "./errors";
import { RateLimiter } from "./limiter";
import type { ScenarioId } from "../types";

/** 0: json_schema + reasoning_effort · 1: json_schema · 2: json_object · 3: no response_format */
type Level = 0 | 1 | 2 | 3;

const g = globalThis as unknown as { __compatAi?: { level: Level; limiter: RateLimiter } };
const st = (g.__compatAi ??= { level: 0, limiter: new RateLimiter(() => config.llm.rpm) });

export function compatRequestsLastMinute(): number {
  return st.limiter.used();
}

/** Forget which request format worked (call after switching model). */
export function resetCompat() {
  st.level = 0;
}

export async function compatDecide(input: BrainInput, model: string): Promise<Decision> {
  if (!(await st.limiter.acquire("high", 20_000))) throw new AiRateLimitError("free AI quota busy, rules answered this one", 0);
  const raw = await chat(model, CONCIERGE_SYSTEM, decidePrompt(input), "decision", Decision, 4096);
  return toDecision(raw);
}

export async function compatPersona(scenario: ScenarioId, input: BrainInput, treatment: string, model: string): Promise<string> {
  if (!(await st.limiter.acquire("low", 40_000))) throw new AiRateLimitError("free AI quota busy, scripted persona used", 0);
  const raw = await chat(model, personaSystem(scenario, input.lead.firstName, treatment), personaPrompt(input), "persona_reply", PersonaReply, 2048);
  const parsed = PersonaReply.safeParse(raw);
  if (!parsed.success) throw new Error("AI persona answer did not match the expected shape");
  return parsed.data.reply.trim();
}

// ---------------------------------------------------------------------------

async function chat(model: string, system: string, user: string, name: string, schema: z.ZodType, maxTokens: number): Promise<unknown> {
  const { apiKey, baseUrl, reasoningEffort, providerName } = config.llm;
  if (!apiKey) throw new AiUnavailableError("No AI key found (set GEMINI_API_KEY in .env.local)");
  const jsonSchema = toStrictJsonSchema(schema);

  let retriedBusy = false;
  for (let level = st.level; level <= 3; level++) {
    if (level === 0 && !reasoningEffort) continue;
    const sys = level >= 2 ? `${system}\n\nAnswer with only a JSON object (no prose, no code fences) that matches this JSON Schema:\n${JSON.stringify(jsonSchema)}` : system;
    const body: Record<string, unknown> = {
      model,
      max_tokens: maxTokens,
      messages: [
        { role: "system", content: sys },
        { role: "user", content: user },
      ],
    };
    if (level === 0) body.reasoning_effort = reasoningEffort;
    if (level <= 1) body.response_format = { type: "json_schema", json_schema: { name, strict: true, schema: jsonSchema } };
    if (level === 2) body.response_format = { type: "json_object" };

    let res: Response;
    try {
      res = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
        body: JSON.stringify(body),
        // A lead shouldn't wait longer than this; the rules engine answers instead.
        signal: AbortSignal.timeout(20_000),
      });
    } catch (err) {
      throw new Error(`${providerName} unreachable: ${err instanceof Error ? err.message : String(err)}`);
    }
    const text = await res.text();

    if (res.ok) {
      const data = safeJson(text) as { choices?: { message?: { content?: unknown }; finish_reason?: string }[] } | undefined;
      const choice = data?.choices?.[0];
      const content = contentText(choice?.message?.content);
      if (choice?.finish_reason === "length") throw new Error(`${providerName} answer was cut off (max tokens)`);
      if (!content) throw new Error(`${providerName} returned an empty answer`);
      st.level = level as Level;
      return parseJsonAnswer(content);
    }

    const detail = errorText(text);
    if (res.status === 429) throw rateLimitError(res, text, providerName);
    if (res.status === 502 || res.status === 503) {
      // Free tiers get "high demand" spikes: try once more, then rest the AI briefly.
      if (!retriedBusy) {
        retriedBusy = true;
        level--;
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }
      throw new AiRateLimitError(`${providerName} is overloaded right now (${res.status}), rules answer for 20s`, 20_000);
    }
    if (res.status === 401 || res.status === 403 || /api[_ ]?key|key not valid|invalid.{0,20}key/i.test(detail))
      throw new AiUnavailableError(`${providerName} rejected the API key (${res.status})`);
    if (/location is not supported|not available in your (country|region)/i.test(detail))
      throw new AiUnavailableError(`${providerName} is not available from this server's location`);
    if (res.status === 404) throw new AiUnavailableError(`${providerName} model "${model}" not found: check LLM_MODEL`);
    if (res.status === 400 && level < 3) {
      console.warn(`[ai] ${providerName} rejected request level ${level}, stepping down: ${detail}`);
      continue;
    }
    throw new Error(`${providerName} error ${res.status}: ${detail}`);
  }
  throw new Error(`${providerName} rejected every request format`);
}

/** `raw` is the whole error body: Gemini names the exhausted quota (e.g. "...PerDay...") only in its details. */
function rateLimitError(res: Response, raw: string, providerName: string): AiRateLimitError {
  const header = Number(res.headers.get("retry-after"));
  const fromBody = /retry(?:Delay"?\s*:\s*"|\s+in\s+)([\d.]+)\s*s/i.exec(raw);
  const daily = /per.?day|daily|RPD/i.test(raw);
  let wait = Number.isFinite(header) && header > 0 ? header * 1000 : fromBody ? Number(fromBody[1]) * 1000 : 30_000;
  if (daily) wait = Math.max(wait, 15 * 60_000);
  wait = Math.min(Math.max(wait, 5_000), 60 * 60_000);
  const what = daily ? "daily" : "per-minute";
  return new AiRateLimitError(`${providerName} free ${what} quota reached, rules answer for ${Math.round(wait / 1000)}s`, wait);
}

// ---------------------------------------------------------------------------
// JSON helpers

/** JSON Schema in the strict shape OpenAI-compatible APIs expect: closed objects, every key required. */
function toStrictJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const js = z.toJSONSchema(schema) as Record<string, unknown>;
  delete js.$schema;
  const seal = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    const o = node as Record<string, unknown>;
    if (o.type === "object" && o.properties && typeof o.properties === "object") {
      o.additionalProperties = false;
      o.required = Object.keys(o.properties);
    }
    Object.values(o).forEach(seal);
  };
  seal(js);
  return js;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function contentText(content: unknown): string {
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content))
    return content
      .map((p) => (p && typeof p === "object" && "text" in p ? String((p as { text: unknown }).text) : ""))
      .join("")
      .trim();
  return "";
}

function parseJsonAnswer(text: string): unknown {
  const t = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  const direct = safeJson(t);
  if (direct !== undefined) return direct;
  const a = t.indexOf("{");
  const b = t.lastIndexOf("}");
  const inner = a >= 0 && b > a ? safeJson(t.slice(a, b + 1)) : undefined;
  if (inner === undefined) throw new Error("AI answer was not valid JSON");
  return inner;
}

function errorText(text: string): string {
  const j = safeJson(text) as unknown;
  const first = Array.isArray(j) ? j[0] : j;
  const msg = (first as { error?: { message?: string } } | undefined)?.error?.message;
  return (msg ?? text).replace(/\s+/g, " ").slice(0, 400);
}

/** Accept the answer if valid; otherwise keep every valid field and default the rest. */
function toDecision(raw: unknown): Decision {
  const ok = Decision.safeParse(raw);
  if (ok.success) return ok.data;
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (typeof r.reply !== "string") throw new Error("AI answer had no reply text");
  const pick = <T>(s: z.ZodType<T>, v: unknown, fallback: T): T => {
    const p = s.safeParse(v);
    return p.success ? p.data : fallback;
  };
  const ex = (r.extracted && typeof r.extracted === "object" ? r.extracted : {}) as Record<string, unknown>;
  const extracted = Object.fromEntries(
    (Object.keys(Extracted.shape) as (keyof Extracted)[]).map((k) => [k, pick(Extracted.shape[k] as z.ZodType, ex[k], EMPTY_EXTRACTED[k])]),
  ) as Extracted;
  return {
    reply: r.reply,
    intent: pick(Intent, r.intent, "other"),
    action: pick(Action, r.action, "none"),
    slotId: pick(z.string().nullable(), r.slotId, null),
    offeredSlotIds: pick(z.array(z.string()), r.offeredSlotIds, []),
    extracted,
    summary: pick(z.string(), r.summary, ""),
    nextBestAction: pick(z.string(), r.nextBestAction, ""),
    sentiment: pick(Decision.shape.sentiment, r.sentiment, "neutral"),
  };
}
