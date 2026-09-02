"use client";

import { Loader2, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ProjectIconPicker } from "@/components/project-icon";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Textarea } from "@/components/ui/textarea";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import { DEFAULT_PROJECT_ICON, type ProjectIconName } from "@/modules/tasks/project-icons";

export function CreateProjectDialog({ areas }: { areas: Array<{ id: string; name: string }> }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [createdAreas, setCreatedAreas] = useState<Array<{ id: string; name: string }>>([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [areaId, setAreaId] = useState<string>("none");
  const [showNewArea, setShowNewArea] = useState(false);
  const [newAreaName, setNewAreaName] = useState("");
  const [newAreaColor, setNewAreaColor] = useState("#7c3aed");
  const [dueOn, setDueOn] = useState("");
  const [color, setColor] = useState("#2563eb");
  const [icon, setIcon] = useState<ProjectIconName>(DEFAULT_PROJECT_ICON);
  const [reviewIntervalDays, setReviewIntervalDays] = useState(7);
  const areaOptions = [
    ...areas,
    ...createdAreas.filter((createdArea) => !areas.some((area) => area.id === createdArea.id)),
  ];

  function createArea() {
    if (!newAreaName.trim() || pending) return;
    startTransition(async () => {
      try {
        const payload = await requestJson<{ area?: { id: string; name: string } }>("/api/v1/areas", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name: newAreaName, color: newAreaColor }),
        }, "영역을 만들지 못했습니다.");
        if (!payload.area) throw new Error("Missing area");
        setCreatedAreas((current) => [...current, payload.area!]);
        setAreaId(payload.area.id);
        setNewAreaName("");
        setNewAreaColor("#7c3aed");
        setShowNewArea(false);
        toast.success("영역을 추가하고 선택했습니다.");
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "영역을 만들지 못했습니다."));
      }
    });
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    startTransition(async () => {
      try {
        await requestJson("/api/v1/projects", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name, description: description || null, areaId: areaId === "none" ? null : areaId, dueOn: dueOn || null, color, icon, reviewIntervalDays }),
        }, "프로젝트를 만들지 못했습니다.");
        toast.success("프로젝트를 만들었습니다.");
        setOpen(false);
        setName("");
        setDescription("");
        setDueOn("");
        setIcon(DEFAULT_PROJECT_ICON);
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "프로젝트를 만들지 못했습니다."));
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button><Plus />프로젝트</Button></DialogTrigger>
      <DialogContent preventOutsideDismiss>
        <form onSubmit={submit} className="space-y-5">
          <DialogHeader>
            <DialogTitle>새 프로젝트</DialogTitle>
            <DialogDescription>명확한 완료 상태가 있는 결과물을 프로젝트로 만드세요.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2"><Label htmlFor="project-name">이름</Label><Input id="project-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={160} autoFocus /></div>
          <ProjectIconPicker value={icon} color={color} onValueChange={setIcon} disabled={pending} />
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="project-area">영역</Label>
              <Button type="button" size="sm" variant="ghost" onClick={() => setShowNewArea((current) => !current)} disabled={pending}>
                <Plus />{showNewArea ? "추가 취소" : "새 영역 추가"}
              </Button>
            </div>
            <SearchableSelect id="project-area" value={areaId} onValueChange={setAreaId} disabled={pending} searchPlaceholder="영역 검색" emptyMessage="검색된 영역이 없습니다." options={[{ value: "none", label: "영역 없음" }, ...areaOptions.map((area) => ({ value: area.id, label: area.name }))]} />
            {showNewArea && (
              <div className="grid grid-cols-[48px_1fr_auto] gap-2 rounded-lg bg-muted p-2">
                <Input type="color" aria-label="새 영역 색상" value={newAreaColor} onChange={(event) => setNewAreaColor(event.target.value)} />
                <div>
                  <Label htmlFor="project-new-area" className="sr-only">새 영역 이름</Label>
                  <Input
                    id="project-new-area"
                    value={newAreaName}
                    onChange={(event) => setNewAreaName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                        event.preventDefault();
                        createArea();
                      }
                    }}
                    placeholder="새 영역"
                    maxLength={80}
                    autoFocus
                  />
                </div>
                <Button type="button" onClick={createArea} disabled={pending || !newAreaName.trim()}>
                  {pending ? <Loader2 className="animate-spin" /> : <Plus />}추가
                </Button>
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3"><div className="space-y-2"><Label htmlFor="project-due">마감일</Label><DatePicker id="project-due" value={dueOn} onValueChange={setDueOn} /></div><div className="space-y-2"><Label htmlFor="project-color">색상</Label><Input id="project-color" type="color" value={color} onChange={(event) => setColor(event.target.value)} /></div></div>
          <div className="space-y-2"><Label htmlFor="project-review-interval">검토 주기(일)</Label><Input id="project-review-interval" type="number" min="1" max="365" value={reviewIntervalDays} onChange={(event) => setReviewIntervalDays(Number(event.target.value))} /></div>
          <div className="space-y-2"><Label htmlFor="project-description">완료 기준</Label><Textarea id="project-description" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="어떤 상태가 되면 끝난 프로젝트인가요?" /></div>
          <DialogFooter><Button type="submit" disabled={pending || !name.trim()}>{pending && <Loader2 className="animate-spin" />}만들기</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
