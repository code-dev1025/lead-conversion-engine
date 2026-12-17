import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { CONCIERGE_SYSTEM, personaSystem } from "./prompts";
import { Decision, PersonaReply } from "./schema";
import { decidePrompt, personaPrompt, type BrainInput } from "./context";
import { AiUnavailableError } from "./errors";
import type { ScenarioId } from "../types";

let client: Anthropic | null = null;
function getClient(): Anthropic {
  // Credentials resolve from ANTHROPIC_API_KEY or an `ant auth login` profile.
  // The constructor can throw CredentialsError; callers route that through wrap().
  client ??= new Anthropic({ timeout: 45_000, maxRetries: 2 });
  return client;
}

/** Messages API call with structured output. Refusals fall back server-side to Anthropic's default fallback model. */
async function structured<T>(model: string, system: string, user: string, format: Parameters<typeof betaZodOutputFormat>[0]) {
  const res = await getClient().beta.messages.parse({
    model,
    max_tokens: 8000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    // SMS turns are latency-sensitive and short: low effort keeps replies to a few seconds.
    output_config: { effort: "low", format: betaZodOutputFormat(format) },
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: user }],
  });
  if (res.stop_reason === "refusal") throw new Error(`Model declined: ${res.stop_details?.category ?? "unknown"}`);
  if (res.stop_reason === "max_tokens") throw new Error("Model output was truncated");
  if (!res.parsed_output) throw new Error("Model returned no parseable output");
  return res.parsed_output as T;
}

export async function claudeDecide(input: BrainInput, model: string): Promise<Decision> {
  try {
    return await structured<Decision>(model, CONCIERGE_SYSTEM, decidePrompt(input), Decision);
  } catch (err) {
    throw wrap(err);
  }
}

export async function claudePersona(scenario: ScenarioId, input: BrainInput, treatment: string, model: string): Promise<string> {
  try {
    const out = await structured<PersonaReply>(model, personaSystem(scenario, input.lead.firstName, treatment), personaPrompt(input), PersonaReply);
    return out.reply.trim();
  } catch (err) {
    throw wrap(err);
  }
}

function wrap(err: unknown): Error {
  if (err instanceof Anthropic.CredentialsError) {
    return new AiUnavailableError("No Claude credentials found (set ANTHROPIC_API_KEY or run `ant auth login`)");
  }
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return new AiUnavailableError("Claude credentials are invalid");
  }
  if (err instanceof Anthropic.APIError) return new Error(`Claude API ${err.status}: ${err.message}`);
  return err instanceof Error ? err : new Error(String(err));
}
