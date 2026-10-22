"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ExpandIcon, MessageCircleIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ConversationAgent } from "./conversation-agent";
import { useAgentConversation, type AgentConversationController } from "./use-agent-conversation";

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
  const { controller, page, panelOpen, setPanelOpen } = useAgentChat();
  if (page) return null;
  return (
    <Sheet open={panelOpen} onOpenChange={setPanelOpen}>
      <SheetTrigger asChild>
        <Button aria-label="BASE와 대화 열기" size="content" className="fixed right-20 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 size-12 rounded-full p-0 shadow-lg lg:right-6 lg:bottom-6">
          <MessageCircleIcon className="size-5" />
        </Button>
      </SheetTrigger>
      <SheetContent side="right" showCloseButton={false} className="h-dvh max-h-dvh gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
        <SheetHeader className="shrink-0 border-b pr-14">
          <SheetTitle>BASE와 대화</SheetTitle>
          <SheetDescription>저장된 자료를 찾고 변경 내용을 확인하며 이야기하세요.</SheetDescription>
          <Button asChild size="content" variant="link" className="mt-1 justify-start self-start px-0">
            <Link href="/chat" onClick={() => setPanelOpen(false)}><ExpandIcon />전체 화면으로 열기</Link>
          </Button>
        </SheetHeader>
        <SheetClose asChild><Button aria-label="대화 닫기" size="icon-sm" variant="ghost" className="absolute top-3 right-3"><XIcon /></Button></SheetClose>
        <div className="flex min-h-0 flex-1 flex-col p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <ConversationAgent controller={controller} onNavigate={() => setPanelOpen(false)} />
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function AgentChatPage() {
  const { controller, page } = useAgentChat();
  if (!page) return null;
  return (
    <section aria-label="BASE와 대화" className="flex h-[calc(100dvh-18rem)] min-h-[26rem] min-w-0 flex-col rounded-2xl border bg-card p-4 shadow-sm lg:h-[calc(100dvh-16rem)] lg:p-5">
      <ConversationAgent controller={controller} />
    </section>
  );
}
