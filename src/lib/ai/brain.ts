import { config } from "../config";
import { treatmentLabel } from "../business";
import { claudeDecide, claudePersona } from "./claude";
import { compatDecide, compatPersona, resetCompat } from "./openai-compatible";
import { AiRateLimitError, AiUnavailableError } from "./errors";
import { MEDICAL, scriptedDecide, scriptedPersona } from "./scripted";
import { fmtTime } from "../time";
import type { BrainInput } from "./context";
import type { Decision } from "./schema";
import { store } from "../store";
import type { AiChoice, AiOption, ScenarioId } from "../types";

const g = globalThis as unknown as { __brainState?: { disabledReason?: string; pausedUntil?: number; lastError?: string } };
const state = (g.__brainState ??= {});

// ---------------------------------------------------------------------------
// Model choice: env vars set the default; the console can switch at any time.

const CLAUDE_MODELS: [string, string][] = [
  ["claude-opus-5-5", "Claude Opus 5.5 · best"],
  ["claude-sonnet-5-5", "Claude Sonnet 5.5"],
  ["claude-haiku-5-5", "Claude Haiku 5.5 · cheapest"],
];
/**
 * Free-tier Gemini models, fastest first. Measured 2026-12-17 on a free key:
 * flash-lite-latest ~2–6 s; 3.1 Flash-Lite ~3 s; 3.5 Flash-Lite ~12 s; 3.8 Flash often "high demand" (503).
 */
const GEMINI_MODELS: [string, string][] = [
  ["gemini-flash-lite-latest", "Gemini Flash-Lite · free · recommended"],
  ["gemini-3.1-flash-lite", "Gemini 3.1 Flash-Lite · free"],
  ["gemini-3.5-flash-lite", "Gemini 3.5 Flash-Lite · free (slower)"],
  ["gemini-3.8-flash", "Gemini 3.8 Flash · free (often busy)"],
];

export function aiOptions(): AiOption[] {
  const opts: AiOption[] = [];
  const claude = [...CLAUDE_MODELS];
  if (!claude.some(([id]) => id === config.anthropicModel)) claude.push([config.anthropicModel, config.anthropicModel]);
  for (const [model, label] of claude) opts.push({ provider: "claude", model, label, group: "Claude (paid API)", available: config.claudeConfigured });

  const name = config.llm.providerName;
  const compat = name === "Gemini" ? [...GEMINI_MODELS] : [];
  if (!compat.some(([id]) => id === config.llm.model)) compat.push([config.llm.model, config.llm.model]);
  for (const [model, label] of compat) opts.push({ provider: "compat", model, label, group: name === "Gemini" ? "Gemini (free tier)" : name, available: Boolean(config.llm.apiKey) });

  opts.push({ provider: "scripted", model: "rules", label: "Rules only · no AI", group: "Offline", available: true });
  return opts;
}

function envDefault(): AiChoice {
  const provider = config.aiProvider;
  // Nothing configured for the default provider: start on the rules engine instead of failing first.
  if ((provider === "claude" && !config.claudeConfigured) || (provider === "compat" && !config.llm.apiKey)) return { provider: "scripted", model: "rules" };
  return { provider, model: provider === "claude" ? config.anthropicModel : provider === "compat" ? config.llm.model : "rules" };
}

export function currentAi(): AiChoice {
  const picked = store.state.settings.ai;
  if (picked && aiOptions().some((o) => o.provider === picked.provider && o.model === picked.model && o.available)) return picked;
  return envDefault();
}

/** Switch the AI from the console. Returns false if that option isn't offered or has no key. */
export function setAi(choice: AiChoice): boolean {
  const opt = aiOptions().find((o) => o.provider === choice.provider && o.model === choice.model);
  if (!opt?.available) return false;
  store.state.settings.ai = { provider: opt.provider, model: opt.model };
  resetBrain();
  resetCompat();
  store.touch();
  return true;
}

function providerName(): string {
  return currentAi().provider === "claude" ? "Claude" : config.llm.providerName;
}

function modelName(): string {
  return currentAi().model;
}

function paused(): boolean {
  return Boolean(state.pausedUntil && Date.now() < state.pausedUntil);
}

export function engineLabel(): string {
  if (currentAi().provider === "scripted") return "Scripted rules (offline)";
  if (state.disabledReason) return `Scripted rules (${providerName()} unavailable)`;
  if (paused()) return `${providerName()} · ${modelName()} (quota pause until ${fmtTime(state.pausedUntil!)})`;
  return `${providerName()} · ${modelName()}`;
}

export interface BrainResult {
  decision: Decision;
  /** Which engine produced the decision, for the activity log. */
  engine: string;
  ms: number;
  fallbackReason?: string;
  /** Set when the rules engine's safety check replaced the AI's answer. */
  safetyOverride?: string;
}

