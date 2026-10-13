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
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Textarea } from "@/components/ui/textarea";
import { TimePicker } from "@/components/ui/time-picker";
import {
  ClientRequestError,
  getClientRequestMessage,
  requestJson,
  requestJsonResponse,
} from "@/lib/client-request";
import { zonedDateTimeToUtc } from "@/lib/time-zone";
import type { CalendarDisplayEvent } from "@/modules/calendar/types";

type CalendarOption = { id: string; name: string; kind: string; accessRole: string };
type TimedRange = { startDate: string; startTime: string; endDate: string; endTime: string };

export function CalendarEventDialog({
  calendars = [],
  event,
  trigger,
  timeZone = "Asia/Seoul",
  initialOpen = false,
}: {
  calendars?: CalendarOption[];
  event?: CalendarDisplayEvent;
  trigger?: ReactNode;
  timeZone?: string;
  initialOpen?: boolean;
}) {
  const writable = calendars.filter(
    (calendar) => calendar.accessRole === "writer" || calendar.accessRole === "owner",
  );
  const family = writable.find((calendar) => calendar.kind === "family");
  const canEdit = !event || event.editable;
  const effectiveTimeZone = event?.timeZone ?? timeZone;
  const hangoutLink = safeExternalUrl(event?.hangoutLink);
  const htmlLink = safeExternalUrl(event?.htmlLink);
  const defaults = event
    ? eventDefaults(event, effectiveTimeZone)
    : createDefaults(effectiveTimeZone);
  const [open, setOpen] = useState(initialOpen);
  const [allDay, setAllDay] = useState(event?.allDay ?? false);
  const [multiDay, setMultiDay] = useState(() => isMultiDayEvent(event, effectiveTimeZone));
  const [allDayStartDate, setAllDayStartDate] = useState(defaults.startDate);
  const [allDayEndDate, setAllDayEndDate] = useState(defaults.allDayEndDate);
  const [timedRange, setTimedRange] = useState<TimedRange>(defaults);
  const [forcePayload, setForcePayload] = useState<Record<string, unknown> | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      setAllDay(event?.allDay ?? false);
      setMultiDay(isMultiDayEvent(event, effectiveTimeZone));
      setAllDayStartDate(defaults.startDate);
      setAllDayEndDate(defaults.allDayEndDate);
      setTimedRange(defaults);
    }
    if (!next) setForcePayload(null);
  }

  function changeTimedStart(change: Partial<Pick<TimedRange, "startDate" | "startTime">>) {
    setTimedRange((current) => {
      const next = { ...current, ...change };
      const startsAt = localInputToUtc(next.startDate, next.startTime, effectiveTimeZone);
      const endsAt = localInputToUtc(next.endDate, next.endTime, effectiveTimeZone);
      if (endsAt > startsAt) return next;

      let candidate = startsAt;
      let end: string;
      do {
        candidate = new Date(candidate.getTime() + 60 * 60_000);
        end = zonedValue(candidate.toISOString(), effectiveTimeZone, true);
        // Repeated DST hours lose their offset in the pickers; verify the saved value too.
      } while (localInputToUtc(end.slice(0, 10), end.slice(11, 16), effectiveTimeZone) <= startsAt);
      return { ...next, endDate: end.slice(0, 10), endTime: end.slice(11, 16) };
    });
  }

  function submit(formEvent: React.FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    const data = new FormData(formEvent.currentTarget);
    const range = readRange(data, allDay, multiDay, effectiveTimeZone);
    if (!range) {
      toast.error(allDay ? "일정 날짜를 확인해주세요." : "시작과 종료 날짜·시간을 확인해주세요.");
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
        const { status } = await requestJsonResponse(target, {
          method: event ? "PATCH" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...payload, ...(event?.timeBlockId ? { force } : {}) }),
        }, "일정을 저장하지 못했습니다.");
        toast.success(
          status === 202
            ? "Google 동기화 대기열에 반영했습니다."
            : event
              ? "일정을 수정했습니다."
              : "일정을 만들었습니다.",
        );
        setOpen(false);
        setForcePayload(null);
        router.refresh();
      } catch (error) {
        if (
          error instanceof ClientRequestError
          && error.status === 409
          && error.code === "FAMILY_SCHEDULE_CONFLICT"
        ) {
          setForcePayload(payload);
          return;
        }
        toast.error(getClientRequestMessage(error, "일정을 저장하지 못했습니다."));
      }
    });
  }

  function remove() {
    if (!event) return;
    startTransition(async () => {
      try {
        await requestJson(
          event.timeBlockId
            ? `/api/v1/calendar/time-blocks/${event.timeBlockId}`
            : `/api/v1/calendar/events/${event.id}`,
          {
            method: "DELETE",
            headers: { "content-type": "application/json" },
            ...(event.timeBlockId ? {} : { body: JSON.stringify({ expectedEtag: event.etag }) }),
          },
          "일정을 삭제하지 못했습니다.",
        );
        toast.success(event.timeBlockId ? "시간 블록을 해제했습니다." : "일정을 삭제했습니다.");
        setOpen(false);
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "일정을 삭제하지 못했습니다."));
      }
    });
  }

  return (
    <>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        {trigger !== null && <DialogTrigger asChild>
          {trigger ?? <Button disabled={!event && writable.length === 0}><Plus />일정</Button>}
        </DialogTrigger>}
        <DialogContent preventOutsideDismiss className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <form onSubmit={submit} className="min-w-0 space-y-5">
            <DialogHeader>
              <div className="flex items-center gap-2"><DialogTitle>{event ? "일정 상세" : "새 일정"}</DialogTitle>{event && <Badge variant="outline">{event.calendarName}</Badge>}</div>
              <DialogDescription>{event?.timeBlockId ? "Life OS 작업 시간 블록입니다. 시간 변경과 해제가 Google에 함께 반영됩니다." : event ? "권한이 있는 일정만 수정하거나 삭제할 수 있습니다." : "대상 Google 캘린더를 명시해 저장합니다."}</DialogDescription>
            </DialogHeader>
            {event && event.syncState !== "synced" && <div className="rounded-lg bg-muted p-3 text-xs">동기화 상태: <b>{event.syncState}</b>{event.timeBlockSyncError ? ` · ${event.timeBlockSyncError}` : ""}</div>}
            {event && <EventAttendanceDetails event={event} hangoutLink={hangoutLink} />}
            <Field label="제목" id={`event-summary-${event?.id ?? "new"}`}><Input id={`event-summary-${event?.id ?? "new"}`} name="summary" required maxLength={1024} autoFocus defaultValue={event?.title} disabled={!canEdit} /></Field>
            {!event && <Field label="캘린더" id="event-calendar"><SearchableSelect id="event-calendar" name="calendarId" defaultValue={family?.id ?? writable[0]?.id} searchPlaceholder="캘린더 검색" emptyMessage="검색된 캘린더가 없습니다." options={writable.map((calendar) => ({ value: calendar.id, label: `${calendar.kind === "family" ? "👪 " : ""}${calendar.name}` }))} /></Field>}
            <label className="flex min-h-10 items-center gap-2 text-sm">
              <Checkbox
                checked={allDay}
                onCheckedChange={(checked) => {
                  const nextAllDay = checked === true;
                  setAllDay(nextAllDay);
                  setMultiDay(nextAllDay && defaults.allDayEndDate > defaults.startDate);
                  if (nextAllDay) {
                    setAllDayStartDate(defaults.startDate);
                    setAllDayEndDate(defaults.allDayEndDate);
                  }
                }}
                disabled={!canEdit || Boolean(event?.timeBlockId)}
              />
              종일 일정
            </label>
            {allDay ? (
              <div className="space-y-3 rounded-xl bg-muted/50 p-3">
                <label className="flex min-h-10 items-center gap-2 text-sm">
                  <Checkbox
                    checked={multiDay}
                    onCheckedChange={(checked) => {
                      const nextMultiDay = checked === true;
                      setMultiDay(nextMultiDay);
                      if (nextMultiDay && allDayEndDate < allDayStartDate) {
                        setAllDayEndDate(allDayStartDate);
                      }
                    }}
                    disabled={!canEdit}
                  />
                  여러 날 일정
                </label>
                <div className={multiDay ? "grid gap-3 sm:grid-cols-2" : "grid gap-3"}>
                  <Field label={multiDay ? "시작일" : "날짜"} id="event-start-date">
                    <DatePicker
                      id="event-start-date"
                      name="startDate"
                      ariaLabel={multiDay ? "종일 일정 시작일" : "종일 일정 날짜"}
                      required
                      value={allDayStartDate}
                      onValueChange={(value) => {
                        setAllDayStartDate(value);
                        setAllDayEndDate((current) => current < value ? value : current);
                      }}
                      disabled={!canEdit}
                    />
                  </Field>
                  {multiDay && (
                    <Field label="마지막 날" id="event-end-date">
                      <DatePicker
                        id="event-end-date"
                        name="endDate"
                        ariaLabel="종일 일정 마지막 날"
                        required
                        value={allDayEndDate}
                        minValue={allDayStartDate}
                        onValueChange={setAllDayEndDate}
                        disabled={!canEdit}
                      />
                    </Field>
                  )}
                </div>
                <p className="text-xs leading-5 text-muted-foreground">
                  {multiDay
                    ? "마지막 날까지 일정에 포함됩니다. 같은 날을 골라도 하루 일정으로 저장됩니다."
                    : "하루 종일 일정은 날짜 하나만 선택하면 됩니다."}
                </p>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <DateTimeFields
                  legend="시작"
                  dateId="event-start-date"
                  dateName="startDate"
                  dateValue={timedRange.startDate}
                  onDateChange={(startDate) => changeTimedStart({ startDate })}
                  timeId="event-start-time"
                  timeName="startTime"
                  timeValue={timedRange.startTime}
                  onTimeChange={(startTime) => changeTimedStart({ startTime })}
                  disabled={!canEdit}
                />
                <DateTimeFields
                  legend="종료"
                  dateId="event-end-date"
                  dateName="endDate"
                  dateValue={timedRange.endDate}
                  minDateValue={timedRange.startDate}
                  onDateChange={(endDate) => setTimedRange((current) => ({ ...current, endDate }))}
                  timeId="event-end-time"
                  timeName="endTime"
                  timeValue={timedRange.endTime}
                  onTimeChange={(endTime) => setTimedRange((current) => ({ ...current, endTime }))}
                  disabled={!canEdit}
                />
              </div>
            )}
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
    <section className="space-y-3 rounded-lg bg-muted/50 p-3" aria-label="회의 및 참석 정보">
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
          <div className="max-h-40 divide-y overflow-y-auto rounded-md bg-background px-3">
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

function DateTimeFields({
  legend,
  dateId,
  dateName,
  dateValue,
  minDateValue,
  onDateChange,
  timeId,
  timeName,
  timeValue,
  onTimeChange,
  disabled,
}: {
  legend: "시작" | "종료";
  dateId: string;
  dateName: string;
  dateValue: string;
  minDateValue?: string;
  onDateChange: (value: string) => void;
  timeId: string;
  timeName: string;
  timeValue: string;
  onTimeChange: (value: string) => void;
  disabled: boolean;
}) {
  return (
    // A floated legend flows inside the fill; a rendered one would straddle its top edge.
    <fieldset className="rounded-xl bg-muted/50 p-3">
      <legend className="float-left mb-3 w-full text-sm font-medium">{legend}</legend>
      <div className="clear-both space-y-3">
        <Field label="날짜" id={dateId}>
          <DatePicker
            id={dateId}
            name={dateName}
            ariaLabel={`${legend} 날짜`}
            required
            value={dateValue}
            minValue={minDateValue}
            onValueChange={onDateChange}
            disabled={disabled}
          />
        </Field>
        <Field label="시간" id={timeId}>
          <TimePicker
            id={timeId}
            name={timeName}
            ariaLabel={`${legend} 시간`}
            required
            value={timeValue}
            onValueChange={onTimeChange}
            minuteStep={1}
            disabled={disabled}
          />
        </Field>
      </div>
    </fieldset>
  );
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

function readRange(data: FormData, allDay: boolean, multiDay: boolean, timeZone: string) {
  const startDate = String(data.get("startDate") ?? "");
  if (!startDate) return null;

  if (allDay) {
    const lastDate = multiDay ? String(data.get("endDate") ?? "") : startDate;
    if (!lastDate || lastDate < startDate) return null;
    const startsAt = zonedDateTimeToUtc(startDate, "00:00:00", timeZone);
    const endsAt = zonedDateTimeToUtc(nextDateKey(lastDate), "00:00:00", timeZone);
    if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) return null;
    return { startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() };
  }

  const endDate = String(data.get("endDate") ?? "");
  const startTime = String(data.get("startTime") ?? "");
  const endTime = String(data.get("endTime") ?? "");
  if (!endDate || !startTime || !endTime) return null;
  const startsAt = localInputToUtc(startDate, startTime, timeZone);
  const endsAt = localInputToUtc(endDate, endTime, timeZone);
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || endsAt <= startsAt) return null;
  return { startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() };
}

