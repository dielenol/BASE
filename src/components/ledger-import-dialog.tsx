"use client";

import { FileSearch, Loader2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import { formatCurrency, type LedgerEntry } from "@/modules/ledger/domain";
import type { LedgerImportSource } from "@/modules/ledger/imports";

type Preview = {
  fileName: string;
  previewFileHash: string;
  statementName: string;
  latestApprovedDate?: string;
  totalCount: number;
  newCount: number;
  duplicateCount: number;
  suspectedDuplicateCount: number;
  ignoredCount: number;
  reconciliationCount: number;
  pendingReconciliationCount: number;
  reviewCount: number;
  omittedCount: number;
  entries: Array<LedgerEntry & {
    duplicate: boolean;
    suspectedDuplicate: boolean;
    ignored: boolean;
  }>;
};

export function LedgerImportDialog() {
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState<LedgerImportSource>("hyundai-card");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function buildFormData(confirmed = false) {
    if (!file) return null;
    const data = new FormData();
    data.set("source", source);
    data.set("file", file);
    if (confirmed) {
      data.set("confirmed", "true");
      if (preview?.previewFileHash) data.set("previewFileHash", preview.previewFileHash);
    }
    return data;
  }

  function requestPreview() {
    const data = buildFormData();
    if (!data) {
      toast.error("가져올 파일을 선택해주세요.");
      return;
    }
    startTransition(async () => {
      try {
        const payload = await requestJson<{ preview?: Preview }>(
          "/api/v1/ledger/imports/preview",
          { method: "POST", body: data },
          "파일 미리보기에 실패했습니다.",
        );
        if (!payload.preview) throw new Error("Missing preview");
        setPreview(payload.preview);
      } catch (error) {
        toast.error(getClientRequestMessage(error, "파일 미리보기에 실패했습니다."));
      }
    });
  }

  function commit() {
    const data = buildFormData(true);
    if (!data || !preview) return;
    startTransition(async () => {
      try {
        const payload = await requestJson<{ sync?: {
          importedCount: number;
          skippedCount: number;
          suspectedDuplicateCount?: number;
          reconciledCount?: number;
          pendingReconciliationCount?: number;
          ignoredCount?: number;
        } }>(
          "/api/v1/ledger/imports/commit",
          { method: "POST", body: data },
          "파일 가져오기에 실패했습니다.",
        );
        if (!payload.sync) throw new Error("Missing import result");
        toast.success(
          `${payload.sync.importedCount}건 가져오기 · 중복 ${payload.sync.skippedCount}건 · 정합성 처리 ${payload.sync.reconciledCount ?? 0}건 · 미매칭 ${payload.sync.pendingReconciliationCount ?? 0}건`,
        );
        setOpen(false);
        setPreview(null);
        setFile(null);
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "파일 가져오기에 실패했습니다."));
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) setPreview(null); }}>
      <DialogTrigger asChild><Button variant="outline"><Upload />파일 가져오기</Button></DialogTrigger>
      <DialogContent preventOutsideDismiss className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>카드·계좌 파일 가져오기</DialogTitle><DialogDescription>미리보기는 원장을 변경하지 않습니다. 확정할 때 같은 파일을 서버에서 다시 해석하고 중복을 건너뜁니다.</DialogDescription></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
          <div className="space-y-2"><Label>종류</Label><Select value={source} onValueChange={(value) => { setSource(value as LedgerImportSource); setPreview(null); setFile(null); }}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="hyundai-card">현대카드</SelectItem><SelectItem value="kb-bank">KB국민은행</SelectItem></SelectContent></Select></div>
          <div className="space-y-2"><Label htmlFor="ledger-import-file">파일</Label><Input id="ledger-import-file" type="file" accept={source === "hyundai-card" ? ".html,.htm,.xls" : ".xls,.xlsx"} onChange={(event) => { setFile(event.target.files?.[0] ?? null); setPreview(null); }} /></div>
        </div>
        {!preview ? (
          <div className="rounded-lg border border-dashed p-8 text-center"><FileSearch className="mx-auto mb-2 size-8 text-muted-foreground" /><p className="text-sm text-muted-foreground">10MB 이하 파일을 선택한 뒤 미리보기를 실행하세요.</p></div>
        ) : (
          <div className="space-y-3">
            <div className="rounded-lg bg-muted p-3"><p className="font-medium">{preview.statementName}</p><p className="mt-1 text-xs text-muted-foreground">{preview.fileName}{preview.latestApprovedDate ? ` · 데이터 기준 ${preview.latestApprovedDate}` : ""}</p><div className="mt-3 flex flex-wrap gap-2"><Badge>가져오기 {preview.newCount}</Badge><Badge variant="outline">확정 중복 {preview.duplicateCount}</Badge><Badge variant={preview.suspectedDuplicateCount ? "destructive" : "outline"}>중복 의심 {preview.suspectedDuplicateCount}</Badge><Badge variant="outline">취소·환불 처리 {preview.reconciliationCount}</Badge><Badge variant={preview.pendingReconciliationCount ? "destructive" : "outline"}>미매칭 환불 {preview.pendingReconciliationCount}</Badge><Badge variant="outline">무시 목록 {preview.ignoredCount}</Badge></div></div>
            <div className="max-h-72 divide-y overflow-y-auto rounded-lg border">
              {preview.entries.slice(0, 50).map((entry) => <div key={`${entry.id}-${entry.sourceKey}`} className="flex items-center gap-3 p-3"><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{entry.title}</p><p className="text-xs text-muted-foreground">{entry.date} · {entry.category}</p></div><div className="text-right"><p className="text-sm tabular-nums">{formatCurrency(entry.amount)}</p><div className="mt-1 flex justify-end gap-1">{entry.duplicate && <Badge variant="outline">중복</Badge>}{entry.suspectedDuplicate && <Badge variant="destructive">의심</Badge>}{entry.ignored && <Badge variant="outline">무시</Badge>}</div></div></div>)}
            </div>
            {(preview.entries.length > 50 || preview.omittedCount > 0) && <p className="text-xs text-muted-foreground">화면에는 일부만 표시하며 확정 시 전체 {preview.totalCount}건을 다시 검사합니다.</p>}
          </div>
        )}
        <DialogFooter>{preview ? <><Button variant="outline" onClick={requestPreview} disabled={pending}>다시 미리보기</Button><Button onClick={commit} disabled={pending || (preview.newCount === 0 && preview.reconciliationCount === 0 && preview.pendingReconciliationCount === 0)}>{pending && <Loader2 className="animate-spin" />}{preview.newCount > 0 ? `${preview.newCount}건 가져오기` : `${preview.reconciliationCount + preview.pendingReconciliationCount}건 정합성 기록`}</Button></> : <Button onClick={requestPreview} disabled={pending || !file}>{pending && <Loader2 className="animate-spin" />}미리보기</Button>}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
