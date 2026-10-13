"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Textarea } from "@/components/ui/textarea";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import { goalStatusLabels, type GoalStatus, type GoalSummary } from "@/modules/goals/types";

type Option = { id: string; name: string };
export function GoalEditor({ goal, areas, projects }: { goal?: GoalSummary; areas: Option[]; projects: Option[] }) {
  const router = useRouter();
  const prefix = useId();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [title, setTitle] = useState(goal?.title ?? "");
  const [description, setDescription] = useState(goal?.description ?? "");
  const [areaId, setAreaId] = useState(goal?.areaId ?? "none");
  const [dueOn, setDueOn] = useState(goal?.dueOn ?? "");
  const [progressPercent, setProgressPercent] = useState(goal?.progressPercent ?? 0);
  const [status, setStatus] = useState<GoalStatus>(goal?.status ?? "active");
  const [projectIds, setProjectIds] = useState(goal?.projects.map((row) => row.id) ?? []);
  function submit(event: React.FormEvent) {
    event.preventDefault();
    startTransition(async () => {
      try {
        const payload = await requestJson<{ goal: GoalSummary }>(goal ? `/api/v1/goals/${goal.id}` : "/api/v1/goals", {
          method: goal ? "PATCH" : "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ title, description: description || null, areaId: areaId === "none" ? null : areaId, dueOn: dueOn || null, progressPercent, status, projectIds }),
        }, "목표를 저장하지 못했습니다.");
        toast.success("목표를 저장했습니다.");
        setOpen(false);
        if (!goal) router.push(`/goals/${payload.goal.id}`);
        router.refresh();
      } catch (error) { toast.error(getClientRequestMessage(error, "목표를 저장하지 못했습니다.")); }
    });
  }
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild><Button variant={goal ? "outline" : "default"}>{goal ? "목표 수정" : "새 목표"}</Button></DialogTrigger>
    <DialogContent preventOutsideDismiss className="max-h-[90dvh] overflow-y-auto">
      <form onSubmit={submit} className="space-y-4">
        <DialogHeader><DialogTitle>{goal ? "목표 수정" : "새 목표"}</DialogTitle><DialogDescription>목표의 진행률과 완료 여부를 직접 기록하세요.</DialogDescription></DialogHeader>
        <div className="space-y-2"><Label htmlFor={`${prefix}-title`}>목표 이름</Label><Input id={`${prefix}-title`} value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} required disabled={pending} /></div>
        <div className="space-y-2"><Label htmlFor={`${prefix}-description`}>완료 기준</Label><Textarea id={`${prefix}-description`} placeholder="어떤 결과를 확인하면 이 목표가 완료되나요?" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={5000} disabled={pending} /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2"><Label htmlFor={`${prefix}-area`}>영역</Label><SearchableSelect id={`${prefix}-area`} value={areaId} onValueChange={setAreaId} disabled={pending} options={[{ value: "none", label: "영역 없음" }, ...areas.map((area) => ({ value: area.id, label: area.name }))]} /></div>
          <div className="space-y-2"><Label htmlFor={`${prefix}-due`}>목표일</Label><DatePicker id={`${prefix}-due`} value={dueOn} onValueChange={setDueOn} disabled={pending} /></div>
          <div className="space-y-2"><Label htmlFor={`${prefix}-progress`}>진행률 (%)</Label><Input id={`${prefix}-progress`} type="number" min={0} max={100} step={1} value={progressPercent} onChange={(event) => setProgressPercent(Number(event.target.value))} required disabled={pending} /></div>
          <div className="space-y-2"><Label htmlFor={`${prefix}-status`}>목표 상태</Label><SearchableSelect id={`${prefix}-status`} value={status} onValueChange={(value) => setStatus(value as GoalStatus)} disabled={pending} options={Object.entries(goalStatusLabels).map(([value, label]) => ({ value, label }))} /></div>
        </div>
        <fieldset className="space-y-2"><legend className="mb-2 text-sm font-medium">연결 프로젝트 (여러 개 선택)</legend>
          {projects.length ? <div className="grid max-h-44 gap-3 overflow-y-auto rounded-lg border p-3">{projects.map((project) => <div key={project.id} className="flex items-center gap-2"><Checkbox id={`${prefix}-${project.id}`} checked={projectIds.includes(project.id)} disabled={pending} onCheckedChange={(checked) => setProjectIds((ids) => checked ? [...ids, project.id] : ids.filter((id) => id !== project.id))} /><Label htmlFor={`${prefix}-${project.id}`} className="min-w-0 break-words">{project.name}</Label></div>)}</div> : <p className="text-sm text-muted-foreground">연결할 프로젝트가 없습니다. 목표를 먼저 저장할 수 있습니다.</p>}
        </fieldset>
        <p className="text-xs text-muted-foreground">진행률 100%와 프로젝트 완료는 목표 상태를 자동으로 바꾸지 않습니다.</p>
        <DialogFooter><Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>취소</Button><Button type="submit" disabled={pending || !title.trim()}>{pending ? "저장 중…" : "목표 저장"}</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
