"use client";

import Image from "next/image";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StructuredListEditor } from "@/components/ui/structured-list-editor";
import { MarkdownNoteEditor } from "@/components/markdown-note-editor";
import { requestJson } from "@/lib/client-request";
import type { CareerCaseContent, CareerSource } from "@/modules/career/types";
import { Field, Feedback, SaveButton, Section, useCareerMutation } from "./editor-fields";

export const emptyCase: CareerCaseContent = { title: "", slug: "", summary: "", problem: "", role: "", constraints: "", alternatives: "", solution: "", outcome: "", lessons: "", technologies: [], evidenceLinks: [], demoUrl: "", repositoryUrl: "", imageIds: [] };
export type CaseRow = { id: string; content: CareerCaseContent; source: CareerSource | null };
export function CaseEditor({ entry, onSaved, onClose }: { entry?: CaseRow; onSaved: () => void; onClose: () => void }) {
  const [content, setContent] = useState(entry?.content ?? emptyCase);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const action = useCareerMutation(onSaved);
  const uploadId = useId();
  function update<K extends keyof CareerCaseContent>(key: K, value: CareerCaseContent[K]) { setContent((old) => ({ ...old, [key]: value })); }
  async function upload(file: File) {
    setUploading(true); setUploadError("");
    try { const form = new FormData(); form.append("file", file); const result = await requestJson<{ asset: { id: string } }>("/api/v1/career/assets", { method: "POST", body: form }, "이미지를 업로드하지 못했습니다."); setContent((old) => ({ ...old, imageIds: [...old.imageIds, result.asset.id] })); }
    catch { setUploadError("이미지를 업로드하지 못했습니다. 다시 선택하세요."); }
    finally { setUploading(false); }
  }
  return <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void action.mutate(entry ? `/cases/${entry.id}` : "/cases", { content }, entry ? "PATCH" : "POST").then(onClose).catch(() => {}); }}>
    <Section title={entry ? "기술 사례 수정" : "새 기술 사례"} description="문제 해결 과정과 판단, 결과를 읽는 사람이 검증할 수 있도록 작성하세요." actions={<Button type="button" variant="ghost" disabled={action.pending || uploading} onClick={onClose}>닫기</Button>}>
      {entry?.source && <p className="rounded-lg bg-muted p-3 text-sm">가져온 원본: {entry.source.title} · {entry.source.type}<span className="mt-1 block text-xs text-muted-foreground">초안의 출처를 보관합니다. 원본 수정은 이 사례를 자동으로 덮어쓰지 않습니다.</span></p>}
      <fieldset disabled={action.pending || uploading} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><Field label="사례 제목" required value={content.title} onChange={(v) => update("title", v)} /><Field label="사례 주소 이름" required placeholder="my-project (영문·숫자·하이픈)" value={content.slug} onChange={(v) => update("slug", v)} /></div><Field label="요약" multiline value={content.summary} onChange={(v) => update("summary", v)} />
      {([['problem', '문제와 배경'], ['role', '내 역할과 기여'], ['constraints', '제약 조건'], ['alternatives', '검토한 대안과 선택 이유'], ['solution', '해결 과정과 구현'], ['outcome', '결과와 검증 근거'], ['lessons', '배운 점과 다음 개선']] as const).map(([key, label]) => <div key={key} className="min-w-0 space-y-1.5"><Label htmlFor={`${uploadId}-${key}`}>{label}</Label><MarkdownNoteEditor id={`${uploadId}-${key}`} name={key} defaultValue={content[key]} value={content[key]} onValueChange={(value) => update(key, value)} maxLength={key === "solution" ? 20_000 : 10_000} /></div>)}
      <StructuredListEditor rowLabel="사용 기술" columns={[{ key: "name", label: "기술" }]} value={content.technologies.map((name) => ({ name }))} onChange={(rows) => update("technologies", rows.map((r) => r.name))} />
      <StructuredListEditor rowLabel="근거 링크" columns={[{ key: "label", label: "설명" }, { key: "url", label: "URL" }]} value={content.evidenceLinks} onChange={(rows) => update("evidenceLinks", rows.map((r) => ({ label: r.label, url: r.url })))} />
      <div className="grid gap-4 sm:grid-cols-2"><Field label="데모 URL" type="url" value={content.demoUrl} onChange={(v) => update("demoUrl", v)} /><Field label="저장소 URL" type="url" value={content.repositoryUrl} onChange={(v) => update("repositoryUrl", v)} /></div>
      <div className="space-y-2"><Label htmlFor={uploadId}>스크린샷 업로드</Label><Input id={uploadId} type="file" accept="image/png,image/jpeg,image/webp" disabled={uploading || action.pending || content.imageIds.length >= 12} onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); event.target.value = ""; }} /><p className="text-xs text-muted-foreground">최대 12장. 공개하기 전까지는 본인만 접근할 수 있습니다.</p></div>
      <div className="grid gap-3 sm:grid-cols-2">{content.imageIds.map((id, index) => <div key={id} className="space-y-2 rounded-lg border p-2"><Image alt={`사례 스크린샷 ${index + 1}`} src={`/api/v1/career/assets/${id}`} width={640} height={360} unoptimized className="h-40 w-full rounded object-contain" /><Button type="button" variant="outline" size="sm" onClick={() => update("imageIds", content.imageIds.filter((x) => x !== id))}>스크린샷 {index + 1} 제거</Button></div>)}</div></fieldset>
      {uploadError && <p role="alert" className="text-destructive">{uploadError}</p>}<Feedback {...action} /><SaveButton pending={action.pending || uploading}>기술 사례 저장</SaveButton>
    </Section>
  </form>;
}
