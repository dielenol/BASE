import { notFound, redirect } from "next/navigation";

import { requirePageUser } from "@/modules/auth/page";
import { getKnowledgeDocument } from "@/modules/knowledge/repository";

export default async function LegacyKnowledgeDocumentPage({ params }: PageProps<"/knowledge/documents/[documentId]">) {
  const user = await requirePageUser();
  const { documentId } = await params;
  const document = await getKnowledgeDocument(user.id, documentId);
  if (!document) notFound();
  redirect(document.gameId
    ? `/games/${document.gameId}/pages/${document.id}`
    : `/knowledge/pages/${document.id}`);
}
