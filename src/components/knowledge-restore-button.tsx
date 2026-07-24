"use client";

import { Loader2, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";

export function KnowledgeRestoreButton({ documentId }: { documentId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() => startTransition(async () => {
        try {
          await requestJson(`/api/v1/knowledge/documents/${documentId}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ restore: true }),
          }, "문서를 복원하지 못했습니다.");
          toast.success("문서를 복원했습니다.");
          router.refresh();
        } catch (error) {
          toast.error(getClientRequestMessage(error, "문서를 복원하지 못했습니다."));
        }
      })}
    >
      {pending ? <Loader2 className="animate-spin" /> : <RotateCcw />} 복원
    </Button>
  );
}
