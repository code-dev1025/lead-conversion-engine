import { connection } from "next/server";
import { publicState } from "@/lib/engine";
import { store } from "@/lib/store";
import { bad, consoleAuthorized } from "@/lib/http";
import { syncShared } from "@/lib/shared";

/** Server-Sent Events: pushes the full demo state to the console whenever it changes. */
export async function GET(req: Request) {
  await connection();
  await syncShared();
  if (!consoleAuthorized(req)) return bad("Unauthorized", 401);
  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream({
    start(controller) {
      let closed = false;
      const send = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup();
        }
      };
      const push = () => send(`data: ${JSON.stringify(publicState())}\n\n`);
      const heartbeat = setInterval(() => send(`: ping\n\n`), 15_000);
      // Pick up changes saved by other server instances (shared storage; no-op without it).
      const watch = setInterval(() => void syncShared(), 2_000);

      cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        clearInterval(watch);
        store.bus.off("change", push);
        try {
          controller.close();
        } catch {}
      };

      store.bus.on("change", push);
      req.signal.addEventListener("abort", cleanup);
      send(`retry: 2000\n\n`);
      push();
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
