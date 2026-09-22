import { AppNavigation } from "@/components/app-navigation";
import { BrandMark } from "@/components/brand-mark";
import { GlobalSearch } from "@/components/global-search";
import { InboxSyncProvider } from "@/components/inbox-sync-provider";
import { MobileNavigation } from "@/components/mobile-navigation";
import { QuickAdd } from "@/components/quick-add";
import { SignOutButton } from "@/components/sign-out-button";
import { TaskHierarchyActionProvider } from "@/components/task-hierarchy-action-provider";
import type { User } from "@/db/schema";
import type { NavigationGame } from "@/lib/navigation";

export function AppShell({ children, user, games }: { children: React.ReactNode; user: User; games: NavigationGame[] }) {
  return (
    <TaskHierarchyActionProvider>
      <InboxSyncProvider>
        <div className="min-h-dvh lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
          <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r bg-sidebar lg:flex">
            <div className="flex h-20 shrink-0 items-center gap-3 px-6">
              <BrandMark className="size-9" />
              <div>
                <div className="font-heading text-sm font-semibold tracking-tight">Life OS</div>
                <div className="text-[11px] text-muted-foreground">나만의 운영체제</div>
              </div>
            </div>
            <AppNavigation games={games} />
            <div className="shrink-0 border-t p-3">
              <div className="mb-2 min-w-0 px-2">
                <div className="truncate text-xs font-medium">{user.displayName || "Life OS Owner"}</div>
                <div className="truncate text-[11px] text-muted-foreground">{user.email}</div>
              </div>
              <SignOutButton />
            </div>
          </aside>

          <div id="app-shell-content" className="relative min-w-0 lg:col-start-2">
            <main className="mx-auto min-h-dvh w-full max-w-[1500px] px-4 pb-28 pt-6 sm:px-6 lg:px-8 lg:pb-12 lg:pt-8">
              <GlobalSearch />
              {children}
            </main>
          </div>

          <div className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 backdrop-blur lg:hidden">
            <MobileNavigation games={games} />
          </div>
          <QuickAdd />
        </div>
      </InboxSyncProvider>
    </TaskHierarchyActionProvider>
  );
}
