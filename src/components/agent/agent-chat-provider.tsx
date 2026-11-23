"use client";

import { createContext, useContext, useId, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ExpandIcon, MessageCircleIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LazyLoadBoundary } from "@/components/ui/lazy-load-boundary";
import { Popover, PopoverContent, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { usesHeaderActions } from "@/lib/shell-actions";
import { useAgentConversation, type AgentConversationController } from "./use-agent-conversation";

const ConversationAgent = dynamic(
  () => import("./conversation-agent").then((module) => module.ConversationAgent),
  { loading: () => <p role="status" className="p-1 text-sm text-muted-foreground">대화 화면을 불러오는 중…</p> },
);

type AgentChatState = {
  controller: AgentConversationController;
  page: boolean;
  panelOpen: boolean;
  setPanelOpen: (open: boolean) => void;
};
const AgentChatContext = createContext<AgentChatState | null>(null);
function useAgentChat() {
  const state = useContext(AgentChatContext);
  if (!state) throw new Error("BASE chat must be rendered inside AgentChatProvider");
  return state;
}

export function AgentChatProvider({ children, userId }: { children?: ReactNode; userId?: string }) {
  const pathname = usePathname();
  const [panel, setPanel] = useState({ pathname, open: false });
  if (panel.pathname !== pathname) setPanel({ pathname, open: false });
  const page = pathname === "/chat";
  // Bind an open panel to its route, so ordinary navigation closes the surface
  // without unmounting the conversation controller or losing an in-flight send.
  const panelOpen = !page && panel.pathname === pathname && panel.open;
  const controller = useAgentConversation(page || panelOpen, userId);
  function setPanelOpen(open: boolean) { setPanel({ pathname, open }); }

  return <AgentChatContext.Provider value={{ controller, page, panelOpen, setPanelOpen }}>{children}</AgentChatContext.Provider>;
}

export function AgentChatLauncher() {
  const pathname = usePathname();
  const workspaceToolbar = usesHeaderActions(pathname);
  const { controller, page, panelOpen, setPanelOpen } = useAgentChat();
  const titleId = useId();
  if (page) return null;
  return (
    <Popover open={panelOpen} onOpenChange={setPanelOpen} modal={false}>
      <PopoverTrigger asChild>
        <Button aria-label="BASE와 대화 열기" size="content" className={cn(
          "shrink-0 rounded-full p-0",
          workspaceToolbar
            ? "size-10"
            : "fixed right-20 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 size-12 shadow-lg lg:right-6 lg:bottom-6",
        )}>
          <MessageCircleIcon className="size-5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        sideOffset={12}
        collisionPadding={8}
        aria-labelledby={titleId}
        // Keep the conversation open while the user reads or interacts with the
        // page, including a nested confirmation dialog rendered in a portal.
        onInteractOutside={(event) => event.preventDefault()}
        className="h-[min(38rem,var(--radix-popover-content-available-height))] max-h-[calc(100dvh-1rem)] w-[min(26.25rem,calc(100vw-1rem))] gap-0 overflow-hidden rounded-2xl p-0 shadow-xl"
      >
        <PopoverHeader className="shrink-0 border-b p-3 pr-14">
          <PopoverTitle id={titleId}>BASE와 대화</PopoverTitle>
          <Button asChild size="content" variant="link" className="justify-start self-start px-0 py-1 text-xs">
            <Link href="/chat" onClick={() => setPanelOpen(false)}><ExpandIcon />전체 화면으로 열기</Link>
          </Button>
        </PopoverHeader>
        <Button aria-label="대화 닫기" size="icon-sm" variant="ghost" className="absolute top-3 right-3" onClick={() => setPanelOpen(false)}><XIcon /></Button>
        <div className="flex min-h-0 flex-1 flex-col p-3">
          <LazyLoadBoundary label="BASE와 대화">
            <ConversationAgent controller={controller} layout="panel" onNavigate={() => setPanelOpen(false)} />
          </LazyLoadBoundary>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function AgentChatPage() {
  const { controller, page } = useAgentChat();
  if (!page) return null;
  return (
    <section aria-label="BASE와 대화" className="flex h-[calc(100dvh-18rem)] min-h-[26rem] min-w-0 flex-col rounded-2xl border bg-card p-4 shadow-sm lg:h-[calc(100dvh-16rem)] lg:p-5">
      <LazyLoadBoundary label="BASE와 대화">
        <ConversationAgent controller={controller} />
      </LazyLoadBoundary>
    </section>
  );
}
