"use client";

import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";

type CustomEmojiItem = {
  id: string;
  name: string;
  assetId: string;
};

export function CustomEmojiSettings({
  initialEmojis,
}: {
  initialEmojis: CustomEmojiItem[];
}) {
  const [emojis, setEmojis] = useState(initialEmojis);
  const [name, setName] = useState("");
  const [pending, startTransition] = useTransition();
  const fileInputRef = useRef<HTMLInputElement>(null);

  function upload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = fileInputRef.current?.files?.[0];
    if (!file) {
      toast.error("커스텀 이모지 이미지를 선택해 주세요.");
      return;
    }

    startTransition(async () => {
      const formData = new FormData();
      formData.set("name", name);
      formData.set("file", file);
      try {
        const { emoji } = await requestJson<{ emoji: CustomEmojiItem }>(
          "/api/v1/knowledge/custom-emojis",
          { method: "POST", body: formData },
          "커스텀 이모지를 등록하지 못했습니다.",
        );
        setEmojis((current) =>
          [...current, emoji].sort((left, right) =>
            left.name.localeCompare(right.name, "ko"),
          ),
        );
        setName("");
        if (fileInputRef.current) fileInputRef.current.value = "";
        toast.success(`:${emoji.name}: 이모지를 등록했습니다.`);
      } catch (error) {
        toast.error(
          getClientRequestMessage(error, "커스텀 이모지를 등록하지 못했습니다."),
        );
      }
    });
  }

  function remove(emoji: CustomEmojiItem) {
    startTransition(async () => {
      try {
        await requestJson(
          `/api/v1/knowledge/custom-emojis/${emoji.id}`,
          { method: "DELETE" },
          "커스텀 이모지를 삭제하지 못했습니다.",
        );
        setEmojis((current) => current.filter((item) => item.id !== emoji.id));
        toast.success(`:${emoji.name}: 이모지를 목록에서 삭제했습니다.`);
      } catch (error) {
        toast.error(
          getClientRequestMessage(error, "커스텀 이모지를 삭제하지 못했습니다."),
        );
      }
    });
  }

  return (
    <div className="space-y-4">
      <form className="space-y-3" onSubmit={upload}>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)_auto] sm:items-end">
          <div className="space-y-2">
            <Label htmlFor="custom-emoji-name">이름</Label>
            <Input
              id="custom-emoji-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="party_parrot"
              minLength={2}
              maxLength={32}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="custom-emoji-file">이미지</Label>
            <Input
              ref={fileInputRef}
              id="custom-emoji-file"
              type="file"
              accept="image/png,image/jpeg,image/gif,image/webp,image/avif"
              required
            />
          </div>
          <Button type="submit" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <ImagePlus />}
            등록
          </Button>
        </div>
        <p className="text-xs leading-5 text-muted-foreground">
          PNG, JPG, GIF, WebP, AVIF · 최대 1MB. 문서 본문에서 이름 두 글자 이상을
          <code className="mx-1 rounded bg-muted px-1 py-0.5">:이름</code>
          형태로 입력하면 기본 이모지와 함께 검색됩니다.
        </p>
      </form>

      {emojis.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          등록한 커스텀 이모지가 없습니다.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {emojis.map((emoji) => (
            <div
              key={emoji.id}
              className="flex min-w-0 items-center gap-2 rounded-lg border p-2"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- private authenticated asset route */}
              <img
                src={`/api/v1/knowledge/assets/${emoji.assetId}`}
                alt={`:${emoji.name}:`}
                className="size-7 shrink-0 object-contain"
              />
              <code className="min-w-0 flex-1 truncate text-xs">:{emoji.name}:</code>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="ghost"
                    disabled={pending}
                    aria-label={`:${emoji.name}: 삭제`}
                  >
                    <Trash2 />
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>:{emoji.name}: 이모지를 삭제할까요?</AlertDialogTitle>
                    <AlertDialogDescription>
                      선택 목록에서는 사라지지만 문서에 이미 삽입한 이모지는 그대로 유지됩니다.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>취소</AlertDialogCancel>
                    <AlertDialogAction onClick={() => remove(emoji)}>삭제</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
