"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { TimePicker } from "@/components/ui/time-picker";
import { requestJson } from "@/lib/client-request";

export function DayWindowSettings({ start, end }: { start: string; end: string }) {
  const [dayStartTime, setStart] = useState(start);
  const [dayEndTime, setEnd] = useState(end);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const valid = Boolean(dayStartTime && dayEndTime && dayStartTime < dayEndTime);

  function save() {
    if (!valid) return;
    startTransition(async () => {
      try {
        await requestJson("/api/v1/settings/day-window", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ dayStartTime, dayEndTime }),
        }, "활동 시간을 저장하지 못했습니다.");
        toast.success("Today의 활동 시간을 저장했습니다.");
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "활동 시간을 저장하지 못했습니다.");
      }
    });
  }

  return <div className="space-y-3">
    <div className="flex flex-wrap items-end gap-3">
      <div className="space-y-2"><Label htmlFor="day-start">시작</Label><TimePicker minuteStep={1} id="day-start" ariaLabel="활동 시작 시각" value={dayStartTime} onValueChange={setStart} disabled={pending} /></div>
      <div className="space-y-2"><Label htmlFor="day-end">종료</Label><TimePicker minuteStep={1} id="day-end" ariaLabel="활동 종료 시각" value={dayEndTime} onValueChange={setEnd} disabled={pending} /></div>
      <Button onClick={save} disabled={pending || !valid || (dayStartTime === start && dayEndTime === end)}>저장</Button>
    </div>
    {!valid && <p role="alert" className="text-xs text-destructive">종료는 시작보다 늦게 선택해주세요.</p>}
    <p className="text-xs leading-5 text-muted-foreground">설정한 시간대 안에서 현재 시각 이후의 빈 시간을 추천합니다. 기존 일정은 이동하지 않습니다.</p>
  </div>;
}
