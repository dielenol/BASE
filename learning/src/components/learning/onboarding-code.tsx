"use client";

import { Button } from "@/components/ui/button";

import { useState } from "react";

export function OnboardingCode({
  code,
  label,
}: {
  code: string;
  label: string;
}) {
  const [message, setMessage] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setMessage("복사했습니다.");
    } catch {
      setMessage(
        "자동 복사를 사용할 수 없습니다. 아래 내용을 직접 선택해 복사하세요.",
      );
    }
  }

  return (
    <div className="learning-code min-w-0 overflow-hidden rounded-lg border border-border bg-background">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2 text-xs">
        <span className="text-muted-foreground">{label}</span>
        <Button
          variant="ghost"
          type="button"
          onClick={copy}
          aria-label={`${label} 복사`}
          className="rounded px-2 py-1 text-primary hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-primary"
        >
          복사
        </Button>
        <span role="status" className="empty:hidden text-muted-foreground">
          {message}
        </span>
      </div>
      <pre
        tabIndex={0}
        aria-label={label}
        className="max-w-full overflow-x-auto p-4 text-xs leading-6 focus-visible:outline-2 focus-visible:outline-primary"
      >
        <code>{code}</code>
      </pre>
    </div>
  );
}
