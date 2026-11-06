"use client";

import { ImagePlus, Loader2, SmilePlus, Trash2, X } from "lucide-react";
import { useRef, useState } from "react";

import { KnowledgeIcon } from "@/components/knowledge-icon";
import { KNOWLEDGE_ICON_PRESETS, isKnowledgeIconPresetValue } from "@/components/knowledge-icon-catalog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const COMMON_EMOJI = [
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
  imageAssetId,
  uploadingImage = false,
  onImageUpload,
  onImageRemove,
}: {
  value?: string | null;
  defaultValue?: string | null;
  onValueChange?: (value: string | null) => void;
  name?: string;
  label: string;
  placeholder?: string;
  imageAssetId?: string | null;
  uploadingImage?: boolean;
  onImageUpload?: (file: File) => void;
  onImageRemove?: () => void;
}) {
  const [internalValue, setInternalValue] = useState(defaultValue ?? null);
  const [open, setOpen] = useState(false);
  const [isEditingText, setIsEditingText] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const controlled = value !== undefined;
  const currentValue = controlled ? value : internalValue;
  const activeValue = imageAssetId ? null : currentValue;

  function updateValue(nextValue: string | null) {
    if (!controlled) setInternalValue(nextValue);
    onValueChange?.(nextValue);
  }

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) setIsEditingText(false);
  }

  function selectIcon(icon: string) {
    updateValue(icon);
    handleOpenChange(false);
  }

  return (
    <>
      {name && <input type="hidden" name={name} value={currentValue ?? ""} />}
      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            className="h-10 w-12 overflow-hidden px-2 text-2xl whitespace-nowrap hover:bg-muted"
            aria-label={label}
            disabled={uploadingImage}
          >
            {uploadingImage ? (
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            ) : (
              <KnowledgeIcon
                assetId={imageAssetId}
                text={currentValue}
                fallback={<SmilePlus className="size-5 text-muted-foreground" />}
                className="size-8 rounded-md"
              />
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          collisionPadding={8}
          aria-label={label}
          className="block max-h-(--radix-popover-content-available-height) w-[min(24rem,calc(100vw-1rem))] space-y-3 overflow-y-auto overscroll-contain p-3"
        >
          {onImageUpload && (
            <div className="border-b pb-3">
              <input
                ref={imageInputRef}
                type="file"
                accept="image/png,image/jpeg,image/gif,image/webp,image/avif"
                className="hidden"
                aria-label="페이지 아이콘 이미지 선택"
                disabled={uploadingImage}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) onImageUpload(file);
                  event.currentTarget.value = "";
                }}
              />
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="flex-1"
                  disabled={uploadingImage}
                  onClick={() => imageInputRef.current?.click()}
                >
                  {uploadingImage ? <Loader2 className="animate-spin" /> : <ImagePlus />}
                  {imageAssetId ? "이미지 교체" : "커스텀 이미지 업로드"}
                </Button>
                {imageAssetId && onImageRemove && (
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    disabled={uploadingImage}
                    onClick={onImageRemove}
                    aria-label="커스텀 이미지 제거"
                  >
                    <Trash2 />
                  </Button>
                )}
              </div>
              <p className="mt-2 text-[11px] leading-4 text-muted-foreground">
                PNG, JPG, GIF, WebP, AVIF 이미지를 사용할 수 있습니다.
              </p>
            </div>
          )}
          <fieldset disabled={uploadingImage}>
            <legend className="mb-1 text-xs font-medium text-muted-foreground">아이콘</legend>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(3rem,1fr))] gap-1">
              {KNOWLEDGE_ICON_PRESETS.map(({ value, label, Icon }) => (
                <Button
                  key={value}
                  type="button"
                  size="content"
                  variant={activeValue === value ? "secondary" : "ghost"}
                  className="min-h-12 flex-col gap-0.5 px-1 py-1 text-center text-xs leading-tight break-keep aria-pressed:border-border"
                  aria-label={`${label} 아이콘 선택`}
                  aria-pressed={activeValue === value}
                  onClick={() => selectIcon(value)}
                >
                  <Icon className="size-[18px]" strokeWidth={1.8} aria-hidden="true" />
                  {label}
                </Button>
              ))}
            </div>
          </fieldset>
          <fieldset disabled={uploadingImage} className="border-t pt-3">
            <legend className="text-xs font-medium text-muted-foreground">이모지</legend>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(2.75rem,1fr))] gap-1">
              {COMMON_EMOJI.map((emoji) => (
                <Button
                  key={emoji}
                  type="button"
                  size="icon"
                  variant={activeValue === emoji ? "secondary" : "ghost"}
                  className="w-full text-lg aria-pressed:border-border"
                  aria-label={`${emoji} 아이콘 선택`}
                  aria-pressed={activeValue === emoji}
                  onClick={() => selectIcon(emoji)}
                >
                  {emoji}
                </Button>
              ))}
            </div>
          </fieldset>
          <div className="flex items-center gap-2 border-t pt-3">
            <Input
              value={!isEditingText && isKnowledgeIconPresetValue(currentValue) ? "" : (currentValue ?? "")}
              onChange={(event) => {
                setIsEditingText(true);
                updateValue(event.target.value.slice(0, 16) || null);
              }}
              aria-label="아이콘 직접 입력"
              placeholder={placeholder}
              maxLength={16}
              className="text-center text-lg md:text-lg"
              disabled={uploadingImage}
            />
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              disabled={uploadingImage}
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
