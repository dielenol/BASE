"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { Clock3 } from "lucide-react";
import { useActionState, useId, useState } from "react";

import { ActionMessage } from "@learning/components/forms/action-message";
import { SubmitButton } from "@learning/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DatePicker } from "@/components/ui/date-picker";
import { logStudySessionAction } from "@learning/lib/actions/learning";
import { updateStudySessionAction } from "@learning/lib/actions/study-sessions";
import { initialActionState } from "@learning/lib/actions/action-state";
import { getLearningDate } from "@learning/lib/domain/calendar";
import { studyActivityLabel, studyActivityOptions, type StudyActivityOption } from "@learning/lib/domain/study-activity";
import { usePreservedForm } from "@learning/components/forms/use-preserved-form";

export type StudySessionDefaults = {
  id: string;
  studiedOn: string;
  durationMinutes: number;
  activityType: string;
  note: string | null;
  updatedAt: string;
};

export function StudySessionForm({ today = getLearningDate(), defaults, initialNote, lessonId, defaultDurationMinutes = 45, activityOptions = studyActivityOptions, onSaved }: {
  today?: string;
  defaults?: StudySessionDefaults;
  initialNote?: string;
  /** Links a new log to a language week; ignored when editing an existing record. */
  lessonId?: string;
  defaultDurationMinutes?: number;
  activityOptions?: StudyActivityOption[];
  onSaved?: () => void;
}) {
  const id = useId();
  const formRef = usePreservedForm();
  const [date, setDate] = useState(defaults?.studiedOn ?? today);
  // An existing record may hold an activity the given list no longer offers; keep it selectable.
  const options = defaults && !activityOptions.some((option) => option.value === defaults.activityType)
    ? [...activityOptions, { value: defaults.activityType as StudyActivityOption["value"], label: studyActivityLabel(defaults.activityType) }]
    : activityOptions;
  const [state, action, pending] = useActionState(async (previous: typeof initialActionState, data: FormData) => {
    const result = await (defaults ? updateStudySessionAction : logStudySessionAction)(previous, data);
    if (result.status === "success") onSaved?.();
    return result;
  }, initialActionState);

  return (
    <form ref={formRef} action={action} className="space-y-4">
      {defaults ? <><input type="hidden" name="sessionId" value={defaults.id} /><input type="hidden" name="baseUpdatedAt" value={defaults.updatedAt} /></> : null}
      {!defaults && lessonId ? <input type="hidden" name="lessonId" value={lessonId} /> : null}
      <div className="space-y-2">
        <Label htmlFor={`${id}-studiedOn`}>공부한 날짜</Label>
        <DatePicker id={`${id}-studiedOn`} name="studiedOn" value={date} onValueChange={setDate} todayValue={today} ariaLabel="공부한 날짜" required disabled={pending} />
        <p className="text-xs text-muted-foreground">오늘까지의 실제 학습 시간을 기록하세요.</p>
      </div>
      <div className="grid grid-cols-[1fr_1.3fr] gap-3">
        <div className="space-y-2">
          <Label htmlFor={`${id}-durationMinutes`}>학습 시간</Label>
          <div className="relative">
            <Clock3 className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id={`${id}-durationMinutes`}
              name="durationMinutes"
              min={1}
              max={720}
              type="number"
              defaultValue={defaults?.durationMinutes ?? defaultDurationMinutes}
              readOnly={pending}
              className="pl-9"
              required
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${id}-activityType`}>활동</Label>
          <Select name="activityType" defaultValue={defaults?.activityType ?? options[0].value} disabled={pending}>
            <SelectTrigger id={`${id}-activityType`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-note`}>한 줄 기록</Label>
        <Input
          id={`${id}-note`}
          name="note"
          placeholder="오늘 무엇을 이해했나요?"
          maxLength={1000}
          defaultValue={defaults ? defaults.note ?? "" : initialNote ?? ""}
          readOnly={pending}
        />
      </div>
      <ActionMessage state={state} />
      <SubmitButton className="w-full" pendingLabel="기록 중" disabled={pending}>
        {defaults ? "학습 기록 수정" : "학습 시간 기록"}
      </SubmitButton>
    </form>
  );
}
