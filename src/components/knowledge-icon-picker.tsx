"use client";

import { ImagePlus, Loader2, SmilePlus, Trash2, X } from "lucide-react";
import { useRef, useState } from "react";

import { KnowledgeIcon } from "@/components/knowledge-icon";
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
  const imageInputRef = useRef<HTMLInputElement>(null);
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
        <PopoverContent align="start" className="w-72 p-3">
          {onImageUpload && (
            <div className="mb-3 border-b pb-3">
              <input
                ref={imageInputRef}
                type="file"
                accept="image/png,image/jpeg,image/gif,image/webp,image/avif"
                className="sr-only"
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
          <div className="grid grid-cols-8 gap-1" aria-label="추천 아이콘">
            {COMMON_ICONS.map((icon) => (
              <button
                key={icon}
                type="button"
                className="grid size-8 place-items-center rounded-md text-lg hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                disabled={uploadingImage}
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
