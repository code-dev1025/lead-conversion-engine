import { after } from "next/server";
import { store } from "./store";

/**
 * Background work started by a request (the instant SMS, AI replies, automation steps).
 *
 * On a normal server this changes nothing. On Vercel the server is paused as soon as
 * the response is sent, so a route calls `keepAlive()` and Vercel keeps the function
 * running (via `after`) until the work it started is done and no automation step is
 * due soon.
 */
const g = globalThis as unknown as { __bgWork?: Set<Promise<unknown>> };
const pending = (g.__bgWork ??= new Set());

/** Remember a fire-and-forget promise so keepAlive() can wait for it. */
export function track<T>(p: Promise<T>): Promise<T> {
  pending.add(p);
  void p.then(
    () => pending.delete(p),
    () => pending.delete(p),
  );
  return p;
}

const SOON_MS = 45_000; // keep running for steps due within this window
const MAX_MS = 280_000; // stay under Vercel's default 300 s function limit
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function busy(): boolean {
  if (pending.size > 0) return true;
  const now = Date.now();
  const manual = store.state.settings.timeWarp === "manual";
  return store.state.jobs.some((j) => (!manual || j.kind === "persona_reply") && j.dueAt - now < SOON_MS);
}

/** Call from a route handler after it starts background work. */
export function keepAlive() {
  if (!process.env.VERCEL) return; // a normal server keeps running on its own
  after(async () => {
    const until = Date.now() + MAX_MS;
    while (Date.now() < until && busy()) await sleep(500);
    await sleep(800); // let the last state save start…
    while (Date.now() < until && pending.size > 0) await sleep(200); // …and finish
  });
}
