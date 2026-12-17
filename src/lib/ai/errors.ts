/** The AI provider can't be used until settings change (missing or rejected key, unknown model). */
export class AiUnavailableError extends Error {}

/**
 * The AI provider is out of quota for now. The brain answers with the rules engine and
 * tries the provider again after `retryAfterMs` (0 = only this request was skipped).
 */
export class AiRateLimitError extends Error {
  constructor(
    message: string,
    readonly retryAfterMs: number,
  ) {
    super(message);
  }
}
