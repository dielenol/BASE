import { after } from "next/server";
import { z } from "zod";
import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import { calendarMutationQueue, timeBlocks } from "@/db/schema";
import { jsonError } from "@/lib/http";
import { readAgentBody, requireAgentBrowser } from "@/modules/agent-auth/http";
import { approveAgentPlan } from "@/modules/agent-plans/repository";
import { processCalendarMutationQueue } from "@/modules/calendar/mutations";

export async function POST(request: Request, context: RouteContext<"/api/v1/agent/proposals/[id]/approve">) {
  try {
    const user = await requireAgentBrowser(request, true);
    const input = z.object({ taskIds: z.array(z.uuid()).min(1).max(3), expectedHash: z.string().regex(/^[a-f0-9]{64}$/) }).strict().parse(JSON.parse(await readAgentBody(request, 2048)));
    const result = await approveAgentPlan(user.id, z.uuid().parse((await context.params).id), input);
    after(async () => {
      try {
        const intents = await getDb().select({ id: calendarMutationQueue.id }).from(calendarMutationQueue)
          .innerJoin(timeBlocks, eq(timeBlocks.externalEventId, calendarMutationQueue.externalEventId))
          .where(and(eq(calendarMutationQueue.userId, user.id), eq(timeBlocks.userId, user.id), inArray(timeBlocks.id, result.application.timeBlockIds)));
        for (const intent of intents) await processCalendarMutationQueue(1, user.id, intent.id);
      } catch (error) { console.error("agent_calendar_dispatch_failed", { name: error instanceof Error ? error.name : "UnknownError" }); }
    });
    return Response.json(result, { headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
