"use client";

import {
  DatabaseZap,
  FileCheck2,
  FileDown,
  History,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Upload,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";

const thinkingDatasetLabels: Record<string, string> = {
  thinkingThoughts: "생각 정보", thinkingProjectLinks: "생각의 프로젝트 연결",
  thinkingRelations: "생각 사이의 관계", thinkingSources: "AI 출처",
  thinkingEvents: "생각과 결정 이력", thinkingProposals: "AI 제안", thinkingApplications: "제안 반영 기록",
};

type BackupItem = {
  id: string;
  byteLength: number;
  recordCounts: Record<string, number>;
  verifiedAt: Date | string | null;
  createdAt: Date | string;
};

type RestorePreview = {
  sha256: string;
  currentRevision: string;
  thinkingPreservation?: { thoughts: number; documents: number; records: number; conflicts: number; renamedRecords: number };
  calendarRecovery?: { pausedIntentCount: number; orphanEventCount: number };
  exportedAt: string;
  timeZone: string;
  dayWindow?: { dayStartTime: string; dayEndTime: string };
  totals: { create: number; update: number; delete: number; unchanged: number };
  changes: Record<string, { create: number; update: number; delete: number; unchanged: number }>;
};

export function BackupSettings({ backups, timeZone }: { backups: BackupItem[]; timeZone: string }) {
  const verifyInputRef = useRef<HTMLInputElement>(null);
  const previewInputRef = useRef<HTMLInputElement>(null);
  const commitInputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<RestorePreview>();
  const [previewName, setPreviewName] = useState("");
  const [commitFile, setCommitFile] = useState<File>();
  const [confirmation, setConfirmation] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function verify(file: File | undefined) {
    if (!file) return;
    startTransition(async () => {
      try {
        const payload = await sendBackupFile<{ recordCounts?: Record<string, number> }>(
          "/api/v1/backups/verify",
          file,
          {},
          "백업을 검증하지 못했습니다.",
        );
        toast.success(`${Object.keys(payload.recordCounts ?? {}).length}개 데이터 묶음의 암호와 소유권을 검증했습니다.`);
        if (verifyInputRef.current) verifyInputRef.current.value = "";
      } catch (error) {
        toast.error(getClientRequestMessage(error, "백업을 검증하지 못했습니다."));
      }
    });
  }

  function runManualBackup() {
    startTransition(async () => {
      const errorMessage = "수동 백업을 실행하지 못했습니다. Blob과 암호화 키 설정을 확인하세요.";
      try {
        await requestJson("/api/v1/backups/run", { method: "POST" }, errorMessage);
        toast.success("암호화 백업을 만들고 검증했습니다.");
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, errorMessage));
      }
    });
  }

  function createPreview(file: File | undefined) {
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) {
      toast.error("백업 파일은 50MB 이하여야 합니다.");
      return;
    }
    startTransition(async () => {
      setPreview(undefined);
      try {
        const payload = await sendBackupFile<RestorePreview>(
          "/api/v1/backups/restore/preview",
          file,
          {},
          "복원 미리보기를 만들지 못했습니다.",
        );
        setPreview(payload);
        setPreviewName(file.name);
        setCommitFile(undefined);
        setConfirmation("");
        if (previewInputRef.current) previewInputRef.current.value = "";
        if (commitInputRef.current) commitInputRef.current.value = "";
        toast.success("DB를 변경하지 않고 복원 차이를 계산했습니다.");
      } catch (error) {
        toast.error(getClientRequestMessage(error, "복원 미리보기를 만들지 못했습니다."));
      }
    });
  }

  function commitRestore() {
    if (!preview || !commitFile || confirmation !== "복원") return;
    startTransition(async () => {
      const errorMessage = "백업을 복원하지 못했습니다. 모든 변경은 rollback됐습니다.";
      try {
        const payload = await sendBackupFile<{ calendarResyncRequired?: number; pausedCalendarIntents?: number; orphanCalendarEvents?: number }>(
          "/api/v1/backups/restore/commit",
          commitFile,
          {
            "x-backup-preview-sha256": preview.sha256,
            "x-backup-preview-revision": preview.currentRevision,
            "x-restore-confirmation": "RESTORE",
          },
          errorMessage,
        );
        toast.success(`복원을 완료했습니다. 캘린더 ${payload.calendarResyncRequired ?? 0}개 재동기화, 변경 의도 ${payload.pausedCalendarIntents ?? 0}개 일시정지, 복구 필요 일정 ${payload.orphanCalendarEvents ?? 0}개입니다.`);
        setPreview(undefined);
        setPreviewName("");
        setCommitFile(undefined);
        setConfirmation("");
        if (commitInputRef.current) commitInputRef.current.value = "";
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, errorMessage));
      }
    });
  }

  const changedDatasets = preview
    ? Object.entries(preview.changes).filter(([, change]) => change.create + change.update + change.delete > 0)
    : [];

  return <div className="space-y-5"><div className="flex flex-wrap gap-2"><Button variant="outline" asChild><a href="/api/v1/backups/export"><FileDown />JSON 내보내기 (열람용)</a></Button><Button variant="outline" onClick={runManualBackup} disabled={pending}>{pending ? <Loader2 className="animate-spin" /> : <RefreshCw />}지금 암호화 백업</Button><input ref={verifyInputRef} className="hidden" type="file" accept=".enc,application/octet-stream" onChange={(event) => verify(event.target.files?.[0])} /><Button variant="outline" onClick={() => verifyInputRef.current?.click()} disabled={pending}><FileCheck2 />암호화 백업 검증</Button></div><div className="space-y-2"><div className="flex items-center gap-2"><History className="size-4" /><p className="text-sm font-medium">최근 백업</p></div>{backups.length === 0 ? <p className="py-4 text-center text-sm text-muted-foreground">저장된 백업 이력이 없습니다.</p> : <div className="divide-y border-y">{backups.map((backup) => <div key={backup.id} className="flex flex-wrap items-center gap-3 py-3"><div className="min-w-0 flex-1"><p className="text-sm font-medium">{new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short", timeZone }).format(new Date(backup.createdAt))}</p><p className="mt-1 text-xs text-muted-foreground">{formatBytes(backup.byteLength)} · {sumCounts(backup.recordCounts)}건</p></div><Badge variant={backup.verifiedAt ? "secondary" : "destructive"}>{backup.verifiedAt ? "검증됨" : "미검증"}</Badge><Button size="sm" variant="outline" asChild><a href={`/api/v1/backups/${backup.id}/download`} aria-label={`${new Date(backup.createdAt).toISOString()} 암호화 백업 다운로드`}><FileDown />다운로드</a></Button></div>)}</div>}</div><div className="space-y-3 border-t pt-5"><div><p className="text-sm font-medium">안전한 복원</p><p className="mt-1 text-xs leading-5 text-muted-foreground">최근 백업에서 다운로드한 .enc 파일을 선택하세요. 열람용 JSON은 복원 파일이 아닙니다. 1차 파일은 차이 계산에만 사용합니다. 확정 시 같은 파일을 다시 선택해야 하며 인증·Push·백업 이력은 덮어쓰지 않습니다. 캘린더 변경은 일시정지 상태로 복원되며 복구 화면에서 확인 후 재개합니다. 생각 공간의 현재 원문·출처·제안·이력은 과거 백업을 복원해도 보존하며, 같은 원문은 현재 내용을 우선합니다. 커리어 공개본은 게시 취소 상태로 복원되며 커리어 화면에서 다시 게시할 수 있습니다.</p></div><input ref={previewInputRef} className="hidden" type="file" accept=".enc,application/octet-stream" onChange={(event) => createPreview(event.target.files?.[0])} /><Button variant="outline" onClick={() => previewInputRef.current?.click()} disabled={pending}>{pending ? <Loader2 className="animate-spin" /> : <DatabaseZap />}복원 파일 미리보기</Button>{preview && <div className="space-y-4 rounded-xl bg-amber-50/70 p-4 dark:bg-amber-950/20"><Alert className="border-transparent bg-transparent px-0 in-data-[slot=card]:bg-transparent"><ShieldAlert /><AlertTitle>삭제 {preview.totals.delete}건을 포함한 복원 계획</AlertTitle><AlertDescription>{previewName} · {new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short", timeZone }).format(new Date(preview.exportedAt))} · {preview.timeZone}{preview.dayWindow && <> · 활동 {preview.dayWindow.dayStartTime}–{preview.dayWindow.dayEndTime}</>}<br />{preview.calendarRecovery && <>캘린더 변경 일시정지 {preview.calendarRecovery.pausedIntentCount}개 · 복구 필요 일정 {preview.calendarRecovery.orphanEventCount}개<br /></>}{preview.thinkingPreservation && <>생각 {preview.thinkingPreservation.thoughts}개 · 관련 원문 {preview.thinkingPreservation.documents}개와 출처·이력 {preview.thinkingPreservation.records}건 보존 · 현재 내용 우선 {preview.thinkingPreservation.conflicts}건<br />{preview.thinkingPreservation.renamedRecords > 0 && <>이름이 겹치는 백업 항목 {preview.thinkingPreservation.renamedRecords}개에는 구분 표시를 붙여 함께 보존합니다.<br /></>}</>}생성 {preview.totals.create} · 수정 {preview.totals.update} · 삭제 {preview.totals.delete} · 동일 {preview.totals.unchanged}</AlertDescription></Alert>{changedDatasets.length > 0 ? <div className="max-h-64 overflow-auto rounded-lg bg-background"><Table><TableHeader><TableRow><TableHead>데이터</TableHead><TableHead>생성</TableHead><TableHead>수정</TableHead><TableHead>삭제</TableHead></TableRow></TableHeader><TableBody>{changedDatasets.map(([name, change]) => <TableRow key={name}><TableCell className="font-medium">{thinkingDatasetLabels[name] ?? name}</TableCell><TableCell>{change.create}</TableCell><TableCell>{change.update}</TableCell><TableCell>{change.delete}</TableCell></TableRow>)}</TableBody></Table></div> : <p className="text-sm text-muted-foreground">현재 DB와 다른 레코드가 없습니다.</p>}<div className="grid gap-3 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor="restore-file-confirm">같은 파일 다시 선택</Label><Input ref={commitInputRef} id="restore-file-confirm" type="file" accept=".enc,application/octet-stream" onChange={(event) => setCommitFile(event.target.files?.[0])} /></div><div className="space-y-2"><Label htmlFor="restore-confirmation">확인 문구: 복원</Label><Input id="restore-confirmation" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} placeholder="복원" /></div></div><Button variant="destructive" onClick={commitRestore} disabled={pending || !commitFile || confirmation !== "복원"}>{pending ? <Loader2 className="animate-spin" /> : <Upload />}단일 트랜잭션으로 복원 확정</Button></div>}</div></div>;
}

async function sendBackupFile<T>(
  path: string,
  file: File,
  headers: Record<string, string>,
  fallbackMessage: string,
) {
  return requestJson<T>(path, {
    method: "POST",
    headers: { "content-type": "application/octet-stream", ...headers },
    body: await file.text(),
  }, fallbackMessage);
}

function sumCounts(counts: Record<string, number>) {
  return Object.values(counts).reduce((sum, count) => sum + count, 0).toLocaleString();
}

function formatBytes(value: number) {
  if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))}KB`;
  return `${(value / 1024 / 1024).toFixed(1)}MB`;
}
