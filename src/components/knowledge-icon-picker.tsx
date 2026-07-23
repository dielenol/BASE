"use client";

import { SmilePlus, X } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const COMMON_ICONS = [
  "📄", "📝", "📌", "⭐", "💡", "📚", "🗂️", "🔖",
  "🎮", "🕹️", "🏝️", "⚔️", "🛡️", "🗺️", "🏆", "🧪",
  "🔧", "💻", "🧭", "📊", "✅", "🚧", "🔥", "✨",
];

export function KnowledgeIconPicker({
  value,
  defaultValue,
  onValueChange,
  name,
  label,
  placeholder = "📄",
}: {
  value?: string | null;
  defaultValue?: string | null;
  onValueChange?: (value: string | null) => void;
  name?: string;
  label: string;
  placeholder?: string;
}) {
  const [internalValue, setInternalValue] = useState(defaultValue ?? null);
  const [open, setOpen] = useState(false);
  const controlled = value !== undefined;
  const currentValue = controlled ? value : internalValue;

  function updateValue(nextValue: string | null) {
    if (!controlled) setInternalValue(nextValue);
    onValueChange?.(nextValue);
  }

  return (
    <>
      {name && <input type="hidden" name={name} value={currentValue ?? ""} />}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            className="h-10 w-12 overflow-hidden px-2 text-2xl whitespace-nowrap hover:bg-muted"
            aria-label={label}
          >
            {currentValue || <SmilePlus className="size-5 text-muted-foreground" />}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-72 p-3">
          <div className="grid grid-cols-8 gap-1" aria-label="추천 아이콘">
            {COMMON_ICONS.map((icon) => (
              <button
                key={icon}
                type="button"
                className="grid size-8 place-items-center rounded-md text-lg hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => {
                  updateValue(icon);
                  setOpen(false);
                }}
                aria-label={`${icon} 아이콘 선택`}
              >
                {icon}
              </button>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-2 border-t pt-3">
            <Input
              value={currentValue ?? ""}
              onChange={(event) => updateValue(event.target.value.slice(0, 16) || null)}
              aria-label="아이콘 직접 입력"
              placeholder={placeholder}
              maxLength={16}
              className="text-center text-lg md:text-lg"
            />
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              onClick={() => updateValue(null)}
              aria-label="아이콘 지우기"
            >
              <X />
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </>
  );
}
