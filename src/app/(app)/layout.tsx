import { after, connection } from "next/server";

import { AppShell } from "@/components/app-shell";
import { requirePageUser } from "@/modules/auth/page";
import { processCalendarMutationQueue } from "@/modules/calendar/mutations";
import { reconcileStaleCalendars } from "@/modules/calendar/sync";

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const user = await requirePageUser();

  after(async () => {
    try {
      await processCalendarMutationQueue(10, user.id);
      await reconcileStaleCalendars(user.id);
    } catch {
      // Calendar status remains visible in Settings and cron reconciliation retries it.
    }
  });

  return <AppShell user={user}>{children}</AppShell>;
}
