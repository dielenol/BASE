import { after } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import { calendarMutationQueue, timeBlocks } from "@/db/schema";
import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { processCalendarMutationQueue } from "@/modules/calendar/mutations";
import { applyPlanning } from "@/modules/planning/repository";
import { planningApplySchema } from "@/modules/planning/schemas";
export async function POST(request: Request) {
  try {
    assertSameOrigin(request); const user = await requireUser(); const input = planningApplySchema.parse(await request.json());
    const application = await applyPlanning(user.id, input);
    after(async () => {
      try {
        const intents = await getDb().select({ id: calendarMutationQueue.id }).from(calendarMutationQueue)
          .innerJoin(timeBlocks, eq(timeBlocks.externalEventId, calendarMutationQueue.externalEventId))
          .where(and(eq(calendarMutationQueue.userId, user.id), eq(timeBlocks.userId, user.id), inArray(timeBlocks.id, application.timeBlockIds)));
        for (const intent of intents) await processCalendarMutationQueue(1, user.id, intent.id);
      } catch (error) { console.error("planning_calendar_dispatch_failed", { name: error instanceof Error ? error.name : "UnknownError" }); }
    });
    return Response.json({ application }, { status: application.replayed ? 200 : 201 });
  } catch (error) { return jsonError(error); }
}
