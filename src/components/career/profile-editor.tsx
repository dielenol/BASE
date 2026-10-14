"use client";

import { useState } from "react";
import { StructuredListEditor } from "@/components/ui/structured-list-editor";
import { Field, Feedback, SaveButton, Section, useCareerMutation } from "./editor-fields";
import type { CareerProfileContent } from "@/modules/career/types";

export const emptyProfile: CareerProfileContent = { name: "", headline: "", summary: "", publicEmail: "", links: [], skills: [], experiences: [], education: [], targetRole: "", workPreference: "", salaryExpectation: "", privateNotes: "" };
export function ProfileEditor({ initialContent, featuredCaseIds, onSaved }: { initialContent: CareerProfileContent | null; featuredCaseIds: string[]; onSaved: () => void }) {
  const [content, setContent] = useState(initialContent ?? emptyProfile);
  const action = useCareerMutation(onSaved);
  function update<K extends keyof CareerProfileContent>(key: K, value: CareerProfileContent[K]) { setContent((old) => ({ ...old, [key]: value })); }
  return <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); void action.mutate("/profile", { content, featuredCaseIds }, "PATCH").catch(() => {}); }}>
    <fieldset disabled={action.pending} className="space-y-5">
      <Section title="기본 소개" description="공개할 이름과 연락처를 직접 입력하세요. 로그인 계정의 정보는 자동으로 담지 않습니다.">
        <div className="grid gap-4 sm:grid-cols-2"><Field label="이름" value={content.name} onChange={(v) => update("name", v)} /><Field label="직무 / 한 줄 소개" value={content.headline} onChange={(v) => update("headline", v)} /><Field label="공개 연락 이메일" type="email" value={content.publicEmail} onChange={(v) => update("publicEmail", v)} /></div>
        <Field label="자기소개" multiline value={content.summary} onChange={(v) => update("summary", v)} />
        <StructuredListEditor rowLabel="공개 링크" columns={[{ key: "label", label: "링크 이름" }, { key: "url", label: "URL", placeholder: "https://" }]} value={content.links} onChange={(rows) => update("links", rows.map((r) => ({ label: r.label, url: r.url })))} />
      </Section>
      <Section title="경력" description="회사와 역할, 주요 성과를 정리하세요. 위·아래 버튼으로 표시 순서를 바꿀 수 있습니다."><StructuredListEditor rowLabel="경력" columns={[{ key: "company", label: "회사" }, { key: "role", label: "역할 / 직함" }, { key: "startDate", label: "시작일", placeholder: "2024-03" }, { key: "endDate", label: "종료일", placeholder: "재직 중" }, { key: "summary", label: "업무와 성과", multiline: true }]} value={content.experiences} onChange={(rows) => update("experiences", rows.map((r) => ({ company: r.company, role: r.role, startDate: r.startDate, endDate: r.endDate, summary: r.summary })))} /></Section>
      <Section title="학력과 기술"><StructuredListEditor rowLabel="학력" columns={[{ key: "school", label: "학교 / 교육기관" }, { key: "degree", label: "전공 / 과정" }, { key: "period", label: "기간" }]} value={content.education} onChange={(rows) => update("education", rows.map((r) => ({ school: r.school, degree: r.degree, period: r.period })))} /><StructuredListEditor rowLabel="기술" columns={[{ key: "name", label: "기술 이름" }]} value={content.skills.map((name) => ({ name }))} onChange={(rows) => update("skills", rows.map((r) => r.name))} /></Section>
      <Section title="비공개 희망 조건" description="희망 조건과 메모는 이력서 및 공개 포트폴리오에 포함되지 않습니다."><div className="grid gap-4 sm:grid-cols-2"><Field label="희망 직무" value={content.targetRole} onChange={(v) => update("targetRole", v)} /><Field label="근무 형태 / 지역" value={content.workPreference} onChange={(v) => update("workPreference", v)} /><Field label="희망 보상" value={content.salaryExpectation} onChange={(v) => update("salaryExpectation", v)} /></div><Field label="비공개 메모" multiline value={content.privateNotes} onChange={(v) => update("privateNotes", v)} /></Section>
    </fieldset><Feedback {...action} /><SaveButton pending={action.pending}>경력 자료 저장</SaveButton>
  </form>;
}
