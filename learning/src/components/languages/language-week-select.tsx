"use client";

import { useRouter } from "next/navigation";
import { useId } from "react";

import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { LanguageId, LanguagePhase } from "@learning/lib/languages/types";

export type LanguageWeekOption = { week: number; title: string; phase: LanguagePhase };

export function LanguageWeekSelect({ courseId, currentWeek, weeks, phases }: {
  courseId: LanguageId;
  currentWeek: number;
  weeks: LanguageWeekOption[];
  phases: { id: LanguagePhase; title: string }[];
}) {
  const router = useRouter();
  const id = useId();

  return (
    <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
      <Label htmlFor={id} className="shrink-0">주차 바로 가기</Label>
      <Select value={String(currentWeek)} onValueChange={(value) => router.push(`/learning/languages/${courseId}/${value}`)}>
        <SelectTrigger id={id} className="w-full min-w-0 sm:max-w-sm">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {phases.map((phase) => (
            <SelectGroup key={phase.id}>
              <SelectLabel>{phase.title}</SelectLabel>
              {weeks.filter((week) => week.phase === phase.id).map((week) => (
                <SelectItem key={week.week} value={String(week.week)}>{week.week}주차 · {week.title}</SelectItem>
              ))}
            </SelectGroup>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
