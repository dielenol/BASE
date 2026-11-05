"use client";

import { AlertTriangle, ArrowLeft, Check, Loader2, Network, Pause, Plus, Save, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/page-header";
import { ProjectIcon, ProjectIconPicker } from "@/components/project-icon";
import { RelatedKnowledge } from "@/components/related-knowledge";
import { TaskPagination } from "@/components/task-pagination";
import type { TaskHierarchyContext } from "@/modules/tasks/hierarchy";
import { TaskList } from "@/components/task-list";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { FilterActions, FilterField, FilterPanel } from "@/components/ui/filter-panel";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { pageGuides } from "@/content/page-guides";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import { getProjectNextReviewAt, getProjectTaskPresentation, isProjectReviewDue } from "@/modules/tasks/domain";
import type { ProjectIconName } from "@/modules/tasks/project-icons";
import type { ProjectSummary, TaskSummary } from "@/modules/tasks/types";

type ProjectDetailValue = ProjectSummary & { tasks: TaskSummary[]; taskPage?: { total: number; page: number; pageCount: number; hierarchyContext: TaskHierarchyContext } };
type TaskSort = "priority" | "planned" | "due" | "created" | "title";
type Area = { id: string; name: string };

const STATUS_LABELS = {
  active: "진행",
  on_hold: "보류",
  completed: "완료",
  archived: "보관",
} as const;

export function ProjectDetail({ project, areas, timeZone, sort = "priority" }: { project: ProjectDetailValue; areas: Area[]; timeZone: string; sort?: TaskSort }) {
  const [status, setStatus] = useState(project.status);
  const [icon, setIcon] = useState<ProjectIconName>(project.icon);
  const [color, setColor] = useState(project.color);
  const [taskTitle, setTaskTitle] = useState("");
  const [pending, startTransition] = useTransition();
  const creatingTaskRef = useRef(false);
  const router = useRouter();
  const taskPresentation = getProjectTaskPresentation(project);
  const nextReviewAt = getProjectNextReviewAt(
    project.lastReviewedAt,
    project.reviewIntervalDays,
    project.createdAt,
  );
  const reviewOverdue = isProjectReviewDue(project);

  function patchProject(payload: Record<string, unknown>, message: string) {
    startTransition(async () => {
      try {
        await requestJson(`/api/v1/projects/${project.id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        }, "프로젝트를 변경하지 못했습니다.");
        if (typeof payload.status === "string") setStatus(payload.status as ProjectSummary["status"]);
        toast.success(message);
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "프로젝트를 변경하지 못했습니다."));
      }
    });
  }

  function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    patchProject({
      name: String(data.get("name") ?? "").trim(),
      description: String(data.get("description") ?? "").trim() || null,
      areaId: nullableSelect(data.get("areaId")),
      dueOn: nullableValue(data.get("dueOn")),
      color,
      icon,
      reviewIntervalDays: Number(data.get("reviewIntervalDays")),
      status,
    }, "프로젝트를 저장했습니다.");
  }

  function createTask(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = taskTitle.trim();
    if (!title || creatingTaskRef.current) return;

    creatingTaskRef.current = true;
    startTransition(async () => {
      try {
        await requestJson("/api/v1/tasks", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ title, status: "active", projectId: project.id, areaId: project.areaId }),
        }, "프로젝트 작업을 만들지 못했습니다.");
        setTaskTitle("");
        toast.success("프로젝트 작업을 만들었습니다.");
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "프로젝트 작업을 만들지 못했습니다."));
      } finally {
        creatingTaskRef.current = false;
      }
    });
  }

  function deleteProject() {
    startTransition(async () => {
      try {
        await requestJson(
          `/api/v1/projects/${project.id}`,
          { method: "DELETE" },
          "프로젝트를 삭제하지 못했습니다.",
        );
        toast.success("프로젝트를 삭제했습니다. 작업은 프로젝트 없음으로 유지됩니다.");
        router.push("/projects");
      } catch (error) {
        toast.error(getClientRequestMessage(error, "프로젝트를 삭제하지 못했습니다."));
      }
    });
  }

  return (
    <>
      <PageHeader
        eyebrow={project.areaName ?? "프로젝트"}
        title={project.name}
        description={project.description ?? "완료 기준을 설정해 프로젝트의 끝을 명확히 하세요."}
        leading={<ProjectIcon icon={icon} color={color} size="lg" />}
        guide={pageGuides.projectDetail}
        actions={<><Button variant="outline" asChild><Link href="/projects"><ArrowLeft />목록</Link></Button><Button asChild><Link href={`/projects/${project.id}/thinking`} prefetch={false}><Network />생각 공간</Link></Button></>}
      />
      {reviewOverdue && (
        <div role="status" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
          <AlertTriangle className="size-4 shrink-0" />
          <div className="min-w-0 flex-1"><p className="text-sm font-medium">프로젝트 검토가 지났습니다</p><p className="mt-0.5 text-xs opacity-80">예정일 {formatDate(nextReviewAt)} · 다음 행동과 완료 기준을 확인해주세요.</p></div>
          <Button type="button" size="sm" variant="outline" onClick={() => patchProject({ reviewed: true }, "프로젝트 검토를 완료했습니다.")} disabled={pending}><Check />지금 검토 완료</Button>
        </div>
      )}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div data-project-metrics className="order-2 grid gap-3 sm:grid-cols-3 xl:order-1 xl:col-span-2">
          <Metric label="진행률" value={`${Math.round(taskPresentation.progress * 100)}%`} note={`${taskPresentation.completedTaskCount}/${project.totalTaskCount} 완료`} />
          <Metric label="열린 작업" value={`${taskPresentation.openTaskCount}개`} note={project.dueOn ? `마감 ${project.dueOn}` : "마감 없음"} />
          <Metric label="다음 검토" value={formatDate(nextReviewAt)} note={project.lastReviewedAt ? `마지막 ${formatDate(project.lastReviewedAt)}` : "아직 검토 안 함"} />
        </div>
        <Card data-project-tasks className="order-1 xl:order-2">
          <CardHeader><CardTitle>프로젝트 작업</CardTitle><CardDescription>{taskPresentation.completionInherited ? "프로젝트가 완료된 동안 모든 작업을 완료로 표시합니다. 실제 작업 상태는 그대로 보존됩니다." : "실제 완료 작업 수로 진행률을 계산합니다."}</CardDescription></CardHeader>
          <CardContent className="px-5">
            <form aria-label="프로젝트 작업 추가" onSubmit={createTask} className="mb-3 flex gap-2"><Input aria-label="프로젝트 작업 제목" value={taskTitle} onChange={(event) => setTaskTitle(event.target.value)} placeholder="다음 행동 추가" maxLength={240} /><Button type="submit" disabled={pending || !taskTitle.trim()}><Plus />추가</Button></form>
            <FilterPanel className="mb-3"><FilterField label="작업 정렬" htmlFor="project-task-sort" className="min-w-44 flex-none"><SearchableSelect id="project-task-sort" name="sort" defaultValue={sort} options={[{value: "priority", label: "우선순위"}, {value: "planned", label: "계획일"}, {value: "due", label: "마감일"}, {value: "created", label: "등록순"}, {value: "title", label: "제목"}]} /></FilterField><FilterActions><Button type="submit" variant="outline">적용</Button></FilterActions></FilterPanel>
            {project.taskPage && <TaskPagination {...project.taskPage} pathname={`/projects/${project.id}`} params={{ sort }} />}
            <Progress value={taskPresentation.progress * 100} className="mb-3" />
            {project.tasks.length > 0 ? (
              <TaskList
                key={taskPresentation.completionInherited ? "inherited" : "actual"}
                preSorted
                tasks={project.tasks}
                hierarchyContext={project.taskPage?.hierarchyContext}
                sortBy={sort}
                projects={[project]}
                selectable
                groupBy="status"
                collapsibleGroups
                defaultCollapsedGroups={["완료"]}
                timeZone={timeZone}
                completionInherited={taskPresentation.completionInherited}
              />
            ) : (
              <p className="py-12 text-center text-sm text-muted-foreground">프로젝트의 첫 다음 행동을 추가하세요.</p>
            )}
          </CardContent>
        </Card>
        <div className="order-3 xl:col-span-2"><RelatedKnowledge entityType="project" entityId={project.id} /></div>
        <Card className="order-3 h-fit">
          <CardHeader><CardTitle>프로젝트 설정</CardTitle><CardDescription>상태·영역·검토 주기를 관리합니다.</CardDescription></CardHeader>
          <CardContent>
            <form onSubmit={save} className="space-y-4">
              <Field label="이름" id="project-name"><Input id="project-name" name="name" required defaultValue={project.name} /></Field>
              <Field label="완료 기준" id="project-description"><Textarea id="project-description" name="description" defaultValue={project.description ?? ""} /></Field>
              <ProjectIconPicker value={icon} color={color} onValueChange={setIcon} disabled={pending} />
              <Field label="영역" id="project-area"><SearchableSelect id="project-area" name="areaId" defaultValue={project.areaId ?? "none"} searchPlaceholder="영역 검색" emptyMessage="검색된 영역이 없습니다." options={[{ value: "none", label: "영역 없음" }, ...areas.map((area) => ({ value: area.id, label: area.name }))]} /></Field>
              <div className="grid grid-cols-2 gap-3"><Field label="마감일" id="project-due"><DatePicker id="project-due" name="dueOn" defaultValue={project.dueOn} /></Field><Field label="색상" id="project-color"><Input id="project-color" type="color" value={color} onChange={(event) => setColor(event.target.value)} /></Field></div>
              <Field label="검토 주기(일)" id="project-review"><Input id="project-review" name="reviewIntervalDays" type="number" min="1" max="365" defaultValue={project.reviewIntervalDays} /></Field>
              <Field label="상태" id="project-status"><Select value={status} onValueChange={(value) => setStatus(value as ProjectSummary["status"])}><SelectTrigger id="project-status" className="w-full"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(STATUS_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select></Field>
              <div className="grid grid-cols-2 gap-2"><Button type="submit" disabled={pending}>{pending ? <Loader2 className="animate-spin" /> : <Save />}저장</Button><Button type="button" variant="outline" onClick={() => patchProject({ reviewed: true }, "프로젝트 검토를 완료했습니다.")} disabled={pending}><Check />검토 완료</Button></div>
              <div className="grid grid-cols-2 gap-2"><Button type="button" variant="outline" onClick={() => { patchProject({ status: status === "on_hold" ? "active" : "on_hold" }, status === "on_hold" ? "프로젝트를 재개했습니다." : "프로젝트를 보류했습니다."); }} disabled={pending}><Pause />{status === "on_hold" ? "재개" : "보류"}</Button><AlertDialog><AlertDialogTrigger asChild><Button type="button" variant="destructive"><Trash2 />삭제</Button></AlertDialogTrigger><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>프로젝트를 삭제할까요?</AlertDialogTitle><AlertDialogDescription>작업 자체는 삭제되지 않고 프로젝트 연결만 해제됩니다.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>취소</AlertDialogCancel><AlertDialogAction variant="destructive" onClick={deleteProject}>삭제</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog></div>
            </form>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function Metric({ label, value, note }: { label: string; value: string; note: string }) {
  return <Card className="py-0"><CardContent className="p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-xl font-semibold">{value}</p><p className="mt-1 text-[11px] text-muted-foreground">{note}</p></CardContent></Card>;
}

function Field({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label>{children}</div>;
}

function formatDate(value: Date | string) {
  return new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeZone: "Asia/Seoul" }).format(new Date(value));
}

function nullableValue(value: FormDataEntryValue | null) {
  const text = String(value ?? "").trim();
  return text || null;
}

function nullableSelect(value: FormDataEntryValue | null) {
  const text = String(value ?? "");
  return text && text !== "none" ? text : null;
}
