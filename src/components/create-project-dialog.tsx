"use client";

import { Loader2, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";

export function CreateProjectDialog({ areas }: { areas: Array<{ id: string; name: string }> }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [areaId, setAreaId] = useState<string>("none");
  const [dueOn, setDueOn] = useState("");
  const [color, setColor] = useState("#2563eb");
  const [reviewIntervalDays, setReviewIntervalDays] = useState(7);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    startTransition(async () => {
      try {
        await requestJson("/api/v1/projects", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name, description: description || null, areaId: areaId === "none" ? null : areaId, dueOn: dueOn || null, color, reviewIntervalDays }),
        }, "프로젝트를 만들지 못했습니다.");
        toast.success("프로젝트를 만들었습니다.");
        setOpen(false);
        setName("");
        setDescription("");
        setDueOn("");
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "프로젝트를 만들지 못했습니다."));
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button><Plus />프로젝트</Button></DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} className="space-y-5">
          <DialogHeader>
            <DialogTitle>새 프로젝트</DialogTitle>
            <DialogDescription>명확한 완료 상태가 있는 결과물을 프로젝트로 만드세요.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2"><Label htmlFor="project-name">이름</Label><Input id="project-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={160} autoFocus /></div>
          <div className="space-y-2"><Label htmlFor="project-area">영역</Label><Select value={areaId} onValueChange={setAreaId}><SelectTrigger id="project-area"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">영역 없음</SelectItem>{areas.map((area) => <SelectItem key={area.id} value={area.id}>{area.name}</SelectItem>)}</SelectContent></Select></div>
          <div className="grid grid-cols-2 gap-3"><div className="space-y-2"><Label htmlFor="project-due">마감일</Label><DatePicker id="project-due" value={dueOn} onValueChange={setDueOn} /></div><div className="space-y-2"><Label htmlFor="project-color">색상</Label><Input id="project-color" type="color" value={color} onChange={(event) => setColor(event.target.value)} /></div></div>
          <div className="space-y-2"><Label htmlFor="project-review-interval">검토 주기(일)</Label><Input id="project-review-interval" type="number" min="1" max="365" value={reviewIntervalDays} onChange={(event) => setReviewIntervalDays(Number(event.target.value))} /></div>
          <div className="space-y-2"><Label htmlFor="project-description">완료 기준</Label><Textarea id="project-description" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="어떤 상태가 되면 끝난 프로젝트인가요?" /></div>
          <DialogFooter><Button type="submit" disabled={pending || !name.trim()}>{pending && <Loader2 className="animate-spin" />}만들기</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
