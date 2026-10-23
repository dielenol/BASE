"use client";

import Image from "next/image";
import { useEffect, useEffectEvent, useState } from "react";
import { ImageOff, RefreshCw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export function FgoImage({
  src,
  alt,
  full = false,
  retry = true,
  className = "",
}: {
  src: string;
  alt: string;
  full?: boolean;
  retry?: boolean;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  if (failed || !src)
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 bg-muted p-2 text-center text-xs text-muted-foreground ${className}`}
      >
        <ImageOff className="size-5" />
        <span>{alt} · 이미지 없음</span>
        {src && retry && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setFailed(false);
              setAttempt((value) => value + 1);
            }}
          >
            이미지 재시도
          </Button>
        )}
      </div>
    );
  return (
    <div className={`relative overflow-hidden bg-muted ${className}`}>
      <Image
        key={`${src}-${attempt}`}
        src={src}
        alt={alt}
        fill
        unoptimized
        sizes={
          full
            ? "(max-width: 640px) 85vw, 400px"
            : "(max-width: 640px) 45vw, 200px"
        }
        className={full ? "object-contain" : "object-cover object-top"}
        onError={() => setFailed(true)}
      />
    </div>
  );
}

export function FgoSelect({
  label,
  value,
  onChange,
  options,
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  disabled?: boolean;
}) {
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger aria-label={label} className="w-full min-w-0">
        <SelectValue placeholder={label} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function FgoSearch({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <div className="relative min-w-0 flex-1">
      <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        aria-label={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="pl-9"
      />
    </div>
  );
}

export function FgoNumber({
  label,
  value,
  onChange,
  max = 2_000_000_000,
  disabled,
  onValidityChange,
  input,
  onInputChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  max?: number;
  disabled?: boolean;
  onValidityChange?: (valid: boolean) => void;
  input?: { value: number; text: string };
  onInputChange?: (input: { value: number; text: string }) => void;
}) {
  if (onValidityChange || onInputChange) return <FgoEditableNumber label={label} value={value} onChange={onChange} max={max} disabled={disabled} onValidityChange={onValidityChange} input={input} onInputChange={onInputChange} />;
  return (
    <label className="grid min-w-0 gap-1.5 text-xs text-muted-foreground">
      <span>{label}</span>
      <Input
        aria-label={label}
        type="number"
        min={0}
        max={max}
        step={1}
        value={value}
        disabled={disabled}
        onChange={(event) => {
          const next = Number(event.target.value);
          if (Number.isSafeInteger(next) && next >= 0 && next <= max)
            onChange(next);
        }}
        className="text-foreground"
      />
    </label>
  );
}

export function isFgoNumberTextValid(text: string, max = 2_000_000_000) {
  const raw = text.replaceAll(",", "");
  return /^\d+$/.test(raw) && Number.isSafeInteger(Number(raw)) && Number(raw) <= max;
}

function FgoEditableNumber({ label, value, onChange, max, disabled, onValidityChange, input: controlledInput, onInputChange }: {
  label: string; value: number; onChange: (value: number) => void; max: number; disabled?: boolean; onValidityChange?: (valid: boolean) => void;
  input?: { value: number; text: string }; onInputChange?: (input: { value: number; text: string }) => void;
}) {
  const [localInput, setInput] = useState({ value, text: String(value) });
  const input = onInputChange ? controlledInput : localInput;
  const text = input?.value === value ? input.text : String(value);
  const valid = isFgoNumberTextValid(text, max);
  const reportValidity = useEffectEvent((next: boolean) => onValidityChange?.(next));
  useEffect(() => { reportValidity(valid); }, [valid, value, max]);
  return <label className="grid min-w-0 gap-1.5 text-xs text-muted-foreground">
    <span>{label}</span>
    <Input aria-label={label} aria-invalid={!valid} value={text} maxLength={64} inputMode="numeric" disabled={disabled} className="text-foreground" onChange={(event) => {
      const nextText = event.target.value.slice(0, 64);
      const nextRaw = nextText.replaceAll(",", "");
      const next = Number(nextRaw);
      const nextValid = isFgoNumberTextValid(nextText, max);
      const nextInput = { value: nextValid ? next : value, text: nextText };
      if (onInputChange) onInputChange(nextInput); else setInput(nextInput);
      onValidityChange?.(nextValid);
      if (nextValid && next !== value) onChange(next);
    }} />
    {!valid && <span role="alert" className="text-destructive">0~{max.toLocaleString("ko-KR")} 사이의 정수를 입력하세요.</span>}
  </label>;
}

export function FgoError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm"
    >
      <span className="min-w-0 break-words">{message}</span>
      <Button variant="outline" onClick={onRetry}>
        <RefreshCw />
        다시 시도
      </Button>
    </div>
  );
}
export function FgoEmpty({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-2xl border border-dashed bg-muted/20 px-5 py-14 text-center">
      <p className="font-medium">{title}</p>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        {description}
      </p>
    </div>
  );
}
export const fgoNumber = (value: number) => value.toLocaleString("ko-KR");

export function useFgoConfirm() {
  const [pending, setPending] = useState<{
    message: string;
    action: () => void;
  } | null>(null);
  const ask = (message: string, action: () => void) =>
    setPending({ message, action });
  const confirmation = (
    <AlertDialog
      open={pending !== null}
      onOpenChange={(open) => {
        if (!open) setPending(null);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>변경 사항 확인</AlertDialogTitle>
          <AlertDialogDescription>{pending?.message}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>취소</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              pending?.action();
              setPending(null);
            }}
          >
            계속
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
  return { ask, confirmation };
}
