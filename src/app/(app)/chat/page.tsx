import type { Metadata } from "next";

import { AgentChatPage } from "@/components/agent/agent-chat-provider";
import { PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "BASE 대화" };

export default function ChatPage() {
  return (
    <>
      <PageHeader
        title="BASE 대화"
        description="할 일과 일정을 함께 살펴보고, 필요한 순간마다 대화를 이어가세요."
      />
      <AgentChatPage />
    </>
  );
}
