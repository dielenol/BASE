import Link from "next/link";

import { AppNavigation } from "@/components/app-navigation";
import { AgentChatLauncher, AgentChatProvider } from "@/components/agent/agent-chat-provider";
import { BrandMark } from "@/components/brand-mark";
import { GlobalSearch } from "@/components/global-search";
import { InboxSyncProvider } from "@/components/inbox-sync-provider";
import { MobileNavigation } from "@/components/mobile-navigation";
import { QuickAdd } from "@/components/quick-add";
import { RecoveryIndicator } from "@/components/recovery-indicator";
import { SignOutButton } from "@/components/sign-out-button";
import { TaskHierarchyActionProvider } from "@/components/task-hierarchy-action-provider";
import { SkipLink } from "@/components/ui/skip-link";
import type { User } from "@/db/schema";
import type { NavigationGame } from "@/lib/navigation";

export function AppShell({ children, user, games, recoveryCount = 0 }: { children: React.ReactNode; user: User; games: NavigationGame[]; recoveryCount?: number }) {
  const name = user.displayName?.trim() || "BASE Owner";

  return (
    <TaskHierarchyActionProvider>
      <InboxSyncProvider userId={user.id}>
        <AgentChatProvider key={user.id} userId={user.id}>
          <div className="min-h-dvh lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
            <SkipLink targetId="app-main">본문으로 건너뛰기</SkipLink>
            <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r bg-sidebar lg:flex">
              <div className="flex h-16 shrink-0 items-center gap-3 border-b px-5">
                <BrandMark className="size-8" />
                <div>
                  <div className="font-heading text-sm font-semibold tracking-tight">BASE</div>
                  <div className="text-[11px] text-muted-foreground">내 일상과 기록</div>
                </div>
              </div>
              <AppNavigation games={games} />
              <div className="shrink-0 border-t p-3">
                <div className="mb-1 flex min-w-0 items-center gap-2.5 px-2 py-1.5">
                  <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                    {Array.from(name)[0]?.toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium">{name}</div>
                    <div className="truncate text-[11px] text-muted-foreground">{user.email}</div>
                  </div>
                </div>
                <SignOutButton />
              </div>
            </aside>

            <div id="app-shell-content" className="relative min-w-0 lg:col-start-2">
              {/* The border sits inside the bar's height so bar + main is exactly one viewport and lines up with the sidebar. */}
              <header className="h-14 border-b lg:h-16">
                <div className="mx-auto flex h-full w-full max-w-[1500px] items-center gap-3 px-4 sm:px-6 lg:px-8">
                  <Link
                    href="/today"
                    aria-label="BASE 홈"
                    className="flex min-h-11 min-w-0 items-center gap-2 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
                  >
                    <BrandMark className="size-7" />
                    <span className="font-heading text-sm font-semibold tracking-tight">BASE</span>
                  </Link>
                  <div className="ml-auto flex min-w-0 items-center lg:ml-0 lg:flex-1">
                    <GlobalSearch />
                  </div>
                  <div className="hidden lg:block">
                    <QuickAdd variant="toolbar" />
                  </div>
                  <RecoveryIndicator calendarCount={recoveryCount} />
                  <QuickAdd />
                  <AgentChatLauncher />
                </div>
              </header>
              <main id="app-main" className="mx-auto min-h-[calc(100dvh-3.5rem)] w-full outline-none max-w-[1500px] px-4 pb-28 pt-5 sm:px-6 lg:min-h-[calc(100dvh-4rem)] lg:px-8 lg:pb-12 lg:pt-7">
                {children}
              </main>
            </div>

            <div className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 backdrop-blur lg:hidden">
              <MobileNavigation games={games} />
            </div>
          </div>
        </AgentChatProvider>
      </InboxSyncProvider>
    </TaskHierarchyActionProvider>
  );
}
