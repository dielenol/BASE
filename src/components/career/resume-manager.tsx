"use client";

import { useState } from "react";
import Link from "next/link";
import { Copy, FileText, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { StructuredListEditor } from "@/components/ui/structured-list-editor";
import type { CareerProfileContent, ResumeContent } from "@/modules/career/types";
import type { CaseRow } from "./case-editor";
import { emptyProfile } from "./profile-editor";
import { Field, Feedback, SaveButton, Section, useCareerMutation } from "./editor-fields";

export type ResumeRow = { id: string; name: string; content: ResumeContent };
export type VersionRow = ResumeRow & { resumeId: string | null; createdAt: string };
export function resumeFromProfile(profile: CareerProfileContent | null, cases: CaseRow[]): ResumeContent {
  const p = profile ?? emptyProfile;
  return { name: p.name, headline: p.headline, summary: p.summary, publicEmail: p.publicEmail, links: p.links.map((v) => ({ ...v })), skills: [...p.skills], experiences: p.experiences.map((v) => ({ ...v })), education: p.education.map((v) => ({ ...v })), projects: cases.map(({ content: c }) => ({ title: c.title, summary: c.summary || c.outcome, url: c.demoUrl || c.repositoryUrl })) };
}
export function ResumeManager({ resumes, versions, profile, cases, onSaved, initialResumeId }: { resumes: ResumeRow[]; versions: VersionRow[]; profile: CareerProfileContent | null; cases: CaseRow[]; onSaved: () => void; initialResumeId?: string }) {
  const [newDraftId, setNewDraftId] = useState(0);
  const [editing, setEditing] = useState<ResumeRow | "new" | null>(resumes.find((r) => r.id === initialResumeId) ?? null);
  const action = useCareerMutation(onSaved);
  return <div className="space-y-5"><Section title="이력서" description="기본 경력 자료를 바탕으로 지원처별 이력서를 작성하세요. 저장 버전은 이후 수정의 영향을 받지 않습니다." actions={<Button onClick={() => { setNewDraftId((value) => value + 1); setEditing("new"); }}><Plus />새 이력서</Button>}>
    {resumes.length ? <div className="grid gap-3 md:grid-cols-2">{resumes.map((resume) => <div key={resume.id} className="min-w-0 space-y-3 rounded-lg border p-4"><div className="flex items-start gap-2"><FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground" /><h3 className="min-w-0 [overflow-wrap:anywhere] font-medium">{resume.name}</h3></div><p className="text-sm text-muted-foreground">{versions.filter((v) => v.resumeId === resume.id).length}개 저장 버전</p><div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" onClick={() => setEditing(resume)}>편집</Button><Button variant="ghost" size="sm" disabled={action.pending} onClick={() => void action.mutate(`/resumes/${resume.id}/copy`, { name: `${resume.name} 복사본` }).catch(() => {})}><Copy />복제</Button></div></div>)}</div> : <p className="rounded-lg border border-dashed p-6 text-center text-muted-foreground">경력 자료에서 첫 이력서를 만들어 보세요.</p>}<Feedback {...action} />
  </Section>
  {editing && <ResumeEditor key={editing === "new" ? `new-${newDraftId}` : editing.id} entry={editing === "new" ? undefined : editing} profile={profile} cases={cases} onSaved={onSaved} onClose={() => setEditing(null)} />}
  <Section title="저장 버전" description="제출·공개에 사용할 내용이 고정된 버전입니다. 선택해 미리보기와 인쇄 / PDF 저장을 확인하세요.">
    {versions.length ? <div className="space-y-2">{versions.map((v) => <div key={v.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"><div className="min-w-0"><p className="[overflow-wrap:anywhere] font-medium">{v.name}</p><p className="mt-1 text-xs text-muted-foreground">{new Date(v.createdAt).toLocaleDateString("ko-KR")} <Badge variant="outline">내용 고정</Badge></p></div><Button variant="outline" size="sm" asChild><Link href={`/career/resumes/${v.id}/preview`} target="_blank" rel="noopener noreferrer">버전 미리보기</Link></Button></div>)}</div> : <p className="text-sm text-muted-foreground">이력서를 편집한 뒤 이름을 붙여 버전을 저장하세요.</p>}

  </Section></div>;
}
function ResumeEditor({ entry, profile, cases, onSaved, onClose }: { entry?: ResumeRow; profile: CareerProfileContent | null; cases: CaseRow[]; onSaved: () => void; onClose: () => void }) {
  const [name, setName] = useState(entry?.name ?? "기본 이력서");
  const [content, setContent] = useState(entry?.content ?? resumeFromProfile(profile, []));
  const [versionName, setVersionName] = useState("");
  const [selectedCases, setSelectedCases] = useState<string[]>([]);
  const [createdId, setCreatedId] = useState<string | null>(entry?.id ?? null);
  const action = useCareerMutation(onSaved);
  function update<K extends keyof ResumeContent>(key: K, value: ResumeContent[K]) { setContent((old) => ({ ...old, [key]: value })); }
  async function save(version = false) {
    const result = await action.mutate(createdId ? `/resumes/${createdId}` : "/resumes", { name, content }, createdId ? "PATCH" : "POST") as { resume: ResumeRow };
    const id = createdId ?? result.resume.id; setCreatedId(id);
    if (version) { await action.mutate(`/resumes/${id}/versions`, { name: versionName }); setVersionName(""); }
  }
  return <form onSubmit={(e) => { e.preventDefault(); void save().catch(() => {}); }}><Section title="이력서 편집" description="행의 표시 순서와 내용을 지원처에 맞게 수정하세요." actions={<Button type="button" variant="ghost" onClick={onClose} disabled={action.pending}>닫기</Button>}>
    <fieldset disabled={action.pending} className="space-y-4"><Field label="이력서 이름" required value={name} onChange={setName} /><div className="grid gap-4 sm:grid-cols-2"><Field label="이름" value={content.name} onChange={(v) => update("name", v)} /><Field label="직무 / 한 줄 소개" value={content.headline} onChange={(v) => update("headline", v)} /><Field label="공개 연락 이메일" type="email" value={content.publicEmail} onChange={(v) => update("publicEmail", v)} /></div><Field label="자기소개" multiline value={content.summary} onChange={(v) => update("summary", v)} />
    <StructuredListEditor rowLabel="경력" columns={[{ key: "company", label: "회사" }, { key: "role", label: "역할" }, { key: "startDate", label: "시작일" }, { key: "endDate", label: "종료일" }, { key: "summary", label: "성과", multiline: true }]} value={content.experiences} onChange={(rows) => update("experiences", rows.map((r) => ({ company: r.company, role: r.role, startDate: r.startDate, endDate: r.endDate, summary: r.summary })))} />
    <StructuredListEditor rowLabel="학력" columns={[{ key: "school", label: "교육기관" }, { key: "degree", label: "전공 / 과정" }, { key: "period", label: "기간" }]} value={content.education} onChange={(rows) => update("education", rows.map((r) => ({ school: r.school, degree: r.degree, period: r.period })))} />
    <StructuredListEditor rowLabel="기술" columns={[{ key: "name", label: "기술 이름" }]} value={content.skills.map((name) => ({ name }))} onChange={(rows) => update("skills", rows.map((r) => r.name))} />
    <StructuredListEditor rowLabel="공개 링크" columns={[{ key: "label", label: "설명" }, { key: "url", label: "URL" }]} value={content.links} onChange={(rows) => update("links", rows.map((r) => ({ label: r.label, url: r.url })))} />
    {cases.length > 0 && <fieldset className="space-y-3 rounded-lg border p-4"><legend className="px-1 font-medium">사례에서 프로젝트 가져오기</legend>{cases.map((c) => <Label key={c.id} className="flex items-start gap-3 leading-6"><Checkbox className="mt-1" aria-label={c.content.title} checked={selectedCases.includes(c.id)} onCheckedChange={(checked) => setSelectedCases((old) => checked ? [...old, c.id] : old.filter((id) => id !== c.id))} />{c.content.title}</Label>)}<Button type="button" variant="outline" disabled={!selectedCases.length} onClick={() => { update("projects", [...content.projects, ...resumeFromProfile(profile, selectedCases.flatMap((id) => cases.find((c) => c.id === id) ?? [])).projects]); setSelectedCases([]); }}>선택 사례 추가</Button></fieldset>}
    <StructuredListEditor rowLabel="프로젝트" columns={[{ key: "title", label: "프로젝트 제목" }, { key: "url", label: "URL" }, { key: "summary", label: "기여와 결과", multiline: true }]} value={content.projects} onChange={(rows) => update("projects", rows.map((r) => ({ title: r.title, url: r.url, summary: r.summary })))} />
    <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end"><SaveButton pending={action.pending}>이력서 초안 저장</SaveButton><div className="min-w-0 w-full sm:min-w-48 sm:flex-1"><Field label="저장할 버전 이름" placeholder="예: A사 프론트엔드 제출본" value={versionName} onChange={setVersionName} /></div><Button type="button" variant="outline" disabled={action.pending || !name.trim() || !versionName.trim()} onClick={() => void save(true).catch(() => {})}>저장하고 버전 만들기</Button></div></fieldset><Feedback {...action} />
  </Section></form>;
}
