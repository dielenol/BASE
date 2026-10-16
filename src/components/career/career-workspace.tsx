"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Briefcase, CalendarDays, FileText, Globe, CheckSquare2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/page-header";
import { pageGuides } from "@/content/page-guides";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import type { CareerWorkspace as Workspace } from "@/modules/career/repository";
import { ProfileEditor } from "./profile-editor";
import { ApplicationManager, stageLabels } from "./application-manager";
import { PortfolioManager, ResumePublicationManager, type PublicationRow } from "./portfolio-manager";
import { ResumeManager } from "./resume-manager";
import { Section } from "./editor-fields";

import { careerTabs, careerTabLabels as tabLabels, type CareerTab } from "./navigation";
export function CareerWorkspace({ initialData }: { initialData: Workspace }) {
  const [data, setData] = useState(initialData);
  const [previousInitialData, setPreviousInitialData] = useState(initialData);
  if (initialData !== previousInitialData) { setPreviousInitialData(initialData); setData(initialData); }
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab");
  const tab: CareerTab = careerTabs.includes(rawTab as CareerTab) ? rawTab as CareerTab : "overview";
  const selection = { caseId: searchParams.get("caseId") ?? undefined, resumeId: searchParams.get("resumeId") ?? undefined, applicationId: searchParams.get("applicationId") ?? undefined };
  const [publications, setPublications] = useState<PublicationRow[]>([]);
  const [refreshError, setRefreshError] = useState("");
  const refreshSequence = useRef(0);
  const reload = useCallback(() => {
    const sequence = ++refreshSequence.current;
    void Promise.allSettled([requestJson<Workspace>("/api/v1/career"), requestJson<{ publications: PublicationRow[] }>("/api/v1/career/publications")]).then(([workspace, publicationData]) => {
      if (sequence !== refreshSequence.current) return;
      if (workspace.status === "fulfilled") setData(workspace.value);
      if (publicationData.status === "fulfilled") setPublications(publicationData.value.publications);
      const failed = workspace.status === "rejected" ? workspace.reason : publicationData.status === "rejected" ? publicationData.reason : null;
      setRefreshError(failed ? getClientRequestMessage(failed, "최신 데이터를 불러오지 못했습니다. 새로고침해 주세요.") : "");
    });
  }, []);
  useEffect(() => { void requestJson<{ publications: PublicationRow[] }>("/api/v1/career/publications").then((result) => setPublications(result.publications)).catch((e) => setRefreshError(getClientRequestMessage(e, "공개 상태를 불러오지 못했습니다."))); }, []);
  function changeTab(value: string) { const next = value as CareerTab; const url = new URL(window.location.href); if (next === "overview") url.searchParams.delete("tab"); else url.searchParams.set("tab", next); window.history.replaceState(null, "", url); }
  return <><PageHeader eyebrow="지식과 성장 · 커리어" title="커리어" description="경력의 근거를 정리하고, 지원마다 이력서와 다음 행동을 준비합니다." guide={pageGuides.career} />
    {refreshError && <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 p-3 text-sm"><span>{refreshError}</span><Button size="sm" variant="outline" onClick={reload}>다시 불러오기</Button></div>}
    <Tabs value={tab} onValueChange={changeTab} className="min-w-0 gap-5"><div className="min-w-0 overflow-x-auto pb-1"><TabsList aria-label="커리어 관리" className="min-w-max">{careerTabs.map((key) => <TabsTrigger key={key} value={key} className="px-3">{tabLabels[key]}</TabsTrigger>)}</TabsList></div>
      <TabsContent value="overview" forceMount hidden={tab !== "overview"}><CareerOverview data={data} publications={publications} onTab={changeTab} /></TabsContent>
      <TabsContent value="profile" forceMount hidden={tab !== "profile"}><ProfileEditor initialContent={data.profile.content} featuredCaseIds={data.profile.featuredCaseIds} onSaved={reload} /></TabsContent>
      <TabsContent value="resumes" forceMount hidden={tab !== "resumes"} className="space-y-5"><ResumeManager key={selection.resumeId ?? "resumes"} initialResumeId={selection.resumeId} profile={data.profile.content} cases={data.cases} resumes={data.resumes} versions={data.versions} onSaved={reload} /><ResumePublicationManager data={data} publications={publications} onSaved={reload} /></TabsContent>
      <TabsContent value="portfolio" forceMount hidden={tab !== "portfolio"}><PortfolioManager key={selection.caseId ?? "portfolio"} initialCaseId={selection.caseId} data={data} publications={publications} onSaved={reload} /></TabsContent>
      <TabsContent value="applications" forceMount hidden={tab !== "applications"}><ApplicationManager key={selection.applicationId ?? "applications"} initialApplicationId={selection.applicationId} data={data} onSaved={reload} /></TabsContent>
    </Tabs></>;
}
function CareerOverview({ data, publications, onTab }: { data: Workspace; publications: PublicationRow[]; onTab: (tab: string) => void }) {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" });
  const applications = data.applications.filter((a) => a.stage !== "closed");
  const deadlines = applications.filter((a) => a.deadline).sort((a, b) => a.deadline!.localeCompare(b.deadline!)).slice(0, 6);
  const linked = data.activities.flatMap((a) => { const event = data.events.find((e) => e.id === a.eventId && !e.deletedAt); return event && new Date(event.endsAt) >= new Date() ? [{ activity: a, event }] : []; }).sort((a, b) => a.event.startsAt.localeCompare(b.event.startsAt)).slice(0, 6);
  const actions = data.activities.flatMap((a) => { const task = data.tasks.find((t) => t.id === a.taskId && !["done", "canceled"].includes(t.status)); return task ? [{ activity: a, task }] : []; }).slice(0, 8);
  const activePublications = publications.filter((p) => p.active);
  return <div className="space-y-5"><div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[{ title: "진행 중 지원", count: applications.length, icon: Briefcase, tab: "applications" }, { title: "작성한 사례", count: data.cases.length, icon: CheckSquare2, tab: "portfolio" }, { title: "이력서 버전", count: data.versions.length, icon: FileText, tab: "resumes" }, { title: "공개 자료", count: activePublications.length, icon: Globe, tab: "portfolio" }].map((stat) => <Button key={stat.title} variant="outline" size="content" className="flex-col items-start gap-2 p-4 text-left" onClick={() => onTab(stat.tab)}><span className="flex items-center gap-2 text-xs font-normal text-muted-foreground"><stat.icon className="size-4" />{stat.title}</span><strong className="text-2xl font-semibold tabular-nums">{stat.count}</strong></Button>)}</div>
    <div className="grid items-start gap-5 xl:grid-cols-2"><Section title="다가오는 마감" description="마감이 지난 공고도 다음 행동을 결정할 때까지 표시합니다.">{deadlines.length ? <div className="space-y-2">{deadlines.map((a) => <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"><div className="min-w-0"><p className="font-medium">{a.company} · {a.role}</p><p className="mt-1 text-xs text-muted-foreground">{stageLabels[a.stage]}</p></div><Badge variant={a.deadline! < today ? "destructive" : "outline"}>{a.deadline}</Badge></div>)}</div> : <p className="text-sm text-muted-foreground">예정된 지원 마감이 없습니다.</p>}<Button variant="outline" onClick={() => onTab("applications")}>지원 현황 열기</Button></Section>
    <Section title="면접과 일정" description="연결한 캘린더 일정의 실제 시각과 동기화 상태를 표시합니다.">{linked.length ? <div className="space-y-2">{linked.map(({ activity, event }) => <Link key={activity.id} href="/calendar" className="block rounded-lg border p-3 hover:bg-muted/40"><p className="flex items-center gap-2 font-medium"><CalendarDays className="size-4 shrink-0" />{event.title}</p><p className="mt-1 text-xs text-muted-foreground">{new Date(event.startsAt).toLocaleString("ko-KR")} · {event.syncState === "synced" ? "동기화 완료" : event.syncState}</p></Link>)}</div> : <p className="text-sm text-muted-foreground">연결된 예정 일정이 없습니다. 지원 활동에서 면접을 연결하세요.</p>}</Section>
    <Section title="준비할 다음 행동">{actions.length ? <div className="space-y-2">{actions.map(({ activity, task }) => <Link key={activity.id} href="/tasks" className="block rounded-lg border p-3 hover:bg-muted/40"><p className="font-medium">{task.title}</p><p className="mt-1 text-xs text-muted-foreground">{activity.title}</p></Link>)}</div> : <p className="text-sm text-muted-foreground">지원 활동에 할 일을 연결해 준비 목록을 만드세요.</p>}</Section>
    <Section title="공개 상태" description="공개할 내용을 확인한 뒤 이력서나 대표 사례를 발행하세요.">{activePublications.length ? activePublications.map((p) => <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"><div><p className="font-medium">{p.kind === "resume" ? "이력서" : "포트폴리오"}</p><p className="mt-1 text-xs text-muted-foreground">{new Date(p.publishedAt).toLocaleString("ko-KR")}</p></div><Badge variant="outline">공개 중</Badge></div>) : <p className="text-sm text-muted-foreground">아직 공개된 자료가 없습니다.</p>}<p className="text-xs text-muted-foreground">희망 조건·담당자 연락처·지원 메모는 비공개입니다.</p></Section></div>
  </div>;
}
