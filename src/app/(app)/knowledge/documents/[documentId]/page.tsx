import { ArrowLeft, ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { KnowledgeDocumentBody } from "@/components/knowledge-document-body";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { pageGuides } from "@/content/page-guides";
import { requirePageUser } from "@/modules/auth/page";
import { getKnowledgeDocument, getKnowledgeGame } from "@/modules/knowledge/repository";

export const metadata: Metadata = { title: "지식 문서" };

export default async function KnowledgeDocumentPage({ params }: PageProps<"/knowledge/documents/[documentId]">) {
  const user = await requirePageUser();
  const { documentId } = await params;
  const document = await getKnowledgeDocument(user.id, documentId);
  if (!document) notFound();
  const game = document.gameId ? await getKnowledgeGame(user.id, document.gameId) : undefined;
  return <><PageHeader eyebrow={game?.name ?? "Knowledge document"} title={document.title} description={document.sourceUpdatedAt ? `원본 갱신 ${new Intl.DateTimeFormat("ko-KR", { dateStyle: "long", timeZone: user.timeZone }).format(document.sourceUpdatedAt)}` : "Life OS에 보관된 문서"} guide={pageGuides.knowledgeDocument} actions={<><Button variant="outline" asChild><Link href={game ? `/knowledge/games/${game.id}` : "/knowledge"}><ArrowLeft />목록</Link></Button>{document.sourceUrl && <Button variant="outline" asChild><a href={document.sourceUrl} target="_blank" rel="noreferrer">Notion <ExternalLink /></a></Button>}</>} /><div className="mx-auto max-w-4xl"><div className="mb-3 flex gap-2"><Badge variant="outline">{document.status}</Badge>{document.sourceType && <Badge variant="secondary">{document.sourceType}</Badge>}</div><Card><CardContent className="p-5 sm:p-8"><KnowledgeDocumentBody body={document.body} /></CardContent></Card></div></>;
}
