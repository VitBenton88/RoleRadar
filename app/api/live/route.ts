import { appDb } from "@/lib/db/app";
import { dataVersion, liveSnapshot } from "@/lib/repo/live";

const POLL_MS = 2000;
/** A comment line now and then keeps idle connections from being dropped. */
const KEEPALIVE_MS = 25_000;

/**
 * Server-sent events: a snapshot on connect, then another whenever the worker's writes change it.
 * The worker is another process, so this watches SQLite's data_version rather than an in-memory event.
 */
export async function GET(req: Request) {
  const db = await appDb();
  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setInterval> | undefined;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (text: string) => {
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          stop(); // the client went away between polls
        }
      };
      const stop = () => {
        clearInterval(timer);
        timer = undefined;
        try {
          controller.close();
        } catch {
          // already closed
        }
      };

      let version = await dataVersion(db);
      let last = JSON.stringify(await liveSnapshot(db));
      if (req.signal.aborted) return stop(); // left while we read the first snapshot: don't start polling
      send(`data: ${last}\n\n`);

      let sinceKeepalive = 0;
      let busy = false;
      timer = setInterval(async () => {
        if (busy) return;
        busy = true;
        try {
          const v = await dataVersion(db);
          if (v !== version) {
            version = v;
            const next = JSON.stringify(await liveSnapshot(db));
            if (next !== last) {
              last = next;
              send(`data: ${next}\n\n`);
              sinceKeepalive = 0;
            }
          }
          sinceKeepalive += POLL_MS;
          if (sinceKeepalive >= KEEPALIVE_MS) {
            send(": keepalive\n\n");
            sinceKeepalive = 0;
          }
        } catch {
          // A locked or busy database: try again on the next tick.
        } finally {
          busy = false;
        }
      }, POLL_MS);

      req.signal.addEventListener("abort", stop);
    },
    cancel() {
      clearInterval(timer);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