/** Records why the AI couldn't answer, and whether to stop or pause trying. */
function noteFailure(err: unknown, what: string): string {
  const reason = err instanceof Error ? err.message : String(err);
  if (err instanceof AiUnavailableError) state.disabledReason = reason;
  else if (err instanceof AiRateLimitError && err.retryAfterMs > 0) state.pausedUntil = Date.now() + err.retryAfterMs;
  state.lastError = reason;
  console.warn(`[brain] ${what} via ${providerName()} failed, using rules:`, reason);
  return reason;
}

export async function decide(input: BrainInput): Promise<BrainResult> {
  const t0 = Date.now();
  const { provider, model } = currentAi();
  if (provider !== "scripted") {
    if (state.disabledReason || paused()) {
      const why = state.disabledReason ?? `free AI quota pause until ${fmtTime(state.pausedUntil!)}`;
      return { decision: scriptedDecide(input), engine: "Scripted rules", ms: Date.now() - t0, fallbackReason: why };
    }
    try {
      if (provider === "claude") return { decision: await claudeDecide(input, model), engine: engineLabel(), ms: Date.now() - t0 };
      const decision = await compatDecide(input, model);
      const override = safetyCheck(input, decision);
      return {
        decision: override?.decision ?? decision,
        engine: engineLabel(),
        ms: Date.now() - t0,
        safetyOverride: override?.reason,
      };
    } catch (err) {
      const reason = noteFailure(err, "reply");
      return { decision: scriptedDecide(input), engine: "Scripted rules", ms: Date.now() - t0, fallbackReason: reason };
    }
  }
  return { decision: scriptedDecide(input), engine: "Scripted rules", ms: Date.now() - t0 };
}

/** Next text from a simulated lead persona (hands-free demo scenarios). */
export async function personaReply(scenario: ScenarioId, input: BrainInput): Promise<string> {
  if (scenario === "ghost") return "";
  const { provider, model } = currentAi();
  if (provider !== "scripted" && !state.disabledReason && !paused()) {
    try {
      const treatment = treatmentLabel(input.lead.fields.treatment);
      return provider === "claude" ? await claudePersona(scenario, input, treatment, model) : await compatPersona(scenario, input, treatment, model);
    } catch (err) {
      noteFailure(err, "persona");
    }
  }
  return scriptedPersona(scenario, input.lead, input.transcript);
}

/** Lets the console retry the AI after the key or quota was fixed. */
export function resetBrain() {
  state.disabledReason = undefined;
  state.pausedUntil = undefined;
  state.lastError = undefined;
}

// ---------------------------------------------------------------------------
// Safety net for smaller models: the rules engine reads every message too, and its
// answer wins when it spots something the AI's answer didn't act on.

/** "no medications", "not on any meds", "no allergies": these alone are not medical flags. */
const NEGATED_MEDICAL = /\b(no|none|without( any)?|not (on|taking) any|don't (take|have) any|do not (take|have) any)\s+(medical\s+)?(medications?|meds|allerg\w*|conditions?|issues?|problems?)\b/gi;
const SAFE_ACTIONS: Decision["action"][] = ["opt_out", "handoff", "mark_not_eligible"];

function safetyCheck(input: BrainInput, ai: Decision): { decision: Decision; reason: string } | null {
  if (SAFE_ACTIONS.includes(ai.action)) return null;
  const rules = scriptedDecide(input);
  const lastIn = [...input.transcript].reverse().find((m) => m.direction === "in")?.body ?? "";
  // Keep the AI's other findings; take the rules engine's safety facts and response.
  const merged = (reason: string) => ({
    reason,
    decision: {
      ...rules,
      summary: ai.summary || rules.summary,
      extracted: {
        ...ai.extracted,
        pregnantOrNursing: rules.extracted.pregnantOrNursing ?? ai.extracted.pregnantOrNursing,
        isAdult: rules.extracted.isAdult ?? ai.extracted.isAdult,
        newMedicalFlags: [...new Set([...ai.extracted.newMedicalFlags, ...rules.extracted.newMedicalFlags])],
      },
    },
  });
  if (rules.action === "opt_out") return merged("opt-out request");
  if (rules.action === "handoff" && rules.intent === "human_requested") return merged("asked for a person");
  if (rules.action === "handoff" && rules.extracted.newMedicalFlags.length && MEDICAL.test(lastIn.replace(NEGATED_MEDICAL, " ")))
    return merged(`medical question (${rules.extracted.newMedicalFlags.join(", ")})`);
  if (rules.action === "mark_not_eligible") return merged(rules.extracted.isAdult === false ? "under 18" : "pregnant or nursing");
  return null;
}
