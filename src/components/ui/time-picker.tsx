"use client";

import { Clock3 } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

export type TimePickerProps = {
  id?: string;
  name?: string;
  value?: string | null;
  defaultValue?: string | null;
  minValue?: string;
  maxValue?: string;
  minuteStep?: number;
  onValueChange?: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  disabled?: boolean;
  required?: boolean;
};

export function TimePicker({
  id,
  name,
  value,
  defaultValue,
  minValue = "00:00",
  maxValue = "23:59",
  minuteStep = 5,
  onValueChange,
  placeholder = "시간 선택",
  ariaLabel,
  className,
  disabled = false,
  required = false,
}: TimePickerProps) {
  const pickerId = useId();
  const baseLabel = ariaLabel ?? "시간";
  const allowedTimes = useMemo(
    () => createTimeOptions(minValue, maxValue, minuteStep),
    [maxValue, minValue, minuteStep],
  );
  const allowedTimeSet = useMemo(() => new Set(allowedTimes), [allowedTimes]);
  const controlled = value !== undefined;
  const initialValue = normalizeTimeValue(defaultValue, allowedTimeSet);
  const [internalValue, setInternalValue] = useState(initialValue);
  const currentValue = controlled
    ? normalizeTimeValue(value, allowedTimeSet)
    : normalizeTimeValue(internalValue, allowedTimeSet);
  const [draftValue, setDraftValue] = useState(currentValue || allowedTimes[0] || "");
  const [open, setOpen] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const formInputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const hourOptions = useMemo(
    () => Array.from(new Set(allowedTimes.map((time) => time.slice(0, 2)))),
    [allowedTimes],
  );
  const draftHour = draftValue.slice(0, 2);
  const draftMinute = draftValue.slice(3, 5);
  const minuteOptions = allowedTimes
    .filter((time) => time.startsWith(`${draftHour}:`))
    .map((time) => time.slice(3, 5));

  useEffect(() => {
    if (controlled) return;
    const form = formInputRef.current?.form;
    if (!form) return;

    function resetValue() {
      setInternalValue(initialValue);
    }

    form.addEventListener("reset", resetValue);
    return () => form.removeEventListener("reset", resetValue);
  }, [controlled, initialValue]);

  function changeValue(nextValue: string) {
    if (!controlled) setInternalValue(nextValue);
    setInvalid(false);
    onValueChange?.(nextValue);
  }

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) setDraftValue(currentValue || allowedTimes[0] || "");
    setOpen(nextOpen);
  }

  function changeHour(nextHour: string) {
    const nextMinutes = allowedTimes
      .filter((time) => time.startsWith(`${nextHour}:`))
      .map((time) => time.slice(3, 5));
    const nextMinute = nextMinutes.includes(draftMinute) ? draftMinute : nextMinutes[0];
    if (nextMinute) setDraftValue(`${nextHour}:${nextMinute}`);
  }

  function applyValue() {
    if (!allowedTimeSet.has(draftValue)) return;
    changeValue(draftValue);
    setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <input
        ref={formInputRef}
        type={required ? "text" : "hidden"}
        name={name}
        value={currentValue}
        disabled={disabled}
        required={required}
        tabIndex={required ? -1 : undefined}
        aria-hidden={required || undefined}
        className={required ? "sr-only" : undefined}
        onChange={() => undefined}
        onInvalid={(event) => {
          event.preventDefault();
          setInvalid(true);
          triggerRef.current?.focus();
          setOpen(true);
        }}
      />
      <PopoverTrigger asChild>
        <Button
          ref={triggerRef}
          id={id}
          type="button"
          variant="outline"
          disabled={disabled || allowedTimes.length === 0}
          aria-label={ariaLabel}
          aria-required={required}
          aria-invalid={invalid && required && !currentValue ? true : undefined}
          aria-expanded={open}
          className={cn(
            "flex w-full justify-between gap-2 px-2.5 font-normal",
            !currentValue && "text-muted-foreground",
            className,
          )}
        >
          <span className="truncate tabular-nums">
            {currentValue ? formatTimeLabel(currentValue) : placeholder}
          </span>
          <Clock3 className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        role="dialog"
        aria-label={`${baseLabel} 선택`}
        data-time-picker-content
        className="z-[80] w-[min(20rem,calc(100vw-2rem))] gap-3 rounded-2xl bg-popover p-3 shadow-2xl ring-border/70"
      >
        <div>
          <p className="font-medium">시간 선택</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {minuteStep}분 단위로 선택할 수 있습니다.
          </p>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2">
          <div className="space-y-1.5">
            <Label htmlFor={`${pickerId}-hour`} className="text-xs">시</Label>
            <Select value={draftHour || undefined} onValueChange={changeHour}>
              <SelectTrigger
                id={`${pickerId}-hour`}
                aria-label={`${baseLabel} 시`}
                className="w-full"
              >
                <SelectValue placeholder="시" />
              </SelectTrigger>
              <SelectContent position="popper" className="z-[90]">
                {hourOptions.map((hour) => (
                  <SelectItem key={hour} value={hour}>
                    {formatHourLabel(Number(hour))}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <span className="pb-2 text-muted-foreground" aria-hidden>:</span>
          <div className="space-y-1.5">
            <Label htmlFor={`${pickerId}-minute`} className="text-xs">분</Label>
            <Select
              value={draftMinute || undefined}
              onValueChange={(nextMinute) => setDraftValue(`${draftHour}:${nextMinute}`)}
            >
              <SelectTrigger
                id={`${pickerId}-minute`}
                aria-label={`${baseLabel} 분`}
                className="w-full"
              >
                <SelectValue placeholder="분" />
              </SelectTrigger>
              <SelectContent position="popper" className="z-[90]">
                {minuteOptions.map((minute) => (
                  <SelectItem key={minute} value={minute}>{minute}분</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t pt-2">
          <span className="text-xs text-muted-foreground tabular-nums" aria-live="polite">
            {draftValue ? formatTimeLabel(draftValue) : "선택 가능한 시간이 없습니다."}
          </span>
          <div className="flex items-center gap-1">
            {!required ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`${baseLabel} 지우기`}
                disabled={!currentValue}
                onClick={() => {
                  changeValue("");
                  setOpen(false);
                }}
              >
                지우기
              </Button>
            ) : null}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              aria-label={`${baseLabel} 적용`}
              disabled={!allowedTimeSet.has(draftValue)}
              onClick={applyValue}
            >
              적용
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function createTimeOptions(minValue: string, maxValue: string, minuteStep: number) {
  const minimum = parseTimeValue(minValue);
  const maximum = parseTimeValue(maxValue);
  if (
    minimum === null
    || maximum === null
    || minimum > maximum
    || !Number.isInteger(minuteStep)
    || minuteStep < 1
  ) {
    return [];
  }

  const times: string[] = [];
  for (let minute = minimum; minute <= maximum; minute += minuteStep) {
    times.push(timeValueFromMinute(minute));
  }
  return times;
}

function normalizeTimeValue(
  value: string | null | undefined,
  allowedTimes: ReadonlySet<string>,
) {
  return value && allowedTimes.has(value) ? value : "";
}

function parseTimeValue(value: string) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function timeValueFromMinute(value: number) {
  const hour = Math.floor(value / 60);
  const minute = value % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function formatHourLabel(hour: number) {
  return `${hour < 12 ? "오전" : "오후"} ${hour % 12 || 12}시`;
}

function formatTimeLabel(value: string) {
  const hour = Number(value.slice(0, 2));
  return `${hour < 12 ? "오전" : "오후"} ${hour % 12 || 12}:${value.slice(3, 5)}`;
}
