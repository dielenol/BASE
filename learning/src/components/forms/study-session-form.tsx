"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { Clock3 } from "lucide-react";
import { useActionState } from "react";

import { ActionMessage } from "@learning/components/forms/action-message";
import { SubmitButton } from "@learning/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { logStudySessionAction } from "@learning/lib/actions/learning";
import { initialActionState } from "@learning/lib/actions/action-state";

export function StudySessionForm() {
  const [state, action] = useActionState(
    logStudySessionAction,
    initialActionState,
  );

  return (
    <form action={action} className="space-y-4">
      <div className="grid grid-cols-[1fr_1.3fr] gap-3">
        <div className="space-y-2">
          <Label htmlFor="durationMinutes">학습 시간</Label>
          <div className="relative">
            <Clock3 className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="durationMinutes"
              name="durationMinutes"
              min={1}
              max={720}
              type="number"
              defaultValue={45}
              className="pl-9"
              required
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="activityType">활동</Label>
          <Select name="activityType" defaultValue="theory">
            <SelectTrigger id="activityType" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="theory">이론</SelectItem>
              <SelectItem value="practice">독립 실습</SelectItem>
              <SelectItem value="project">앱 구현</SelectItem>
              <SelectItem value="review">테스트·회고</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="note">한 줄 기록</Label>
        <Input
          id="note"
          name="note"
          placeholder="오늘 무엇을 이해했나요?"
          maxLength={1000}
        />
      </div>
      <ActionMessage state={state} />
      <SubmitButton className="w-full" pendingLabel="기록 중">
        학습 시간 기록
      </SubmitButton>
    </form>
  );
}
