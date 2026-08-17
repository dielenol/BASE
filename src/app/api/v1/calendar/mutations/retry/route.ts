import { after } from "next/server";

import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import {
  processCalendarMutationQueue,
  retryFailedCalendarMutations,
} from "@/modules/calendar/mutations";
import { scheduleWorkerWake } from "@/modules/notifications/wake";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const retried = await retryFailedCalendarMutations(user.id);
    if (retried.length > 0) {
      after(async () => {
        try {
          await processCalendarMutationQueue(25, user.id);
          await scheduleWorkerWake();
        } catch {
          // The queue stays pending and the app/cron reconciliation will retry it.
        }
      });
    }
    return Response.json({ retried: retried.length });
  } catch (error) {
    return jsonError(error);
  }
}
