/**
 * Sliding-window request limiter for free AI tiers (requests per minute).
 *
 * "high" callers (the concierge answering a lead) always go first; "low" callers
 * (simulated lead personas) only take a slot when no high caller is waiting.
 * A caller that can't get a slot within its wait budget gets `false` and the
 * brain answers with the rules engine instead.
 */
const WINDOW_MS = 60_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class RateLimiter {
  private stamps: number[] = [];
  private highWaiting = 0;

  constructor(private readonly perMinute: () => number) {}

  private prune(now: number) {
    while (this.stamps.length && this.stamps[0] <= now - WINDOW_MS) this.stamps.shift();
  }

  async acquire(priority: "high" | "low", maxWaitMs: number): Promise<boolean> {
    const deadline = Date.now() + maxWaitMs;
    if (priority === "high") this.highWaiting++;
    try {
      for (;;) {
        const now = Date.now();
        this.prune(now);
        const hasRoom = this.stamps.length < this.perMinute();
        if (hasRoom && (priority === "high" || this.highWaiting === 0)) {
          this.stamps.push(now);
          return true;
        }
        const left = deadline - now;
        if (left <= 0) return false;
        const nextFree = hasRoom ? 250 : this.stamps[0] + WINDOW_MS - now + 25;
        await sleep(Math.max(100, Math.min(nextFree, left, 2_000)));
      }
    } finally {
      if (priority === "high") this.highWaiting--;
    }
  }

  /** Requests made in the last minute. */
  used(): number {
    this.prune(Date.now());
    return this.stamps.length;
  }
}
