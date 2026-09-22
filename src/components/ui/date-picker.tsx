"use client";

import {
  addDays,
  addMonths,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  isToday,
  isValid,
  parseISO,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { ko } from "date-fns/locale";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

type DatePickerProps = {
  id?: string;
  name?: string;
  value?: string | null;
  defaultValue?: string | null;
  minValue?: string;
  todayValue?: string;
  onValueChange?: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  disabled?: boolean;
  required?: boolean;
};

const weekDays = ["일", "월", "화", "수", "목", "금", "토"];
const monthOptions = Array.from({ length: 12 }, (_, index) => ({
  value: String(index),
  label: `${index + 1}월`,
}));

export function DatePicker({
  id,
  name,
  value,
  defaultValue,
  minValue,
  todayValue,
  onValueChange,
  placeholder = "날짜 선택",
  ariaLabel,
  className,
  disabled = false,
  required = false,
}: DatePickerProps) {
  const controlled = value !== undefined;
  const initialValue = normalizeDateValue(defaultValue);
  const [internalValue, setInternalValue] = useState(initialValue);
  const currentValue = controlled ? normalizeDateValue(value) : internalValue;
  const selectedDate = parseDateValue(currentValue);
  const minimumDate = parseDateValue(minValue);
  const minimumDateKey = minimumDate ? format(minimumDate, "yyyy-MM-dd") : null;
  const today = useMemo(() => parseDateValue(todayValue) ?? new Date(), [todayValue]);
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => startOfMonth(selectedDate ?? today));
  const [focusedDate, setFocusedDate] = useState(selectedDate ?? today);
  const hiddenInputRef = useRef<HTMLInputElement>(null);
  const calendarRef = useRef<HTMLDivElement>(null);
  const calendarWeeks = useMemo(() => {
    const firstDay = startOfWeek(startOfMonth(month), { weekStartsOn: 0 });
    return Array.from({ length: 6 }, (_, weekIndex) =>
      Array.from({ length: 7 }, (_, dayIndex) => addDays(firstDay, weekIndex * 7 + dayIndex)),
    );
  }, [month]);
  const yearOptions = useMemo(() => {
    const displayedYear = month.getFullYear();
    const currentYear = today.getFullYear();
    const firstYear = Math.min(currentYear - 100, displayedYear);
    const lastYear = Math.max(currentYear + 100, displayedYear);
    return Array.from({ length: lastYear - firstYear + 1 }, (_, index) => firstYear + index);
  }, [month, today]);

  useEffect(() => {
    if (controlled) return;
    const form = hiddenInputRef.current?.form;
    if (!form) return;

    function resetValue() {
      setInternalValue(initialValue);
    }

    form.addEventListener("reset", resetValue);
    return () => form.removeEventListener("reset", resetValue);
  }, [controlled, initialValue]);

  function changeValue(nextValue: string) {
    if (!controlled) setInternalValue(nextValue);
    onValueChange?.(nextValue);
  }

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) return;
    const candidate = selectedDate ?? today;
    const nextFocus = isBeforeMinimum(candidate) ? minimumDate ?? today : candidate;
    setMonth(startOfMonth(nextFocus));
    setFocusedDate(nextFocus);
  }

  function selectDate(date: Date) {
    if (isBeforeMinimum(date)) return;
    changeValue(format(date, "yyyy-MM-dd"));
    setFocusedDate(date);
    setOpen(false);
  }

  function changeMonth(offset: number) {
    const nextMonth = addMonths(month, offset);
    setMonth(nextMonth);
    setFocusedDate(startOfMonth(nextMonth));
  }

  function changeDisplayedMonth(year: number, monthIndex: number) {
    const nextMonth = new Date(month);
    nextMonth.setFullYear(year, monthIndex, 1);
    setMonth(startOfMonth(nextMonth));
    setFocusedDate(startOfMonth(nextMonth));
  }

  function moveFocus(date: Date) {
    const nextDate = isBeforeMinimum(date) ? minimumDate ?? date : date;
    setFocusedDate(nextDate);
    if (!isSameMonth(nextDate, month)) setMonth(startOfMonth(nextDate));
    requestAnimationFrame(() => {
      calendarRef.current
        ?.querySelector<HTMLButtonElement>(`[data-calendar-date="${format(nextDate, "yyyy-MM-dd")}"]`)
        ?.focus();
    });
  }

  function isBeforeMinimum(date: Date) {
    return minimumDateKey !== null && format(date, "yyyy-MM-dd") < minimumDateKey;
  }

  function handleDayKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, date: Date) {
    const target = {
      ArrowLeft: addDays(date, -1),
      ArrowRight: addDays(date, 1),
      ArrowUp: addDays(date, -7),
      ArrowDown: addDays(date, 7),
      Home: startOfWeek(date, { weekStartsOn: 0 }),
      End: endOfWeek(date, { weekStartsOn: 0 }),
      PageUp: addMonths(date, -1),
      PageDown: addMonths(date, 1),
    }[event.key];

    if (!target) return;
    event.preventDefault();
    moveFocus(target);
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          disabled={disabled}
          aria-label={ariaLabel}
          aria-description={required ? "필수 날짜" : undefined}
          aria-expanded={open}
          className={cn(
            "w-full justify-between gap-2 px-2.5 font-normal",
            !selectedDate && "text-muted-foreground",
            className,
          )}
        >
          <span className="truncate">
            {selectedDate ? format(selectedDate, "yyyy. M. d.", { locale: ko }) : placeholder}
          </span>
          <CalendarDays className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <input ref={hiddenInputRef} type="hidden" name={name} value={currentValue} disabled={disabled} />
      <PopoverContent
        ref={calendarRef}
        align="start"
        aria-label="날짜 선택 달력"
        data-date-picker-calendar
        className="z-[70] w-[min(20rem,calc(100vw-2rem))] gap-3 rounded-2xl bg-popover p-3 shadow-2xl ring-border/70 pointer-coarse:w-[min(22rem,100vw)] pointer-coarse:px-1 pointer-coarse:py-2"
      >
        <div className="flex items-center justify-between">
          <Button type="button" variant="ghost" size="icon-sm" onClick={() => changeMonth(-1)} aria-label="이전 달">
            <ChevronLeft />
          </Button>
          <div className="flex items-center gap-1">
            <Select
              value={String(month.getFullYear())}
              onValueChange={(year) => changeDisplayedMonth(Number(year), month.getMonth())}
            >
              <SelectTrigger size="sm" aria-label="연도 선택" className="w-[5.75rem] border-0 bg-transparent px-2 font-semibold shadow-none hover:bg-muted">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper" className="z-[80] min-w-24">
                {yearOptions.map((year) => (
                  <SelectItem key={year} value={String(year)}>{year}년</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={String(month.getMonth())}
              onValueChange={(monthIndex) => changeDisplayedMonth(month.getFullYear(), Number(monthIndex))}
            >
              <SelectTrigger size="sm" aria-label="월 선택" className="w-[4.25rem] border-0 bg-transparent px-2 font-semibold shadow-none hover:bg-muted">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper" className="z-[80] min-w-20">
                {monthOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="sr-only" aria-live="polite">
              {format(month, "yyyy년 M월", { locale: ko })}
            </span>
          </div>
          <Button type="button" variant="ghost" size="icon-sm" onClick={() => changeMonth(1)} aria-label="다음 달">
            <ChevronRight />
          </Button>
        </div>

        <div className="grid grid-cols-7 text-center" aria-hidden>
          {weekDays.map((day, index) => (
            <span
              key={day}
              className={cn(
                "py-1 text-[11px] font-medium text-muted-foreground",
                index === 0 && "text-destructive/80",
              )}
            >
              {day}
            </span>
          ))}
        </div>

        <div className="grid gap-y-1" role="grid" aria-label={format(month, "yyyy년 M월", { locale: ko })}>
          {calendarWeeks.map((week) => (
            <div key={week[0].toISOString()} className="grid grid-cols-7" role="row">
              {week.map((date) => {
                const selected = selectedDate ? isSameDay(date, selectedDate) : false;
                const outsideMonth = !isSameMonth(date, month);
                const beforeMinimum = isBeforeMinimum(date);
                return (
                  <div key={date.toISOString()} role="gridcell" aria-selected={selected}>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      data-calendar-date={format(date, "yyyy-MM-dd")}
                      data-selected={selected || undefined}
                      aria-label={`${format(date, "yyyy년 M월 d일", { locale: ko })} 선택`}
                      aria-current={isToday(date) ? "date" : undefined}
                      tabIndex={isSameDay(date, focusedDate) ? 0 : -1}
                      disabled={beforeMinimum}
                      onClick={() => selectDate(date)}
                      onFocus={() => setFocusedDate(date)}
                      onKeyDown={(event) => handleDayKeyDown(event, date)}
                      className={cn(
                        "mx-auto size-9 rounded-xl text-sm font-normal tabular-nums",
                        outsideMonth && "text-muted-foreground/40",
                        beforeMinimum && "text-muted-foreground/30 line-through",
                        isToday(date) && !selected && "border border-primary/40 text-primary",
                        selected && "bg-primary font-semibold text-primary-foreground shadow-sm hover:bg-primary hover:text-primary-foreground",
                      )}
                    >
                      {format(date, "d")}
                    </Button>
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between border-t pt-2">
          {!required ? (
            <Button type="button" variant="ghost" size="sm" onClick={() => { changeValue(""); setOpen(false); }} disabled={!currentValue}>
              날짜 지우기
            </Button>
          ) : <span />}
          <Button type="button" variant="secondary" size="sm" onClick={() => selectDate(today)} disabled={isBeforeMinimum(today)}>
            오늘
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function normalizeDateValue(value: string | null | undefined) {
  return parseDateValue(value) ? String(value) : "";
}

function parseDateValue(value: string | null | undefined) {
  if (!value) return null;
  const parsed = parseISO(value);
  return isValid(parsed) ? parsed : null;
}
