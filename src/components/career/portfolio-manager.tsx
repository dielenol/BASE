"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import type { CareerWorkspace } from "@/modules/career/repository";
import type { CareerPublicationContent } from "@/modules/career/types";
import { CaseEditor, type CaseRow } from "./case-editor";
import { portfolioPreviewHref } from "./preview-selection";
import { Choice, Feedback, Section, useCareerMutation } from "./editor-fields";
export type PublicationRow = { id: string; kind: "resume" | "portfolio"; active: boolean; snapshot: CareerPublicationContent; publishedAt: string };

export function PortfolioManager({ data, publications, onSaved, initialCaseId }: { data: CareerWorkspace; publications: PublicationRow[]; onSaved: () => void; initialCaseId?: string }) {
  const [editing, setEditing] = useState<CaseRow | "new" | null>(data.cases.find((c) => c.id === initialCaseId) ?? null);
  const [source, setSource] = useState("none");
  const [featured, setFeatured] = useState(data.profile.featuredCaseIds);
  const action = useCareerMutation(onSaved);
  const published = publications.find((p) => p.kind === "portfolio" && p.active);
  function move(index: number, offset: number) { const next = [...featured]; [next[index], next[index + offset]] = [next[index + offset], next[index]]; setFeatured(next); }
  return <div className="space-y-5"><Section title="기술 포트폴리오" description="기술 사례를 작성하고 대표 사례의 순서를 정해 하나의 공개 포트폴리오로 발행하세요." actions={<Button onClick={() => setEditing("new")}><Plus />새 기술 사례</Button>}>
    <div className="flex flex-col gap-3 rounded-lg bg-muted/40 p-4 sm:flex-row sm:items-end"><div className="min-w-0 w-full sm:flex-1"><Choice label="기존 자료에서 사례 초안 가져오기" value={source} onChange={setSource} disabled={action.pending} options={[{ value: "none", label: "프로젝트 · 문서 · 학습 사례 선택" }, ...data.sources.map((s) => ({ value: `${s.type}:${s.id}`, label: `${s.type === "project" ? "프로젝트" : s.type === "document" ? "문서" : "학습"} · ${s.title}` }))]} /></div><Button variant="outline" disabled={source === "none" || action.pending} onClick={() => { const [sourceType, sourceId] = source.split(":"); void action.mutate("/cases/import", { sourceType, sourceId }).then((result) => { setSource("none"); const value = result as { case: CaseRow }; setEditing(value.case); }).catch(() => {}); }}>사례 초안 가져오기</Button></div>
    {data.cases.length ? <div className="grid gap-3 md:grid-cols-2">{data.cases.map((c) => <div key={c.id} className="min-w-0 space-y-3 rounded-lg border p-4"><div className="flex flex-wrap items-start justify-between gap-2"><h3 className="[overflow-wrap:anywhere] font-medium">{c.content.title}</h3>{c.source && <Badge variant="outline">출처 보관</Badge>}</div><p className="line-clamp-3 whitespace-pre-wrap text-sm text-muted-foreground">{c.content.summary || "해결 과정과 성과를 작성하세요."}</p><div className="flex flex-wrap gap-1">{c.content.technologies.slice(0, 6).map((t, i) => <Badge key={`${t}-${i}`} variant="secondary" className="h-auto min-h-5 max-w-full whitespace-normal text-left">{t}</Badge>)}</div><Button variant="outline" size="sm" onClick={() => setEditing(c)}>사례 편집</Button></div>)}</div> : <p className="rounded-lg border border-dashed p-6 text-center text-muted-foreground">첫 사례에 문제와 해결 과정, 결과를 정리하세요.</p>}<Feedback {...action} />
  </Section>
  {editing && <CaseEditor key={editing === "new" ? "new" : editing.id} entry={editing === "new" ? undefined : editing} onSaved={onSaved} onClose={() => setEditing(null)} />}
  <Section title="대표 사례와 공개" description="저장된 사례를 선택한 순서로 공개합니다. 발행한 내용은 고정되므로 편집을 저장한 뒤 다시 발행하세요.">
    <fieldset disabled={action.pending} className="space-y-3"><legend className="mb-2 font-medium">대표 사례 선택</legend>{data.cases.map((c) => <Label key={c.id} className="flex items-start gap-3 leading-6"><Checkbox className="mt-1" aria-label={`${c.content.title} 대표 사례`} checked={featured.includes(c.id)} onCheckedChange={(checked) => setFeatured((old) => checked ? [...old, c.id] : old.filter((id) => id !== c.id))} />{c.content.title}</Label>)}</fieldset>
    <ol className="space-y-2">{featured.map((id, index) => { const entry = data.cases.find((c) => c.id === id); return entry && <li key={id} className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2"><span className="min-w-0 [overflow-wrap:anywhere]">{index + 1}. {entry.content.title}</span><div className="flex shrink-0 gap-1"><Button variant="ghost" size="icon-sm" aria-label={`${entry.content.title} 위로`} disabled={action.pending || index === 0} onClick={() => move(index, -1)}><ArrowUp /></Button><Button variant="ghost" size="icon-sm" aria-label={`${entry.content.title} 아래로`} disabled={action.pending || index === featured.length - 1} onClick={() => move(index, 1)}><ArrowDown /></Button></div></li>; })}</ol>
    <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={action.pending} onClick={() => void action.mutate("/profile", { content: data.profile.content, featuredCaseIds: featured }, "PATCH").catch(() => {})}>대표 사례 순서 저장</Button>{featured.length > 0 && <Button variant="outline" asChild><Link href={portfolioPreviewHref(featured)} target="_blank" rel="noopener noreferrer">선택 사례 미리보기</Link></Button>}<Button disabled={action.pending || !featured.length} onClick={() => void action.mutate("/publications", { kind: "portfolio", caseIds: featured }).catch(() => {})}>{published ? "포트폴리오 다시 발행" : "포트폴리오 공개"}</Button>{published && <><Button variant="outline" asChild><Link target="_blank" rel="noopener noreferrer" href="/portfolio"><ExternalLink />공개 페이지</Link></Button><Button variant="ghost" disabled={action.pending} onClick={() => void action.mutate("/publications/portfolio", {}, "DELETE").catch(() => {})}>공개 중단</Button></>}</div><p className="text-xs text-muted-foreground">{published ? `공개 중 · ${new Date(published.publishedAt).toLocaleString("ko-KR")}` : "비공개 · 선택한 사례와 공개 소개만 발행됩니다."}</p>
  </Section></div>;
}
export function ResumePublicationManager({ data, publications, onSaved }: { data: CareerWorkspace; publications: PublicationRow[]; onSaved: () => void }) {
  const [version, setVersion] = useState("none");
  const action = useCareerMutation(onSaved);
  const published = publications.find((p) => p.kind === "resume" && p.active);
  return <Section title="이력서 공개" description="공개할 저장 버전을 선택하고 미리보기에서 내용을 확인하세요. 다른 초안이나 비공개 희망 조건은 포함하지 않습니다."><Choice label="공개할 저장 버전" value={version} onChange={setVersion} disabled={action.pending} options={[{ value: "none", label: "버전 선택" }, ...data.versions.map((v) => ({ value: v.id, label: v.name }))]} /><div className="flex flex-wrap gap-2">{version !== "none" && <Button variant="outline" asChild><Link href={`/career/resumes/${version}/preview`} target="_blank" rel="noopener noreferrer">선택 버전 미리보기</Link></Button>}<Button disabled={version === "none" || action.pending} onClick={() => void action.mutate("/publications", { kind: "resume", resumeVersionId: version }).catch(() => {})}>{published ? "선택 버전으로 다시 발행" : "선택 버전 공개"}</Button>{published && <><Button variant="outline" asChild><Link href="/resume" target="_blank" rel="noopener noreferrer"><ExternalLink />공개 이력서</Link></Button><Button variant="ghost" disabled={action.pending} onClick={() => void action.mutate("/publications/resume", {}, "DELETE").catch(() => {})}>공개 중단</Button></>}</div>{published?.snapshot.kind === "resume" && <p className="text-sm text-muted-foreground">현재 공개: {published.snapshot.versionName}</p>}<Feedback {...action} /></Section>;
}
