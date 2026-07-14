"use client";

import { ArrowRight, CheckCircle2, Loader2, ScanSearch } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Preview = {
  title: string;
  counts: { blocks: number; collections: number; records: number; attachments: number };
  changes: {
    document: "create" | "update" | "unchanged";
    collections: { create: number; update: number; delete: number; unchanged: number };
    records: { create: number; update: number; delete: number; unchanged: number };
  };
};

const knownPages = [
  { label: "PALWORLD", url: "https://app.notion.com/p/1715a35cf10a801699f9f725d2c18cf5" },
  { label: "Limbus Company", url: "https://app.notion.com/p/3225a35cf10a80e482b3e3e544d65d00" },
] as const;

export function NotionImporter({ games }: { games: Array<{ id: string; name: string }> }) {
  const [sourceUrl, setSourceUrl] = useState("");
  const [gameId, setGameId] = useState(games[0]?.id ?? "");
  const [importId, setImportId] = useState<string>();
  const [preview, setPreview] = useState<Preview>();
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function requestPreview() {
    startTransition(async () => {
      const response = await fetch("/api/v1/knowledge/notion/preview", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sourceUrl, gameId }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast.error(payload.message ?? "Notion 미리보기를 만들지 못했습니다. 페이지를 integration과 공유했는지 확인하세요.");
        return;
      }
      setImportId(payload.importId);
      setPreview(payload.preview);
      toast.success("변환 미리보기를 만들었습니다.");
    });
  }

  function confirm() {
    if (!importId || !gameId) return;
    startTransition(async () => {
      const response = await fetch(`/api/v1/knowledge/notion/${importId}/confirm`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ gameId }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast.error(payload.message ?? "가져오기를 확정하지 못했습니다.");
        return;
      }
      toast.success("Life OS 지식 공간으로 가져왔습니다.");
      setPreview(undefined);
      setImportId(undefined);
      setSourceUrl("");
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2"><Label htmlFor="notion-game">가져올 게임</Label><Select value={gameId} onValueChange={(value) => { setGameId(value); setPreview(undefined); setImportId(undefined); }}><SelectTrigger id="notion-game"><SelectValue placeholder="게임 선택" /></SelectTrigger><SelectContent>{games.map((game) => <SelectItem key={game.id} value={game.id}>{game.name}</SelectItem>)}</SelectContent></Select></div>
      <div className="space-y-2"><Label htmlFor="notion-url">Notion 페이지 URL</Label><div className="flex gap-2"><Input id="notion-url" value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} placeholder="https://app.notion.com/p/..." /><Button onClick={requestPreview} disabled={pending || !sourceUrl || !gameId}><ScanSearch />미리보기</Button></div></div>
      <div className="flex flex-wrap gap-2">{knownPages.map((page) => <Button key={page.label} type="button" size="sm" variant="outline" onClick={() => setSourceUrl(page.url)}>{page.label}</Button>)}</div>
      {preview && (
        <Card className="border-violet-200 bg-violet-50/40 dark:border-violet-900 dark:bg-violet-950/20"><CardContent className="space-y-4 p-4"><div className="flex items-start gap-3"><CheckCircle2 className="mt-0.5 size-5 text-violet-600" /><div><p className="text-sm font-semibold">{preview.title}</p><p className="mt-1 text-xs text-muted-foreground">블록 {preview.counts.blocks} · 표 {preview.counts.collections} · 레코드 {preview.counts.records} · 첨부 {preview.counts.attachments}</p></div></div><div className="grid grid-cols-3 gap-2 text-center text-xs"><ChangeMetric label="문서" value={preview.changes.document === "create" ? "+1" : preview.changes.document === "update" ? "수정 1" : "동일"} /><ChangeMetric label="표" value={`+${preview.changes.collections.create} · ~${preview.changes.collections.update} · -${preview.changes.collections.delete}`} /><ChangeMetric label="레코드" value={`+${preview.changes.records.create} · ~${preview.changes.records.update} · -${preview.changes.records.delete}`} /></div><Button className="w-full" onClick={confirm} disabled={pending || !gameId}>{pending && <Loader2 className="animate-spin" />}변경 내용 확인 후 가져오기 <ArrowRight /></Button></CardContent></Card>
      )}
    </div>
  );
}

function ChangeMetric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-lg bg-background p-2"><p className="text-muted-foreground">{label}</p><p className="mt-1 font-medium">{value}</p></div>;
}
