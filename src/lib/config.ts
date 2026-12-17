/**
 * Runtime configuration, read from environment variables (see .env.example).
 *
 * Mode is decided automatically:
 *   - LIVE        when GHL_PRIVATE_TOKEN and GHL_LOCATION_ID are set (and DEMO_MODE != "simulation")
 *   - SIMULATION  otherwise: every GHL workflow is emulated in-process, nothing leaves the server.
 */

function env(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() !== "" ? v.trim() : undefined;
}

export const config = {
  get mode(): "simulation" | "live" {
    if (env("DEMO_MODE") === "simulation") return "simulation";
    return env("GHL_PRIVATE_TOKEN") && env("GHL_LOCATION_ID") ? "live" : "simulation";
  },

  /** "native": GHL Conversation AI replies, middleware only scores. "custom": middleware replies + books. */
  get aiReplyMode(): "custom" | "native" {
    return env("AI_REPLY_MODE") === "native" ? "native" : "custom";
  },

  /**
   * Which AI writes the replies:
   *   "claude"   Anthropic API (ANTHROPIC_API_KEY or an `ant auth login` profile)
   *   "compat"   any OpenAI-compatible chat API; Google Gemini's free tier by default (GEMINI_API_KEY)
   *   "scripted" offline rules engine, no AI
   * AI_PROVIDER picks one explicitly; otherwise the key that is set decides.
   * Whatever is chosen, the rules engine answers whenever the AI can't.
   */
  get aiProvider(): "claude" | "compat" | "scripted" {
    const p = env("AI_PROVIDER")?.toLowerCase();
    if (p === "scripted") return "scripted";
    if (p === "claude" || p === "anthropic") return "claude";
    if (p === "gemini" || p === "openai" || p === "compat" || p === "openai-compatible") return "compat";
    if (env("ANTHROPIC_API_KEY")) return "claude";
    if (env("LLM_API_KEY") || env("GEMINI_API_KEY")) return "compat";
    return "claude";
  },

  /** True when Claude can be expected to work: a key is set, or AI_PROVIDER=claude (an `ant auth login` profile). */
  get claudeConfigured(): boolean {
    const p = env("AI_PROVIDER")?.toLowerCase();
    return Boolean(env("ANTHROPIC_API_KEY")) || p === "claude" || p === "anthropic";
  },

  get anthropicModel(): string {
    return env("ANTHROPIC_MODEL") ?? "claude-opus-5-5";
  },

  /** OpenAI-compatible chat API. Defaults point at Google Gemini's free tier. */
  llm: {
    get apiKey() {
      return env("LLM_API_KEY") ?? env("GEMINI_API_KEY");
    },
    get baseUrl() {
      return (env("LLM_BASE_URL") ?? "https://generativelanguage.googleapis.com/v1beta/openai").replace(/\/+$/, "");
    },
    get model() {
      return env("LLM_MODEL") ?? "gemini-flash-lite-latest";
    },
    /** Requests per minute to stay under (free tiers are strict). Check your limit in the provider's console. */
    get rpm(): number {
      const n = Number(env("LLM_RPM"));
      return Number.isFinite(n) && n > 0 ? n : 5;
    },
    /** Thinking depth for models that support `reasoning_effort`; "off" leaves the field out. */
    get reasoningEffort(): string | undefined {
      const v = env("LLM_REASONING_EFFORT") ?? "low";
      return v === "off" ? undefined : v;
    },
    /** Short provider name for the console badge. */
    get providerName(): string {
      const host = (() => {
        try {
          return new URL(this.baseUrl).hostname;
        } catch {
          return "AI";
        }
      })();
      if (host.endsWith("googleapis.com")) return "Gemini";
      if (host === "api.openai.com") return "OpenAI";
      if (host.endsWith("groq.com")) return "Groq";
      if (host.endsWith("openrouter.ai")) return "OpenRouter";
      if (host === "localhost" || host === "127.0.0.1") return "Local model";
      return host;
    },
  },

  ghl: {
    get token() {
      return env("GHL_PRIVATE_TOKEN");
    },
    get locationId() {
      return env("GHL_LOCATION_ID");
    },
    get calendarId() {
      return env("GHL_CALENDAR_ID");
    },
    get pipelineId() {
      return env("GHL_PIPELINE_ID");
    },
    get baseUrl() {
      return env("GHL_API_BASE") ?? "https://services.leadconnectorhq.com";
    },
    /** Shared secret GHL workflow webhooks must send (query ?secret= or header x-webhook-secret). */
    get webhookSecret() {
      return env("GHL_WEBHOOK_SECRET");
    },
    /** Optional GHL chat widget id, rendered on the landing page in live mode. */
    get chatWidgetId() {
      return env("NEXT_PUBLIC_GHL_CHAT_WIDGET_ID");
    },
  },

  /**
   * Persist demo state to disk so a server restart mid-demo keeps the board.
   * On Vercel only /tmp is writable (and it lasts as long as the server instance).
   */
  get dataFile(): string {
    return env("DATA_FILE") ?? (env("VERCEL") ? "/tmp/lead-engine/state.json" : ".data/state.json");
  },

  /** Protects the console's mutating endpoints when deployed publicly (optional). */
  get consoleKey(): string | undefined {
    return env("CONSOLE_KEY");
  },
};
