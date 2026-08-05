import { ArrowLeft, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { pageGuides } from "@/content/page-guides";
import { requirePageUser } from "@/modules/auth/page";
import { getKnowledgeCollection, getKnowledgeDocument, getKnowledgeGame } from "@/modules/knowledge/repository";

export const metadata: Metadata = { title: "지식 컬렉션" };

export default async function KnowledgeCollectionPage({ params, searchParams }: PageProps<"/knowledge/collections/[collectionId]">) {
  const user = await requirePageUser();
  const { collectionId } = await params;
  const queryParams = await searchParams;
  const query = typeof queryParams.q === "string" ? queryParams.q : undefined;
  const sort = typeof queryParams.sort === "string" ? queryParams.sort : "position";
  const order = queryParams.order === "desc" ? "desc" : "asc";
  const result = await getKnowledgeCollection(user.id, collectionId, { query, sort, order });
  if (!result) notFound();
  const { collection, records } = result;
  const migratedDocumentId = collection.schema.migratedDocumentId;
  if (typeof migratedDocumentId === "string") {
    const document = await getKnowledgeDocument(user.id, migratedDocumentId);
    if (document) {
      redirect(document.gameId
        ? `/games/${document.gameId}/pages/${document.id}`
        : `/knowledge/pages/${document.id}`);
    }
  }
  const game = collection.gameId ? await getKnowledgeGame(user.id, collection.gameId) : undefined;
  const columns = Object.keys(collection.schema).filter(
    (key) => !key.startsWith("notion") && key !== "migratedDocumentId",
  );
  return <><PageHeader eyebrow={game?.name ?? "Legacy collection"} title={collection.name} description={`${records.length}개 레코드 · 읽기 전용 레거시 화면`} guide={pageGuides.knowledgeCollection} actions={<Button variant="outline" asChild><Link href={game ? `/games/${game.id}` : "/knowledge"}><ArrowLeft />목록</Link></Button>} /><form className="mb-4 grid gap-2 rounded-xl border bg-card p-3 sm:grid-cols-[minmax(0,1fr)_180px_120px_auto]"><Input name="q" defaultValue={query} placeholder="레코드 검색" aria-label="레코드 검색" /><select name="sort" defaultValue={sort} className="h-11 rounded-lg border bg-background px-2 text-sm sm:h-8" aria-label="정렬 기준"><option value="position">기존 순서</option><option value="title">제목</option>{columns.map((column) => <option key={column} value={column}>{column}</option>)}</select><select name="order" defaultValue={order} className="h-11 rounded-lg border bg-background px-2 text-sm sm:h-8" aria-label="정렬 방향"><option value="asc">오름차순</option><option value="desc">내림차순</option></select><Button type="submit"><Search />적용</Button></form><Card><CardContent className="p-0"><div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead className="min-w-48">제목</TableHead>{columns.map((column) => <TableHead key={column} className="min-w-36">{column}</TableHead>)}</TableRow></TableHeader><TableBody>{records.map((record) => <TableRow key={record.id}><TableCell className="font-medium">{record.title}</TableCell>{columns.map((column) => <TableCell key={column} className="max-w-72 whitespace-normal">{formatValue(record.values[column])}</TableCell>)}</TableRow>)}{records.length === 0 && <TableRow><TableCell colSpan={columns.length + 1} className="h-32 text-center text-muted-foreground">일치하는 레코드가 없습니다.</TableCell></TableRow>}</TableBody></Table></div></CardContent></Card></>;
}

function formatValue(value: unknown): React.ReactNode {
  if (value === null || value === undefined || value === "") return <span className="text-muted-foreground">—</span>;
  if (typeof value === "boolean") return value ? "예" : "아니요";
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (Array.isArray(value)) return value.map((item) => String(item)).join(", ");
  return JSON.stringify(value);
}
