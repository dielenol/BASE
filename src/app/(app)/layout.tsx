import { after } from "next/server";

import { AppShell } from "@/components/app-shell";
import { requirePageUser } from "@/modules/auth/page";
import { reconcileStaleCalendars } from "@/modules/calendar/sync";

export const dynamic = "force-dynamic";

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageUser();

  after(async () => {
    try {
      await reconcileStaleCalendars(user.id);
    } catch {
      // Calendar status remains visible in Settings and cron reconciliation retries it.
    }
  });

  return <AppShell user={user}>{children}</AppShell>;
}
