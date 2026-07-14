"use client";

import { Loader2, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

type CalendarOption = { id: string; name: string; kind: string; accessRole: string };

export function CalendarEventDialog({ calendars }: { calendars: CalendarOption[] }) {
  const writable = calendars.filter((calendar) => calendar.accessRole === "writer" || calendar.accessRole === "owner");
  const family = writable.find((calendar) => calendar.kind === "family");
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(async () => {
      const startsAt = new Date(String(data.get("startsAt")));
      const endsAt = new Date(String(data.get("endsAt")));
      const response = await fetch("/api/v1/calendar/events", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          calendarId: data.get("calendarId"),
          summary: data.get("summary"),
          description: data.get("description") || null,
          startsAt: startsAt.toISOString(),
          endsAt: endsAt.toISOString(),
          timeZone: "Asia/Seoul",
        }),
      });
      if (!response.ok) {
        toast.error("일정을 만들지 못했습니다.");
        return;
      }
      toast.success(response.status === 202 ? "일정을 동기화 대기열에 넣었습니다." : "Google Calendar에 일정을 만들었습니다.");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button disabled={writable.length === 0}><Plus />일정</Button></DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} className="space-y-5">
          <DialogHeader><DialogTitle>새 일정</DialogTitle><DialogDescription>대상 Google 캘린더를 명시해 저장합니다.</DialogDescription></DialogHeader>
          <div className="space-y-2"><Label htmlFor="event-summary">제목</Label><Input id="event-summary" name="summary" required maxLength={1024} autoFocus /></div>
          <div className="space-y-2"><Label htmlFor="event-calendar">캘린더</Label><Select name="calendarId" defaultValue={family?.id ?? writable[0]?.id}><SelectTrigger id="event-calendar"><SelectValue /></SelectTrigger><SelectContent>{writable.map((calendar) => <SelectItem key={calendar.id} value={calendar.id}>{calendar.kind === "family" ? "👪 " : ""}{calendar.name}</SelectItem>)}</SelectContent></Select></div>
          <div className="grid grid-cols-2 gap-3"><div className="space-y-2"><Label htmlFor="event-start">시작</Label><Input id="event-start" name="startsAt" type="datetime-local" required /></div><div className="space-y-2"><Label htmlFor="event-end">종료</Label><Input id="event-end" name="endsAt" type="datetime-local" required /></div></div>
          <div className="space-y-2"><Label htmlFor="event-description">메모</Label><Textarea id="event-description" name="description" /></div>
          <DialogFooter><Button type="submit" disabled={pending}>{pending && <Loader2 className="animate-spin" />}Google에 저장</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
