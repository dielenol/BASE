"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const TASK_DURATION_PRESETS = [15, 30, 45, 60, 90] as const;

export function TaskDurationPicker({
  value,
  onValueChange,
  id,
}: {
  value: number | null;
  onValueChange: (value: number | null) => void;
  id: string;
}) {
  const custom = value !== null && !TASK_DURATION_PRESETS.includes(
    value as (typeof TASK_DURATION_PRESETS)[number],
  );

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>배치 시간</Label>
      <div className="flex flex-wrap gap-2" role="group" aria-label="배치 시간 빠른 선택">
        {TASK_DURATION_PRESETS.map((minutes) => (
          <Button
            key={minutes}
            type="button"
            size="sm"
            variant={value === minutes ? "default" : "outline"}
            aria-pressed={value === minutes}
            onClick={() => onValueChange(minutes)}
          >
            {minutes}분
          </Button>
        ))}
      </div>
      <Input
        id={id}
        type="number"
        min="5"
        max="1440"
        step="5"
        value={custom ? value : ""}
        placeholder="직접 입력"
        aria-label="직접 배치 시간(분)"
        onChange={(event) => {
          const minutes = Number(event.target.value);
          onValueChange(Number.isFinite(minutes) && minutes > 0 ? minutes : null);
        }}
      />
      {value === null && <p className="text-xs text-muted-foreground">시간을 선택해야 일정에 배치할 수 있습니다.</p>}
    </div>
  );
}
