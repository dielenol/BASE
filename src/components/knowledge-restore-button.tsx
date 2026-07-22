"use client";

import { Loader2, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

export function KnowledgeRestoreButton({ documentId }: { documentId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() => startTransition(async () => {
        const response = await fetch(`/api/v1/knowledge/documents/${documentId}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ restore: true }),
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) {
          toast.error(result.message ?? "문서를 복원하지 못했습니다.");
          return;
        }
        toast.success("문서를 복원했습니다.");
        router.refresh();
      })}
    >
      {pending ? <Loader2 className="animate-spin" /> : <RotateCcw />} 복원
    </Button>
  );
}