function localInputToUtc(date: string, time: string, timeZone: string) {
  return zonedDateTimeToUtc(date, `${time}:00`, timeZone);
}

function eventDefaults(event: CalendarDisplayEvent, timeZone: string) {
  const startDateTime = zonedValue(event.startsAt, timeZone, true);
  const endDateTime = zonedValue(event.endsAt, timeZone, true);
  const startDate = event.startDate ?? startDateTime.slice(0, 10);
  const endDate = event.endDate ?? endDateTime.slice(0, 10);
  const exclusiveAllDayEndDate = event.allDay ? endDate : nextDateKey(endDate);
  return {
    startDate,
    endDate,
    allDayEndDate: inclusiveAllDayEndDate(startDate, exclusiveAllDayEndDate),
    startTime: startDateTime.slice(11, 16),
    endTime: endDateTime.slice(11, 16),
  };
}

function createDefaults(timeZone: string) {
  const start = new Date(Math.ceil(Date.now() / 3_600_000) * 3_600_000);
  const end = new Date(start.getTime() + 60 * 60_000);
  const startDate = zonedValue(start.toISOString(), timeZone, false).slice(0, 10);
  return {
    startDate,
    endDate: zonedValue(end.toISOString(), timeZone, false).slice(0, 10),
    allDayEndDate: startDate,
    startTime: zonedValue(start.toISOString(), timeZone, true).slice(11, 16),
    endTime: zonedValue(end.toISOString(), timeZone, true).slice(11, 16),
  };
}

function isMultiDayEvent(event: CalendarDisplayEvent | undefined, timeZone: string) {
  if (!event?.allDay) return false;
  const defaults = eventDefaults(event, timeZone);
  return defaults.allDayEndDate > defaults.startDate;
}

function inclusiveAllDayEndDate(startDate: string, exclusiveEndDate: string) {
  if (exclusiveEndDate <= startDate) return startDate;
  return previousDateKey(exclusiveEndDate);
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

function previousDateKey(date: string) {
  const previous = new Date(`${date}T12:00:00.000Z`);
  previous.setUTCDate(previous.getUTCDate() - 1);
  return previous.toISOString().slice(0, 10);
}
