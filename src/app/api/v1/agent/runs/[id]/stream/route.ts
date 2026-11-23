import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { jsonError } from "@/lib/http";
import { requireAgentBrowser } from "@/modules/agent-auth/http";
import { getAgentRun, type AgentRunDto } from "@/modules/agent-runs/repository";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function GET(request: Request, context: RouteContext<"/api/v1/agent/runs/[id]/stream">) {
  // Leave room for Vercel pool-release cleanup within the 30-second invocation.
  const until = Date.now() + 20_000;
  try {
    const user = await requireAgentBrowser(request);
    const id = z.uuid().parse((await context.params).id);
    const initial = await getAgentRun(user.id, id);
    const encoder = new TextEncoder();
    const stop = new AbortController();
    const abort = () => stop.abort();
    request.signal.addEventListener("abort", abort, { once: true });
    if (request.signal.aborted) stop.abort();
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        let expired = false;
        const expiry = setTimeout(() => { expired = true; stop.abort(); }, Math.max(0, until - Date.now()));
        const read = () => new Promise<AgentRunDto>((resolve, reject) => {
          const cancelled = () => reject(new Error("STREAM_STOPPED"));
          stop.signal.addEventListener("abort", cancelled, { once: true });
          if (stop.signal.aborted) { stop.signal.removeEventListener("abort", cancelled); cancelled(); return; }
          void getAgentRun(user.id, id).then(resolve, reject)
            .finally(() => stop.signal.removeEventListener("abort", cancelled));
        });
        let run: AgentRunDto = initial;
        let revision = "";
        try {
          while (!stop.signal.aborted && Date.now() < until) {
            const key = `${run.generation}:${run.status}:${run.progress?.revision ?? 0}`;
            const changed = revision !== key;
            if (changed) {
              controller.enqueue(encoder.encode(`event: run\ndata: ${JSON.stringify({ run })}\n\n`));
              revision = key;
            }
            if (!["queued", "running"].includes(run.status) || Date.now() >= until) break;
            await delay(Math.min(changed ? 2_000 : 5_000, Math.max(0, until - Date.now())), undefined, { signal: stop.signal });
            if (stop.signal.aborted || Date.now() >= until) break;
            run = await read();
          }
        } catch {
          // No raw database, provider or authentication errors enter the stream.
          if (!stop.signal.aborted) controller.enqueue(encoder.encode("event: reconnect\ndata: {}\n\n"));
        } finally {
          clearTimeout(expiry);
          request.signal.removeEventListener("abort", abort);
          try {
            if (expired || !stop.signal.aborted && Date.now() >= until) controller.enqueue(encoder.encode("event: rollover\ndata: {}\n\n"));
            controller.close();
          } catch { /* A cancelled reader already owns closure. */ }
          stop.abort();
        }
      },
      cancel() { request.signal.removeEventListener("abort", abort); stop.abort(); },
    });
    return new Response(body, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-store", "x-accel-buffering": "no" } });
  } catch (error) { return jsonError(error); }
}
