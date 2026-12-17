"use client";

import { useEffect, useRef, useState } from "react";
import type { PublicState } from "@/lib/types";

const KEY_STORAGE = "lead-engine-console-key";

/**
 * The optional console password (CONSOLE_KEY). It comes from ?key= in the address,
 * or from what this browser remembered last time, so /console works on its own.
 */
export function consoleKey(): string | null {
  if (typeof window === "undefined") return null;
  const fromUrl = new URLSearchParams(window.location.search).get("key");
  try {
    if (fromUrl) localStorage.setItem(KEY_STORAGE, fromUrl);
    return fromUrl ?? localStorage.getItem(KEY_STORAGE);
  } catch {
    return fromUrl;
  }
}

/** Remember a password typed into the console's sign-in box and reload with it. */
export function saveConsoleKey(key: string) {
  try {
    localStorage.setItem(KEY_STORAGE, key);
  } catch {}
  const url = new URL(window.location.href);
  url.searchParams.set("key", key);
  window.location.replace(url.toString());
}

/** Live demo state over Server-Sent Events, with polling as a fallback. */
export function useDemoState() {
  const [state, setState] = useState<PublicState | null>(null);
  const [connected, setConnected] = useState(false);
  /** "missing": protected and no password given; "wrong": the password was refused. */
  const [locked, setLocked] = useState<null | "missing" | "wrong">(null);
  const offset = useRef(0);

  useEffect(() => {
    let es: EventSource | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;
    let stopped = false;
    // EventSource can't send headers, so the optional console key travels as ?key=.
    const key = consoleKey();
    const qs = key ? `?key=${encodeURIComponent(key)}` : "";

    const apply = (s: PublicState) => {
      offset.current = s.meta.serverTime - Date.now();
      setState(s);
    };

    const startPolling = () => {
      if (poll) return;
      poll = setInterval(async () => {
        try {
          const r = await fetch(`/api/state${qs}`, { cache: "no-store" });
          if (r.status === 401) {
            // Protected console: stop retrying and ask for the password instead of spinning.
            stopped = true;
            es?.close();
            if (poll) clearInterval(poll);
            setLocked(key ? "wrong" : "missing");
            return;
          }
          if (r.ok) {
            setLocked(null);
            apply(await r.json());
          }
        } catch {}
      }, 1500);
    };

    const connect = () => {
      if (stopped) return;
      es = new EventSource(`/api/stream${qs}`);
      es.onopen = () => {
        setConnected(true);
        if (poll) {
          clearInterval(poll);
          poll = null;
        }
      };
      es.onmessage = (e) => {
        try {
          apply(JSON.parse(e.data));
        } catch {}
      };
      es.onerror = () => {
        setConnected(false);
        if (!stopped) startPolling();
      };
    };

    connect();
    return () => {
      stopped = true;
      es?.close();
      if (poll) clearInterval(poll);
    };
  }, []);

  return { state, connected, locked, serverNow: () => Date.now() + offset.current };
}

/** Re-render on an interval (for countdowns and live timers). */
export function useTick(ms = 250) {
  const [, set] = useState(0);
  useEffect(() => {
    const t = setInterval(() => set((n) => n + 1), ms);
    return () => clearInterval(t);
  }, [ms]);
}

export async function post(url: string, body: unknown = {}) {
  const key = consoleKey();
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...(key ? { "x-console-key": key } : {}) },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error ?? `Request failed (${res.status})`);
  }
  return res.json();
}
