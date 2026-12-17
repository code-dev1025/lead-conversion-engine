import { config } from "./config";

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export function bad(message: string, status = 400) {
  return json({ error: message }, status);
}

/** Console endpoints are open locally; set CONSOLE_KEY when the app is deployed publicly. */
export function consoleAuthorized(req: Request): boolean {
  const key = config.consoleKey;
  if (!key) return true;
  const url = new URL(req.url);
  return req.headers.get("x-console-key") === key || url.searchParams.get("key") === key;
}

const g = globalThis as unknown as { __rate?: Map<string, number[]> };
/** Tiny in-memory rate limit for the public lead form. */
export function rateLimited(req: Request, limit = 8, windowMs = 60_000): boolean {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "local";
  const map: Map<string, number[]> = (g.__rate ??= new Map<string, number[]>());
  const now = Date.now();
  const hits = (map.get(ip) ?? []).filter((t) => now - t < windowMs);
  hits.push(now);
  map.set(ip, hits);
  return hits.length > limit;
}
