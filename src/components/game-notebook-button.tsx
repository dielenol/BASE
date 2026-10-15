"use client";

import { FileText, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import type { GameKey } from "@/modules/game-hub/types";

export function GameNotebookButton({ gameKey, disabled = false }: { gameKey: GameKey; disabled?: boolean }) {
  const router = useRouter();
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);

  async function openNotebook() {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    try {
      const { notebook } = await requestJson<{ notebook: { gameId: string; homeDocumentId: string } }>(
        `/api/v1/game-workspaces/${gameKey}/notebook`,
        { method: "POST" },
        "자유 페이지를 열지 못했습니다.",
      );
      router.push(`/games/${notebook.gameId}/pages/${notebook.homeDocumentId}`);
      router.refresh();
    } catch (error) {
      toast.error(getClientRequestMessage(error, "자유 페이지를 열지 못했습니다."));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <Button variant="outline" disabled={disabled || pending} onClick={() => void openNotebook()}>
      {pending ? <Loader2 className="animate-spin" /> : <FileText />}
      {pending ? "페이지 여는 중" : "자유 페이지"}
    </Button>
  );
}
