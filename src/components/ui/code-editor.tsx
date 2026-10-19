"use client";

import { useId, useRef, type ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

type CodeEditorProps = Omit<
  ComponentProps<typeof Textarea>,
  "value" | "onChange" | "onRun"
> & {
  value: string;
  onChange: (value: string) => void;
  onRun?: () => void;
};

export function CodeEditor({
  value,
  onChange,
  onRun,
  disabled,
  readOnly,
  className,
  maxLength = 30_000,
  "aria-describedby": describedBy,
  onKeyDown,
  ...props
}: CodeEditorProps) {
  const helpId = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  function indent() {
    const input = ref.current;
    if (!input || disabled || readOnly || value.length + 2 > maxLength) return;
    const start = input.selectionStart;
    const end = input.selectionEnd;
    onChange(`${value.slice(0, start)}  ${value.slice(end)}`);
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(start + 2, start + 2);
    });
  }
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || readOnly || value.length + 2 > maxLength}
          onClick={indent}
        >
          들여쓰기 삽입
        </Button>
        <span className="text-xs text-muted-foreground">
          {value.split("\n").length}줄 · {value.length.toLocaleString()} /{" "}
          {maxLength.toLocaleString()}자
        </span>
      </div>
      <Textarea
        {...props}
        ref={ref}
        value={value}
        disabled={disabled}
        readOnly={readOnly}
        rows={20}
        maxLength={maxLength}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        className={cn(
          "field-sizing-fixed min-h-96 resize-y font-mono leading-6",
          className,
        )}
        aria-describedby={[describedBy, helpId].filter(Boolean).join(" ")}
        onChange={(event) => onChange(event.target.value.slice(0, maxLength))}
        onKeyDown={(event) => {
          onKeyDown?.(event);
          if (
            event.defaultPrevented ||
            disabled ||
            readOnly ||
            event.nativeEvent.isComposing
          )
            return;
          if (
            event.key === "Enter" &&
            (event.ctrlKey || event.metaKey) &&
            onRun
          ) {
            event.preventDefault();
            onRun();
          }
        }}
      />
      <p id={helpId} className="text-xs leading-relaxed text-muted-foreground">
        Tab은 다음 컨트롤로 이동합니다. 들여쓰기는 삽입 버튼으로 넣을 수
        있습니다. Ctrl+Enter / ⌘+Enter로 예제를 실행합니다.
      </p>
    </div>
  );
}
