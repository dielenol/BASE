import { getBackgroundBudget } from "@/lib/background-budget";
import { after, connection } from "next/server";

import { AppShell } from "@/components/app-shell";
import { PwaProvider } from "@/components/pwa-provider";
import { requirePageUser } from "@/modules/auth/page";
import { getCalendarRecoveryCount, processCalendarMutationQueue } from "@/modules/calendar/mutations";
import { reconcileStaleCalendars } from "@/modules/calendar/sync";
import { scheduleWorkerWake } from "@/modules/notifications/wake";
import { listNavigationGames } from "@/modules/knowledge/repository";

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const user = await requirePageUser();
  const [navigationGames, recoveryCount] = await Promise.all([listNavigationGames(user.id), getCalendarRecoveryCount(user.id)]);

  after(async () => {
    try {
      if (!(await getBackgroundBudget()).allowed) return;
      const mutations = await processCalendarMutationQueue(10, user.id);
      const reconciled = await reconcileStaleCalendars(user.id);
      if (mutations.length > 0 || reconciled.some((result) => "mode" in result)) {
        await scheduleWorkerWake();
      }
    } catch {
      // Calendar status remains visible in Settings and cron reconciliation retries it.
    }
  });

  return <><PwaProvider /><AppShell user={user} games={navigationGames} recoveryCount={recoveryCount}>{children}</AppShell></>;
}
