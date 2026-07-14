"use client";

import { Loader2, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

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
import { queueInboxTask } from "@/lib/offline-queue";

export function QuickAdd() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [pending, startTransition] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    startTransition(async () => {
      let stored = false;
      try {
        const response = await fetch("/api/v1/tasks", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ title: title.trim(), status: "inbox" }),
        });
        if (response.ok) {
          toast.success("인박스에 추가했습니다.");
          stored = true;
        } else if (response.status >= 500 || response.status === 408 || response.status === 429) {
          await queueInboxTask(title.trim());
          toast.info("오프라인 인박스에 저장했습니다. 연결되면 자동 동기화됩니다.");
          stored = true;
        } else {
          toast.error(response.status === 401 ? "로그인 세션을 다시 확인하세요." : "빠른 추가에 실패했습니다.");
        }
      } catch {
        await queueInboxTask(title.trim());
        toast.info("오프라인 인박스에 저장했습니다. 연결되면 자동 동기화됩니다.");
        stored = true;
      }
      if (!stored) return;
      setTitle("");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          size="icon-lg"
          aria-label="인박스에 빠르게 추가"
          className="fixed bottom-20 right-4 z-50 size-12 rounded-full shadow-xl shadow-black/20 lg:bottom-7 lg:right-7"
        >
          <Plus className="size-5" />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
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
