import { assertCronAuthorization, jsonError } from "@/lib/http";
import { processCalendarMutationQueue } from "@/modules/calendar/mutations";
import { reconcileAllCalendars } from "@/modules/calendar/sync";
import { renewExpiringWatches } from "@/modules/calendar/watch";
import { sendDueNotifications } from "@/modules/notifications/push";
import { generateAllRecurringTasks } from "@/modules/tasks/recurrence";

export async function GET(request: Request) {
  try {
    assertCronAuthorization(request);
    const [mutations, sync, watches, notifications, recurringTasks] = await Promise.all([
      processCalendarMutationQueue(),
      reconcileAllCalendars(),
      renewExpiringWatches(),
      sendDueNotifications(),
      generateAllRecurringTasks(),
    ]);
    return Response.json({ mutations, sync, watches, notifications, recurringTasks });
  } catch (error) {
    return jsonError(error);
  }
}
