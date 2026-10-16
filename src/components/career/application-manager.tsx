"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DatePicker } from "@/components/ui/date-picker";
import { TimePicker } from "@/components/ui/time-picker";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { zonedDateTimeToUtc } from "@/lib/time-zone";
import type { CareerWorkspace } from "@/modules/career/repository";
import type { CareerApplicationOutcome, CareerApplicationStage } from "@/modules/career/types";
import { Choice, Field, Feedback, SaveButton, Section, useCareerMutation } from "./editor-fields";

export const stageLabels: Record<CareerApplicationStage, string> = { saved: "관심 공고", preparing: "지원 준비", applied: "지원 완료", interviewing: "면접 진행", offer: "제안 검토", closed: "종료" };
const outcomeLabels: Record<CareerApplicationOutcome, string> = { accepted: "합류", rejected: "불합격", withdrawn: "지원 철회", closed: "기타 종료" };
const kindLabels = { note: "메모", interview: "면접", assignment: "과제", follow_up: "후속 연락" };
type Application = CareerWorkspace["applications"][number];
type Activity = CareerWorkspace["activities"][number];
export function ApplicationManager({ data, onSaved, initialApplicationId }: { data: CareerWorkspace; onSaved: () => void; initialApplicationId?: string }) {
  const [selectedId, setSelectedId] = useState<string | "new" | null>(data.applications.find((a) => a.id === initialApplicationId)?.id ?? null);
  const [filter, setFilter] = useState("all");
  const rows = data.applications.filter((a) => filter === "all" || a.stage === filter);
  const selected = data.applications.find((a) => a.id === selectedId);
  return <div className="space-y-5"><Section title="지원 현황" description="관심 공고부터 제출 자료, 면접과 다음 행동까지 이어서 기록합니다." actions={<Button onClick={() => setSelectedId("new")}><Plus />공고 추가</Button>}>
    <div className="max-w-sm"><Choice label="진행 상태 필터" value={filter} onChange={setFilter} options={[{ value: "all", label: "전체 상태" }, ...Object.entries(stageLabels).map(([value, label]) => ({ value, label }))]} /></div>
    {!rows.length ? <p className="rounded-lg border border-dashed p-6 text-center text-muted-foreground">표시할 공고가 없습니다. 관심 있는 공고부터 저장하세요.</p> : <><div className="hidden md:block"><Table className="table-fixed"><TableHeader><TableRow><TableHead className="w-[34%]">회사 / 직무</TableHead><TableHead className="w-24">상태</TableHead><TableHead className="w-24">마감일</TableHead><TableHead>제출 자료</TableHead><TableHead className="w-24"><span className="sr-only">관리</span></TableHead></TableRow></TableHeader><TableBody>{rows.map((a) => <TableRow key={a.id}><TableCell className="whitespace-normal"><p className="font-medium">{a.company}</p><p className="text-muted-foreground">{a.role}</p></TableCell><TableCell><Badge variant="outline">{stageLabels[a.stage]}</Badge>{a.outcome && <p className="mt-1 text-xs text-muted-foreground">{outcomeLabels[a.outcome]}</p>}</TableCell><TableCell>{a.deadline ?? "미정"}</TableCell><TableCell className="whitespace-normal">{a.submission?.resumeName ?? "아직 제출 전"}</TableCell><TableCell><Button variant="outline" size="sm" onClick={() => setSelectedId(a.id)}>지원 관리</Button></TableCell></TableRow>)}</TableBody></Table></div><div className="grid gap-3 md:hidden">{rows.map((a) => <div key={a.id} className="space-y-3 rounded-lg border p-4"><div className="flex flex-wrap justify-between gap-2"><h3 className="font-medium">{a.company}</h3><Badge variant="outline">{stageLabels[a.stage]}</Badge></div><p className="[overflow-wrap:anywhere]">{a.role}</p><p className="text-xs text-muted-foreground">마감 {a.deadline ?? "미정"} · {a.submission?.resumeName ?? "제출 전"}</p><Button variant="outline" className="w-full" onClick={() => setSelectedId(a.id)}>지원 관리</Button></div>)}</div></>}
  </Section>{selectedId && <ApplicationEditor key={selectedId} application={selected} data={data} onSaved={onSaved} onClose={() => setSelectedId(null)} />}</div>;
}
function ApplicationEditor({ application, data, onSaved, onClose }: { application?: Application; data: CareerWorkspace; onSaved: () => void; onClose: () => void }) {
  const [fields, setFields] = useState({ company: application?.company ?? "", role: application?.role ?? "", jobUrl: application?.jobUrl ?? "", jobDescription: application?.jobDescription ?? "", deadline: application?.deadline ?? "", interest: application?.interest ?? "", contactName: application?.contactName ?? "", contactEmail: application?.contactEmail ?? "", notes: application?.notes ?? "" });
  const [stage, setStage] = useState<CareerApplicationStage>(application?.stage ?? "saved");
  const [outcome, setOutcome] = useState<CareerApplicationOutcome>(application?.outcome ?? "closed");
  const action = useCareerMutation(onSaved);
  const [versionId, setVersionId] = useState("none");
  const [caseIds, setCaseIds] = useState<string[]>([]);
  const [submittedUrl, setSubmittedUrl] = useState("");
  const [fileName, setFileName] = useState("");
  const dueId = useId();
  const activities = data.activities.filter((a) => a.applicationId === application?.id);
  function update(key: keyof typeof fields, value: string) { setFields((old) => ({ ...old, [key]: value })); }
  return <div className="space-y-5"><form onSubmit={(e) => { e.preventDefault(); void action.mutate(application ? `/applications/${application.id}` : "/applications", { ...fields, deadline: fields.deadline || null, stage, outcome: stage === "closed" ? outcome : null }, application ? "PATCH" : "POST").then(() => { if (!application) onClose(); }).catch(() => {}); }}><Section title={application ? `${application.company} 지원 관리` : "관심 공고 추가"} actions={<Button type="button" variant="ghost" disabled={action.pending} onClick={onClose}>닫기</Button>}>
    <fieldset disabled={action.pending} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><Field label="회사" required value={fields.company} onChange={(v) => update("company", v)} /><Field label="직무" required value={fields.role} onChange={(v) => update("role", v)} /></div><Field label="공고 URL" type="url" value={fields.jobUrl} onChange={(v) => update("jobUrl", v)} /><Field label="공고 요약 / 요구 조건" multiline value={fields.jobDescription} onChange={(v) => update("jobDescription", v)} /><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor={dueId}>지원 마감일</Label><DatePicker id={dueId} value={fields.deadline} onValueChange={(v) => update("deadline", v)} /></div><Choice label="지원 진행 상태" value={stage} onChange={(v) => setStage(v as CareerApplicationStage)} options={Object.entries(stageLabels).filter(([value]) => application?.submission || !["applied", "interviewing", "offer"].includes(value)).map(([value, label]) => ({ value, label }))} />{stage === "closed" && <Choice label="종료 결과" value={outcome} onChange={(v) => setOutcome(v as CareerApplicationOutcome)} options={Object.entries(outcomeLabels).map(([value, label]) => ({ value, label }))} />}</div>{!application?.submission && <p className="text-xs text-muted-foreground">제출 자료를 기록하면 지원 완료 상태가 되고 면접·제안 상태를 선택할 수 있습니다.</p>}<Field label="관심 이유 / 준비 계획" multiline value={fields.interest} onChange={(v) => update("interest", v)} /><div className="grid gap-4 sm:grid-cols-2"><Field label="담당자 이름" value={fields.contactName} onChange={(v) => update("contactName", v)} /><Field label="담당자 이메일" type="email" value={fields.contactEmail} onChange={(v) => update("contactEmail", v)} /></div><Field label="지원 메모" multiline value={fields.notes} onChange={(v) => update("notes", v)} /></fieldset><Feedback {...action} /><SaveButton pending={action.pending}>공고 정보 저장</SaveButton>
  </Section></form>
  {application && <><Section title="제출 자료" description="선택한 저장 버전과 사례를 제출 당시 내용으로 보관합니다. 기록한 제출 자료는 이후 편집으로 바뀌지 않습니다.">
    {application.submission ? <div className="space-y-2 rounded-lg bg-muted p-4"><p className="font-medium">{application.submission.resumeName}</p><p className="text-sm text-muted-foreground">제출 기록: {new Date(application.submission.submittedAt).toLocaleString("ko-KR")}</p>{application.submission.fileName && <p className="text-sm">파일: {application.submission.fileName}</p>}{application.submission.portfolio && <p className="text-sm">포트폴리오 {application.submission.portfolio.cases.length}개 사례</p>}<Button variant="outline" asChild><Link href={`/career/applications/${application.id}/submission`} target="_blank" rel="noopener noreferrer">제출 당시 자료 확인</Link></Button></div> : <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void action.mutate(`/applications/${application.id}/submission`, { resumeVersionId: versionId, caseIds, includePortfolio: caseIds.length > 0, submittedUrl, fileName }).then((result) => { const saved = result as { application: Application }; setStage(saved.application.stage); }).catch(() => {}); }}><Choice label="제출한 이력서 버전" value={versionId} onChange={setVersionId} disabled={action.pending} options={[{ value: "none", label: "버전 선택" }, ...data.versions.map((v) => ({ value: v.id, label: v.name }))]} /><fieldset className="space-y-2" disabled={action.pending}><legend className="mb-2 font-medium">함께 제출한 포트폴리오 사례</legend>{data.cases.map((c) => <Label key={c.id} className="flex items-start gap-3 leading-6"><Checkbox className="mt-1" aria-label={c.content.title} checked={caseIds.includes(c.id)} onCheckedChange={(checked) => setCaseIds((old) => checked ? [...old, c.id] : old.filter((id) => id !== c.id))} />{c.content.title}</Label>)}</fieldset><Field label="제출 URL" type="url" disabled={action.pending} value={submittedUrl} onChange={setSubmittedUrl} /><Field label="제출 파일 이름 (기록용)" disabled={action.pending} value={fileName} onChange={setFileName} /><Button disabled={action.pending || versionId === "none"}>제출 자료 기록</Button></form>}
  </Section><Section title="면접과 준비 활동" description="활동을 여러 개 기록하고 기존 할 일·캘린더 일정과 연결하세요."><ActivityEditor data={data} applicationId={application.id} onSaved={onSaved} />{activities.map((a) => <ActivityEditor key={`${a.id}-${a.updatedAt}`} activity={a} data={data} applicationId={application.id} onSaved={onSaved} />)}</Section></>}
  </div>;
}
function ActivityEditor({ activity, data, applicationId, onSaved }: { activity?: Activity; data: CareerWorkspace; applicationId: string; onSaved: () => void }) {
  const [kind, setKind] = useState(activity?.kind ?? "note");
  const [title, setTitle] = useState(activity?.title ?? "");
  const [notes, setNotes] = useState(activity?.notes ?? "");
  const [occurredOn, setOccurredOn] = useState(activity?.occurredOn ?? "");
  const [taskId, setTaskId] = useState(activity?.taskId ?? "none");
  const [eventId, setEventId] = useState(activity?.eventId ?? "none");
  const [taskDueOn, setTaskDueOn] = useState("");
  const [calendarId, setCalendarId] = useState("none");
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("10:00");
  const [calendarOpen, setCalendarOpen] = useState(false);
  const action = useCareerMutation(onSaved);
  const id = useId();
  const event = data.events.find((e) => e.id === activity?.eventId);
  const calendars = data.calendars.filter((c) => !c.permissionLostAt && ["owner", "writer"].includes(c.accessRole ?? ""));
  const hasUnsavedActivityChanges = Boolean(activity && (
    kind !== activity.kind || title !== activity.title || notes !== activity.notes
    || occurredOn !== (activity.occurredOn ?? "")
    || taskId !== (activity.taskId ?? "none") || eventId !== (activity.eventId ?? "none")
  ));
  async function createCalendar() {
    const calendar = calendars.find((c) => c.id === calendarId); if (!calendar || !occurredOn || hasUnsavedActivityChanges) return;
    const timeZone = calendar.timeZone ?? "Asia/Seoul";
    await action.mutate(`/activities/${activity!.id}/calendar`, { calendarId, summary: title, description: notes, startsAt: zonedDateTimeToUtc(occurredOn, startTime, timeZone).toISOString(), endsAt: zonedDateTimeToUtc(occurredOn, endTime, timeZone).toISOString(), timeZone, allDay: false });
    setCalendarOpen(false);
  }
  return <form className="space-y-3 rounded-lg border p-4" onSubmit={(e) => { e.preventDefault(); void action.mutate(activity ? `/activities/${activity.id}` : `/applications/${applicationId}/activities`, { kind, title, notes, occurredOn: occurredOn || null, taskId: taskId === "none" ? null : taskId, eventId: eventId === "none" ? null : eventId }, activity ? "PATCH" : "POST").then(() => { if (!activity) { setTitle(""); setNotes(""); setOccurredOn(""); setTaskId("none"); setEventId("none"); } }).catch(() => {}); }}>
    <p className="font-medium">{activity ? kindLabels[activity.kind] : "새 활동"}</p><fieldset disabled={action.pending} className="space-y-3"><div className="grid gap-3 sm:grid-cols-2"><Choice label="활동 종류" value={kind} onChange={(v) => setKind(v as Activity["kind"])} options={Object.entries(kindLabels).map(([value, label]) => ({ value, label }))} /><Field label="활동 이름" required value={title} onChange={setTitle} /><div className="space-y-1.5"><Label htmlFor={`${id}-day`}>활동일</Label><DatePicker id={`${id}-day`} value={occurredOn} onValueChange={setOccurredOn} /></div></div><Field label="활동 메모" multiline value={notes} onChange={setNotes} /><div className="grid gap-3 sm:grid-cols-2"><Choice label="기존 할 일 연결" value={taskId} onChange={setTaskId} options={[{ value: "none", label: "연결 없음" }, ...data.tasks.map((t) => ({ value: t.id, label: t.title }))]} /><Choice label="기존 캘린더 일정 연결" value={eventId} onChange={setEventId} options={[{ value: "none", label: "연결 없음" }, ...data.events.filter((e) => !e.deletedAt).map((e) => ({ value: e.id, label: `${e.title} · ${new Date(e.startsAt).toLocaleDateString("ko-KR")}` }))]} /></div></fieldset>
    {event && <p className="rounded bg-muted p-2 text-xs text-muted-foreground">연결 일정: {new Date(event.startsAt).toLocaleString("ko-KR")} · {event.deletedAt ? "삭제된 일정" : event.syncState === "synced" ? "Google 동기화 완료" : `동기화 상태 ${event.syncState}`}{event.syncError ? ` · ${event.syncError}` : ""}</p>}
    {activity && !activity.taskId && <div className="space-y-1.5"><Label htmlFor={`${id}-task-due`}>새 할 일 마감일</Label><DatePicker id={`${id}-task-due`} value={taskDueOn} onValueChange={setTaskDueOn} disabled={action.pending} /><p className="text-xs text-muted-foreground">활동일과 별도로 정합니다. 비워두면 마감 없이 생성합니다.</p></div>}
    <div className="flex flex-wrap gap-2"><SaveButton pending={action.pending}>{activity ? "활동 수정" : "활동 추가"}</SaveButton>{activity && !activity.taskId && <Button type="button" variant="outline" disabled={action.pending || hasUnsavedActivityChanges} aria-describedby={hasUnsavedActivityChanges ? `${id}-save-first` : undefined} onClick={() => void action.mutate(`/activities/${activity.id}/task`, { title: activity.title, notes: activity.notes, status: "active", dueOn: taskDueOn || null, clientRequestId: crypto.randomUUID() }).catch(() => {})}>할 일 만들고 연결</Button>}{activity && !activity.eventId && <Button type="button" variant="outline" disabled={action.pending || hasUnsavedActivityChanges || !data.googleConnected || !calendars.length} aria-describedby={hasUnsavedActivityChanges ? `${id}-save-first` : undefined} onClick={() => setCalendarOpen((old) => !old)}>일정 만들고 연결</Button>}</div>
    {hasUnsavedActivityChanges && <p id={`${id}-save-first`} className="text-xs text-muted-foreground">활동 변경 내용을 먼저 저장한 뒤 할 일이나 일정을 만들 수 있습니다.</p>}
    {activity && !data.googleConnected && <p className="text-xs text-muted-foreground"><Link className="underline" href="/settings#settings-calendar">Google Calendar 연결</Link> 후 면접 일정을 만들 수 있습니다.</p>}
    {calendarOpen && <div className="space-y-3 rounded-lg bg-muted p-3"><Choice label="일정을 만들 캘린더" value={calendarId} onChange={setCalendarId} options={[{ value: "none", label: "캘린더 선택" }, ...calendars.map((c) => ({ value: c.id, label: `${c.name} (${c.timeZone ?? "Asia/Seoul"})` }))]} /><p className="text-xs text-muted-foreground">활동일에 선택한 캘린더 시간대로 생성됩니다.</p><div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor={`${id}-start`}>시작 시각</Label><TimePicker id={`${id}-start`} value={startTime} onValueChange={setStartTime} /></div><div className="space-y-1.5"><Label htmlFor={`${id}-end`}>종료 시각</Label><TimePicker id={`${id}-end`} value={endTime} onValueChange={setEndTime} /></div></div><Button type="button" disabled={action.pending || hasUnsavedActivityChanges || !occurredOn || calendarId === "none" || endTime <= startTime} aria-describedby={hasUnsavedActivityChanges ? `${id}-save-first` : undefined} onClick={() => void createCalendar().catch(() => {})}>캘린더 일정 생성</Button></div>}
    <Feedback {...action} />
  </form>;
}
