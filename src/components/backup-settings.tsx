"use client";

import { FileCheck2, FileDown, Loader2 } from "lucide-react";
import { useRef, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

export function BackupSettings() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();

  function verify(file: File | undefined) {
    if (!file) return;
    startTransition(async () => {
      const response = await fetch("/api/v1/backups/verify", {
        method: "POST",
        headers: { "content-type": "application/octet-stream" },
        body: await file.text(),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast.error(payload.message ?? "백업을 검증하지 못했습니다.");
        return;
      }
      toast.success(`${Object.keys(payload.recordCounts ?? {}).length}개 데이터 묶음의 복원 가능성을 검증했습니다.`);
      if (inputRef.current) inputRef.current.value = "";
    });
  }

  return <div className="flex flex-wrap gap-2"><Button variant="outline" asChild><a href="/api/v1/backups/export"><FileDown />전체 JSON 내보내기</a></Button><input ref={inputRef} className="hidden" type="file" accept=".enc,application/octet-stream" onChange={(event) => verify(event.target.files?.[0])} /><Button variant="outline" onClick={() => inputRef.current?.click()} disabled={pending}>{pending ? <Loader2 className="animate-spin" /> : <FileCheck2 />}암호화 백업 검증</Button></div>;
}
