"use client";

import { Loader2, Plus } from "lucide-react";
import { usePathname } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { useInboxSync } from "@/components/inbox-sync-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { usesHeaderActions } from "@/lib/shell-actions";
import { cn } from "@/lib/utils";

/** Reading surfaces use the mobile header; `toolbar` is desktop-only. */
export function QuickAdd({ variant = "floating" }: { variant?: "floating" | "toolbar" }) {
  const pathname = usePathname();
  const mobileToolbar = usesHeaderActions(pathname);
  const { captureTask } = useInboxSync();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [pending, startTransition] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    const submittedTitle = title.trim();
    const capture = captureTask(submittedTitle);
    setTitle("");
    setOpen(false);
    startTransition(async () => {
      try {
        const result = await capture;
        if (result.outcome === "failed") {
          toast.error(result.message ?? "작업을 기기에 보존했습니다. 복구 화면에서 다시 시도하세요.");
        } else if (result.outcome === "queued") {
          toast.info("오프라인 인박스에 저장했습니다. 연결되면 자동 동기화됩니다.");
        } else {
          toast.success("인박스에 추가했습니다.");
        }
      } catch (error) {
        setTitle(submittedTitle);
        setOpen(true);
        toast.error(error instanceof Error ? error.message : "빠른 추가에 실패했습니다.");
      }
    });
  }

  // Keep the phone chat composer clear; inbox capture remains in navigation.
  if (variant === "floating" && pathname === "/chat") return null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {variant === "toolbar" ? (
          <Button size="sm" disabled={pending} aria-label="인박스에 빠르게 추가" className="gap-1.5 px-3 sm:h-9">
            <Plus className="size-4" />
            빠르게 추가
          </Button>
        ) : (
          <Button
            size="icon-lg"
            disabled={pending}
            aria-label="인박스에 빠르게 추가"
            data-quick-add
            className={cn(
              "shrink-0 rounded-full transition-opacity lg:hidden",
              mobileToolbar
                ? "size-10"
                : "fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-50 size-12 shadow-xl shadow-black/20",
              !mobileToolbar && open && "pointer-events-none opacity-0",
            )}
          >
            <Plus className="size-5" />
          </Button>
        )}
      </DialogTrigger>
      <DialogContent preventOutsideDismiss className="sm:max-w-md">
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>인박스 빠른 추가</DialogTitle>
            <DialogDescription>지금 떠오른 것을 먼저 붙잡고, 나중에 정리하세요.</DialogDescription>
          </DialogHeader>
          <div className="py-5">
            <Label htmlFor="quick-task" className="sr-only">작업 제목</Label>
            <Input
              id="quick-task"
              autoFocus
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="무엇을 기억해야 하나요?"
              maxLength={240}
              className="h-11"
            />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending || !title.trim()} className="w-full sm:w-auto">
              {pending && <Loader2 className="animate-spin" />} 인박스에 추가
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
