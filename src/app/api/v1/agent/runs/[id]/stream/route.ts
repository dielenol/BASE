import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { jsonError } from "@/lib/http";
import { requireAgentBrowser } from "@/modules/agent-auth/http";
import { getAgentRun, type AgentRunDto } from "@/modules/agent-runs/repository";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function GET(request: Request, context: RouteContext<"/api/v1/agent/runs/[id]/stream">) {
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
        const until = Date.now() + 25_000;
        let run: AgentRunDto = initial;
        let revision = "";
        try {
          while (!stop.signal.aborted) {
            const key = `${run.generation}:${run.status}:${run.progress?.revision ?? 0}`;
            if (revision !== key) {
              controller.enqueue(encoder.encode(`event: run\ndata: ${JSON.stringify({ run })}\n\n`));
              revision = key;
            }
            if (!["queued", "running"].includes(run.status) || Date.now() >= until) break;
            await delay(750, undefined, { signal: stop.signal });
            run = await getAgentRun(user.id, id);
          }
        } catch {
          // No raw database, provider or authentication errors enter the stream.
          if (!stop.signal.aborted) controller.enqueue(encoder.encode("event: reconnect\ndata: {}\n\n"));
        } finally {
          request.signal.removeEventListener("abort", abort);
          if (!stop.signal.aborted) controller.close();
          stop.abort();
        }
      },
      cancel() { request.signal.removeEventListener("abort", abort); stop.abort(); },
    });
    return new Response(body, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-store", "x-accel-buffering": "no" } });
  } catch (error) { return jsonError(error); }
}
