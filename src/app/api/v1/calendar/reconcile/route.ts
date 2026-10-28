import { requireBackgroundBudget } from "@/lib/background-budget";
import { after } from "next/server";

import { assertCronAuthorization, jsonError } from "@/lib/http";
import { processCalendarMutationQueue } from "@/modules/calendar/mutations";
import { reconcileAllCalendars } from "@/modules/calendar/sync";
import { reconcileCalendarWatches } from "@/modules/calendar/watch";
import { getNotificationDispatchOwner } from "@/modules/notifications/repository";
import { sendDueNotifications } from "@/modules/notifications/push";
import { scheduleWorkerWake } from "@/modules/notifications/wake";
import { generateAllRecurringTasks } from "@/modules/tasks/recurrence";

export async function GET(request: Request) {
  try {
    assertCronAuthorization(request);
    await requireBackgroundBudget();
    const mutations = await processCalendarMutationQueue();
    const dispatchOwner = await getNotificationDispatchOwner();
    const [sync, watches, notifications, recurringTasks] = await Promise.all([
      reconcileAllCalendars(),
      reconcileCalendarWatches(),
      dispatchOwner === "legacy"
        ? sendDueNotifications()
        : Promise.resolve({ status: "skipped" as const, owner: dispatchOwner }),
      generateAllRecurringTasks(),
    ]);
    after(scheduleWorkerWake);
    return Response.json({
      mutations,
      sync,
      watches,
      notifications,
      recurringTasks,
      dispatchOwner,
    });
  } catch (error) {
    return jsonError(error);
  }
}
