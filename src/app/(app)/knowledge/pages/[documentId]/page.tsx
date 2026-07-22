import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { KnowledgeWorkspace } from "@/components/knowledge-workspace";
import { requirePageUser } from "@/modules/auth/page";
import { getDocumentWorkspace } from "@/modules/knowledge/repository";

export async function generateMetadata({ params }: PageProps<"/knowledge/pages/[documentId]">): Promise<Metadata> {
  const user = await requirePageUser();
  const { documentId } = await params;
  const workspace = await getDocumentWorkspace(user.id, documentId);
  return { title: workspace?.document.title ?? "지식 페이지" };
}

export default async function KnowledgeDocumentPage({ params }: PageProps<"/knowledge/pages/[documentId]">) {
  const user = await requirePageUser();
  const { documentId } = await params;
  const workspace = await getDocumentWorkspace(user.id, documentId);
  if (!workspace) notFound();
  if (workspace.document.gameId) {
    redirect(`/games/${workspace.document.gameId}/pages/${workspace.document.id}`);
  }
  return <KnowledgeWorkspace {...workspace} />;
}
