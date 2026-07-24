"use client";

import { ExternalLink, Loader2, Pencil, Plus, Trash2, Users, Video } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";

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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { zonedDateTimeToUtc } from "@/lib/time-zone";
import type { CalendarDisplayEvent } from "@/modules/calendar/types";

type CalendarOption = { id: string; name: string; kind: string; accessRole: string };

export function CalendarEventDialog({
  calendars = [],
  event,
  trigger,
  timeZone = "Asia/Seoul",
}: {
  calendars?: CalendarOption[];
  event?: CalendarDisplayEvent;
  trigger?: ReactNode;
  timeZone?: string;
}) {
  const writable = calendars.filter(
    (calendar) => calendar.accessRole === "writer" || calendar.accessRole === "owner",
  );
  const family = writable.find((calendar) => calendar.kind === "family");
  const [open, setOpen] = useState(false);
  const [allDay, setAllDay] = useState(event?.allDay ?? false);
  const [forcePayload, setForcePayload] = useState<Record<string, unknown> | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const canEdit = !event || event.editable;
  const effectiveTimeZone = event?.timeZone ?? timeZone;
  const hangoutLink = safeExternalUrl(event?.hangoutLink);
  const htmlLink = safeExternalUrl(event?.htmlLink);
  const defaults = event
    ? eventDefaults(event, effectiveTimeZone)
    : createDefaults(effectiveTimeZone);

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (next) setAllDay(event?.allDay ?? false);
    if (!next) setForcePayload(null);
  }

  function submit(formEvent: React.FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    const data = new FormData(formEvent.currentTarget);
    const range = readRange(data, allDay, effectiveTimeZone);
    if (!range) {
      toast.error("시작과 종료 시각을 확인해주세요.");
      return;
    }
    const payload = {
      summary: String(data.get("summary") ?? "").trim(),
      description: String(data.get("description") ?? "").trim() || null,
      location: String(data.get("location") ?? "").trim() || null,
      ...range,
      allDay,
      timeZone: effectiveTimeZone,
      ...(!event ? { calendarId: data.get("calendarId") } : {}),
      ...(event && !event.timeBlockId ? { expectedEtag: event.etag } : {}),
    };
    mutate(payload, false);
  }

  function mutate(payload: Record<string, unknown>, force: boolean) {
    startTransition(async () => {
      try {
        const target = event?.timeBlockId
          ? `/api/v1/calendar/time-blocks/${event.timeBlockId}`
          : event
            ? `/api/v1/calendar/events/${event.id}`
            : "/api/v1/calendar/events";
        const response = await fetch(target, {
          method: event ? "PATCH" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...payload, ...(event?.timeBlockId ? { force } : {}) }),
        });
        const responsePayload = await response.json().catch(() => ({}));
        if (response.status === 409 && responsePayload.error === "FAMILY_SCHEDULE_CONFLICT") {
          setForcePayload(payload);
          return;
        }
        if (!response.ok) {
          toast.error(responsePayload.message ?? "일정을 저장하지 못했습니다.");
          return;
        }
        toast.success(
          response.status === 202
            ? "Google 동기화 대기열에 반영했습니다."
            : event
              ? "일정을 수정했습니다."
              : "일정을 만들었습니다.",
        );
        setOpen(false);
        setForcePayload(null);
        router.refresh();
      } catch {
        toast.error("네트워크 연결을 확인한 뒤 다시 시도해주세요.");
      }
    });
  }

  function remove() {
    if (!event) return;
    startTransition(async () => {
      try {
        const response = await fetch(
          event.timeBlockId
            ? `/api/v1/calendar/time-blocks/${event.timeBlockId}`
            : `/api/v1/calendar/events/${event.id}`,
          {
            method: "DELETE",
            headers: { "content-type": "application/json" },
            ...(event.timeBlockId ? {} : { body: JSON.stringify({ expectedEtag: event.etag }) }),
          },
        );
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          toast.error(payload.message ?? "일정을 삭제하지 못했습니다.");
          return;
        }
        toast.success(event.timeBlockId ? "시간 블록을 해제했습니다." : "일정을 삭제했습니다.");
        setOpen(false);
        router.refresh();
      } catch {
        toast.error("네트워크 연결을 확인한 뒤 다시 시도해주세요.");
      }
    });
  }

  return (
    <>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogTrigger asChild>
          {trigger ?? <Button disabled={!event && writable.length === 0}><Plus />일정</Button>}
        </DialogTrigger>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <form onSubmit={submit} className="space-y-5">
            <DialogHeader>
              <div className="flex items-center gap-2"><DialogTitle>{event ? "일정 상세" : "새 일정"}</DialogTitle>{event && <Badge variant="outline">{event.calendarName}</Badge>}</div>
              <DialogDescription>{event?.timeBlockId ? "Life OS 작업 시간 블록입니다. 시간 변경과 해제가 Google에 함께 반영됩니다." : event ? "권한이 있는 일정만 수정하거나 삭제할 수 있습니다." : "대상 Google 캘린더를 명시해 저장합니다."}</DialogDescription>
            </DialogHeader>
            {event && event.syncState !== "synced" && <div className="rounded-lg bg-muted p-3 text-xs">동기화 상태: <b>{event.syncState}</b>{event.timeBlockSyncError ? ` · ${event.timeBlockSyncError}` : ""}</div>}
            {event && <EventAttendanceDetails event={event} hangoutLink={hangoutLink} />}
            <Field label="제목" id={`event-summary-${event?.id ?? "new"}`}><Input id={`event-summary-${event?.id ?? "new"}`} name="summary" required maxLength={1024} autoFocus defaultValue={event?.title} disabled={!canEdit} /></Field>
            {!event && <Field label="캘린더" id="event-calendar"><Select name="calendarId" defaultValue={family?.id ?? writable[0]?.id}><SelectTrigger id="event-calendar" className="w-full"><SelectValue /></SelectTrigger><SelectContent>{writable.map((calendar) => <SelectItem key={calendar.id} value={calendar.id}>{calendar.kind === "family" ? "👪 " : ""}{calendar.name}</SelectItem>)}</SelectContent></Select></Field>}
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={allDay} onCheckedChange={(checked) => setAllDay(checked === true)} disabled={!canEdit || Boolean(event?.timeBlockId)} />종일 일정</label>
            <div className="grid grid-cols-2 gap-3">
              <Field label="시작" id="event-start"><Input id="event-start" name="startsAt" type={allDay ? "date" : "datetime-local"} required defaultValue={allDay ? defaults.startDate : defaults.startDateTime} disabled={!canEdit} /></Field>
              <Field label={allDay ? "종료(다음날)" : "종료"} id="event-end"><Input id="event-end" name="endsAt" type={allDay ? "date" : "datetime-local"} required defaultValue={allDay ? defaults.endDate : defaults.endDateTime} disabled={!canEdit} /></Field>
            </div>
            <Field label="장소" id="event-location"><Input id="event-location" name="location" maxLength={1024} defaultValue={event?.location ?? ""} disabled={!canEdit || Boolean(event?.timeBlockId)} /></Field>
            <Field label="메모" id="event-description"><Textarea id="event-description" name="description" maxLength={8192} defaultValue={event?.description ?? ""} disabled={!canEdit || Boolean(event?.timeBlockId)} /></Field>
            <DialogFooter className="items-center sm:justify-between">
              <div className="flex gap-2">
                {event && canEdit && <AlertDialog><AlertDialogTrigger asChild><Button type="button" variant="destructive"><Trash2 />{event.timeBlockId ? "블록 해제" : "삭제"}</Button></AlertDialogTrigger><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{event.timeBlockId ? "시간 블록을 해제할까요?" : "일정을 삭제할까요?"}</AlertDialogTitle><AlertDialogDescription>Google Calendar에도 같은 변경이 반영되며 실패 시 재시도 대기열에서 확인할 수 있습니다.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>취소</AlertDialogCancel><AlertDialogAction variant="destructive" onClick={remove}>확인</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>}
                {htmlLink && <Button type="button" variant="outline" asChild><a href={htmlLink} target="_blank" rel="noreferrer">Google <ExternalLink /></a></Button>}
              </div>
              {canEdit && <Button type="submit" disabled={pending}>{pending ? <Loader2 className="animate-spin" /> : event ? <Pencil /> : <Plus />}{event ? "변경 저장" : "Google에 저장"}</Button>}
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <AlertDialog open={Boolean(forcePayload)} onOpenChange={(next) => !next && setForcePayload(null)}>
        <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>가족 일정과 겹칩니다</AlertDialogTitle><AlertDialogDescription>겹치는 가족 일정을 확인했습니다. 그래도 이 시간으로 이동할까요?</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>취소</AlertDialogCancel><AlertDialogAction onClick={() => forcePayload && mutate(forcePayload, true)}>그래도 변경</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function EventAttendanceDetails({
  event,
  hangoutLink,
}: {
  event: CalendarDisplayEvent;
  hangoutLink: string | null;
}) {
  const attendees = event.attendees ?? [];
  const hasAttendanceDetails = Boolean(
    hangoutLink ||
    event.selfResponseStatus ||
    attendees.length > 0 ||
    !event.busy,
  );
  if (!hasAttendanceDetails) return null;

  return (
    <section className="space-y-3 rounded-lg border bg-muted/20 p-3" aria-label="회의 및 참석 정보">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-medium">
          <Users className="size-4" />
          회의 및 참석 정보
        </div>
        <div className="flex flex-wrap gap-1.5">
          {event.selfResponseStatus && (
            <Badge variant={responseBadgeVariant(event.selfResponseStatus)}>
              내 응답 · {responseStatusLabel(event.selfResponseStatus)}
            </Badge>
          )}
          <Badge variant="outline">
            {event.busy ? "바쁨으로 표시" : "한가함으로 표시"}
          </Badge>
        </div>
      </div>
      {hangoutLink && (
        <Button type="button" className="w-full" asChild>
          <a href={hangoutLink} target="_blank" rel="noreferrer">
            <Video />
            Google Meet 참여
            <ExternalLink />
          </a>
        </Button>
      )}
      {attendees.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">참석자 {attendees.length}명</p>
          <div className="max-h-40 divide-y overflow-y-auto rounded-md border bg-background px-3">
            {attendees.map((attendee, index) => (
              <div
                key={`${attendee.email ?? attendee.displayName ?? "attendee"}-${index}`}
                className="flex items-center gap-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {attendee.displayName || attendee.email || "이름 없는 참석자"}
                    {attendee.self ? " (나)" : ""}
                  </p>
                  {attendee.displayName && attendee.email && (
                    <p className="truncate text-xs text-muted-foreground">{attendee.email}</p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {attendee.organizer && <Badge variant="outline">주최자</Badge>}
                  {attendee.responseStatus && (
                    <Badge variant={responseBadgeVariant(attendee.responseStatus)}>
                      {responseStatusLabel(attendee.responseStatus)}
                    </Badge>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function Field({ label, id, children }: { label: string; id: string; children: ReactNode }) {
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label>{children}</div>;
}

function responseStatusLabel(status: string) {
  switch (status) {
    case "accepted":
      return "참석";
    case "declined":
      return "불참";
    case "tentative":
      return "미정";
    case "needsAction":
      return "응답 필요";
    default:
      return "상태 미확인";
  }
}

function responseBadgeVariant(status: string): "secondary" | "destructive" | "outline" {
  if (status === "accepted") return "secondary";
  if (status === "declined") return "destructive";
  return "outline";
}

function safeExternalUrl(value: string | null | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function readRange(data: FormData, allDay: boolean, timeZone: string) {
  const start = String(data.get("startsAt") ?? "");
  const end = String(data.get("endsAt") ?? "");
  if (!start || !end) return null;
  const startsAt = allDay ? zonedDateTimeToUtc(start, "00:00:00", timeZone) : localInputToUtc(start, timeZone);
  const endsAt = allDay ? zonedDateTimeToUtc(end, "00:00:00", timeZone) : localInputToUtc(end, timeZone);
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || endsAt <= startsAt) return null;
  return { startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() };
}

function localInputToUtc(value: string, timeZone: string) {
  const [date, time = "00:00"] = value.split("T");
  return zonedDateTimeToUtc(date, `${time}:00`, timeZone);
}

function eventDefaults(event: CalendarDisplayEvent, timeZone: string) {
  const startDate = event.startDate ?? zonedValue(event.startsAt, timeZone, false).slice(0, 10);
  const candidateEndDate = event.endDate ?? zonedValue(event.endsAt, timeZone, false).slice(0, 10);
  return {
    startDate,
    endDate: candidateEndDate > startDate ? candidateEndDate : nextDateKey(startDate),
    startDateTime: zonedValue(event.startsAt, timeZone, true),
    endDateTime: zonedValue(event.endsAt, timeZone, true),
  };
}

function createDefaults(timeZone: string) {
  const start = new Date(Math.ceil(Date.now() / 3_600_000) * 3_600_000);
  const end = new Date(start.getTime() + 60 * 60_000);
  const startDate = zonedValue(start.toISOString(), timeZone, false).slice(0, 10);
  return {
    startDate,
    endDate: nextDateKey(startDate),
    startDateTime: zonedValue(start.toISOString(), timeZone, true),
    endDateTime: zonedValue(end.toISOString(), timeZone, true),
  };
}

function zonedValue(value: string, timeZone: string, includeTime: boolean) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(value)).filter((part) => part.type !== "literal").map((part) => [part.type, part.value]),
  );
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  return includeTime ? `${date}T${parts.hour}:${parts.minute}` : date;
}

function nextDateKey(date: string) {
  const next = new Date(`${date}T12:00:00.000Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}
