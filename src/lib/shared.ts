/**
 * Shared demo state for hosts that run several copies of the app (Vercel).
 *
 * The app keeps its state in memory. On Vercel more than one server instance can be
 * alive at once, each with its own memory, so a lead created on one could be missing on
 * another. With a Redis database (Upstash, free plan) every instance saves its state
 * there and reloads it when another instance has saved something newer.
 *
 * Without the env vars nothing changes: the app runs from memory as before.
 * Env (any one):
 *   REDIS_URL                                  a regular Redis server (e.g. Vercel's Redis integration)
 *   KV_REST_API_URL + KV_REST_API_TOKEN        Upstash over HTTPS (Vercel's Upstash integration)
 *   UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN
 */
import { createClient } from "redis";
import { store } from "./store";
import { track } from "./background";
import type { DemoState } from "./types";

const REDIS_URL = () => process.env.REDIS_URL?.trim() || undefined;
const URL_ = () => process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = () => process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
export const sharedEnabled = () => Boolean(REDIS_URL() || (URL_() && TOKEN()));

const PREFIX = process.env.SHARED_KEY_PREFIX ?? "lead-engine";
const K = { state: `${PREFIX}:state`, rev: `${PREFIX}:rev`, job: (id: string) => `${PREFIX}:job:${id}` };

const g = globalThis as unknown as {
  __redis?: Promise<RedisClient>;
  __shared?: { rev: number; ready: boolean; pulling: Promise<void> | null; pushing: Promise<void> | null; again: boolean };
};
const S = (g.__shared ??= { rev: -1, ready: false, pulling: null, pushing: null, again: false });

type Cmd = (string | number)[];

function makeClient() {
  const client = createClient({ url: REDIS_URL(), socket: { connectTimeout: 5000, reconnectStrategy: (n) => Math.min(n * 200, 2000) } });
  client.on("error", (err) => console.error("[shared] redis:", err instanceof Error ? err.message : err));
  return client;
}
type RedisClient = ReturnType<typeof makeClient>;

/** One connection per server instance, reused across requests. */
function redisClient(): Promise<RedisClient> {
  const pending = (g.__redis ??= (async () => {
    const client = makeClient();
    await client.connect();
    return client;
  })().catch((err) => {
    g.__redis = undefined; // try again on the next call
    throw err;
  }));
  return pending;
}

async function pipeline(cmds: Cmd[]): Promise<unknown[]> {
  if (REDIS_URL()) {
    const client = await redisClient();
    // Commands sent in the same tick are pipelined by the client automatically.
    return Promise.all(cmds.map((c) => client.sendCommand(c.map(String))));
  }
  const res = await fetch(`${URL_()}/pipeline`, {
    method: "POST",
    headers: { authorization: `Bearer ${TOKEN()}`, "content-type": "application/json" },
    body: JSON.stringify(cmds),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Redis ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const out = (await res.json()) as { result?: unknown; error?: string }[];
  const err = out.find((r) => r.error);
  if (err) throw new Error(`Redis: ${err.error}`);
  return out.map((r) => r.result);
}

/** Load the newest shared state if another instance saved one since we last looked. */
export function syncShared(): Promise<void> {
  if (!sharedEnabled()) return Promise.resolve();
  S.pulling ??= (async () => {
    try {
      const [rev] = await pipeline([["GET", K.rev]]);
      const remote = Number(rev ?? 0);
      if (remote !== S.rev && remote > 0) {
        const [json, rev2] = await pipeline([["GET", K.state], ["GET", K.rev]]);
        if (typeof json === "string") {
          store.replaceState(JSON.parse(json) as DemoState);
          S.rev = Number(rev2 ?? remote);
        }
      } else if (remote === 0) S.rev = 0;
      S.ready = true;
    } catch (err) {
      console.error("[shared] pull failed:", err);
    } finally {
      S.pulling = null;
    }
  })();
  return S.pulling;
}

/** Save our state for the other instances (one write at a time; the latest state wins). */
function push(state: DemoState) {
  if (!sharedEnabled() || !S.ready) return; // never overwrite shared state before loading it
  if (S.pushing) {
    S.again = true;
    return;
  }
  S.pushing = track(
    (async () => {
      try {
        do {
          S.again = false;
          const [, rev] = await pipeline([
            ["SET", K.state, JSON.stringify(state)],
            ["INCR", K.rev],
          ]);
          S.rev = Number(rev);
        } while (S.again && (state = store.state));
      } catch (err) {
        console.error("[shared] push failed:", err);
      } finally {
        S.pushing = null;
      }
    })(),
  );
}
store.onSaved = push;

/**
 * Claim a scheduled step so only one instance runs it (no duplicate texts or emails).
 * Always true when shared storage is off.
 */
export async function claimJob(jobId: string): Promise<boolean> {
  if (!sharedEnabled()) return true;
  try {
    const [ok] = await pipeline([["SET", K.job(jobId), "1", "NX", "EX", 3600]]);
    return ok === "OK";
  } catch (err) {
    console.error("[shared] claim failed:", err);
    return true;
  }
}
