"use client";

import { FolderCog, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";

type Area = { id: string; name: string; color: string };

const DEFAULT_AREA_COLOR = "#7c3aed";

export function AreaManagerDialog({ areas: initialAreas }: { areas: Area[] }) {
  const [open, setOpen] = useState(false);
  const [areas, setAreas] = useState(initialAreas);
  const [name, setName] = useState("");
  const [color, setColor] = useState(DEFAULT_AREA_COLOR);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function createArea() {
    if (!name.trim()) return;
    startTransition(async () => {
      try {
        const payload = await requestJson<{ area?: Area }>("/api/v1/areas", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name, color }),
        }, "영역을 만들지 못했습니다.");
        if (!payload.area) throw new Error("Missing area");
        setAreas((current) => [...current, payload.area!]);
        setName("");
        setColor(DEFAULT_AREA_COLOR);
        setOpen(false);
        toast.success("영역을 만들었습니다.");
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "영역을 만들지 못했습니다."));
      }
    });
  }

  function updateArea(area: Area) {
    startTransition(async () => {
      try {
        await requestJson(`/api/v1/areas/${area.id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name: area.name, color: area.color }),
        }, "영역을 수정하지 못했습니다.");
        toast.success("영역을 수정했습니다.");
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "영역을 수정하지 못했습니다."));
      }
    });
  }

  function archiveArea(areaId: string) {
    startTransition(async () => {
      try {
        await requestJson(
          `/api/v1/areas/${areaId}`,
          { method: "DELETE" },
          "영역을 보관하지 못했습니다.",
        );
        setAreas((current) => current.filter((area) => area.id !== areaId));
        toast.success("영역을 보관했습니다. 연결된 프로젝트는 유지됩니다.");
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "영역을 보관하지 못했습니다."));
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (next) setAreas(initialAreas); }}>
      <DialogTrigger asChild><Button variant="outline"><FolderCog />영역 관리</Button></DialogTrigger>
      <DialogContent preventOutsideDismiss className="sm:max-w-xl">
        <DialogHeader><DialogTitle>영역 관리</DialogTitle><DialogDescription>프로젝트를 묶는 지속적인 책임 영역을 관리합니다.</DialogDescription></DialogHeader>
        <div className="space-y-2">
          {areas.map((area) => (
            <div key={area.id} className="grid grid-cols-[48px_1fr_auto_auto] gap-2">
              <Input type="color" aria-label={`${area.name} 색상`} value={area.color} onChange={(event) => setAreas((current) => current.map((item) => item.id === area.id ? { ...item, color: event.target.value } : item))} />
              <Input aria-label="영역 이름" value={area.name} onChange={(event) => setAreas((current) => current.map((item) => item.id === area.id ? { ...item, name: event.target.value } : item))} />
              <Button size="icon" variant="outline" aria-label={`${area.name} 저장`} onClick={() => updateArea(area)} disabled={pending}><Save /></Button>
              <Button size="icon" variant="ghost" aria-label={`${area.name} 보관`} onClick={() => archiveArea(area.id)} disabled={pending}><Trash2 /></Button>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-[48px_1fr_auto] gap-2 rounded-lg bg-muted p-2">
          <Input type="color" aria-label="새 영역 색상" value={color} onChange={(event) => setColor(event.target.value)} />
          <div><Label htmlFor="new-area" className="sr-only">새 영역 이름</Label><Input id="new-area" value={name} onChange={(event) => setName(event.target.value)} placeholder="새 영역" /></div>
          <Button onClick={createArea} disabled={pending || !name.trim()}>{pending ? <Loader2 className="animate-spin" /> : <Plus />}추가</Button>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>닫기</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
