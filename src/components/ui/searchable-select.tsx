"use client";

import { ChevronsUpDown } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export type SearchableSelectOption = {
  value: string;
  label: string;
  icon?: ReactNode;
  description?: string;
  keywords?: readonly string[];
  disabled?: boolean;
};

type SearchableSelectProps = {
  options: readonly SearchableSelectOption[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  id?: string;
  name?: string;
  ariaLabel?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  className?: string;
};

export function SearchableSelect({
  options,
  value,
  defaultValue = "",
  onValueChange,
  id,
  name,
  ariaLabel,
  placeholder = "선택",
  searchPlaceholder = "검색",
  emptyMessage = "일치하는 항목이 없습니다.",
  disabled = false,
  className,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [internalValue, setInternalValue] = useState(defaultValue);
  const listId = useId();
  const selectedValue = value ?? internalValue;
  const selectedOption = options.find((option) => option.value === selectedValue);

  function select(nextValue: string) {
    if (value === undefined) setInternalValue(nextValue);
    onValueChange?.(nextValue);
    setOpen(false);
  }

  return (
    <>
      {name && <input type="hidden" name={name} value={selectedValue} disabled={disabled} />}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            role="combobox"
            aria-label={ariaLabel}
            aria-expanded={open}
            aria-controls={listId}
            disabled={disabled}
            // Looks like the Input and Select fields it sits beside, not like an outline button.
            className={cn("w-full justify-between border-input bg-transparent font-normal hover:bg-transparent aria-expanded:bg-transparent dark:bg-input/30 dark:hover:bg-input/50", className)}
          >
            <span className={cn("flex min-w-0 flex-1 items-center gap-2 text-left", !selectedOption && "text-muted-foreground")}>
              {selectedOption?.icon}
              <span className="truncate">{selectedOption?.label ?? placeholder}</span>
            </span>
            <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="z-[80] w-(--radix-popover-trigger-width) max-w-[calc(100vw-2rem)] p-0">
          <Command>
            <CommandInput placeholder={searchPlaceholder} autoFocus />
            <CommandList id={listId}>
              <CommandEmpty>{emptyMessage}</CommandEmpty>
              <CommandGroup>
                {options.map((option) => (
                  <CommandItem
                    key={option.value || "__empty"}
                    value={[option.label, option.description, ...(option.keywords ?? []), option.value].filter(Boolean).join(" ")}
                    disabled={option.disabled}
                    data-checked={option.value === selectedValue}
                    onSelect={() => select(option.value)}
                  >
                    {option.icon}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{option.label}</span>
                      {option.description && <span className="block truncate text-xs text-muted-foreground">{option.description}</span>}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </>
  );
}
