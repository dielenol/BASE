"use client";

import { Archive, ArchiveRestore, Gamepad2, Loader2, Pencil, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { KnowledgeIcon } from "@/components/knowledge-icon";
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
import { KnowledgeIconPicker } from "@/components/knowledge-icon-picker";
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
import { Textarea } from "@/components/ui/textarea";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";

type GameItem = {
  id: string;
  name: string;
  icon: string | null;
  iconAssetId: string | null;
  description: string | null;
};

export function KnowledgeGameManager({
  games,
  archivedGames,
}: {
  games: GameItem[];
  archivedGames: GameItem[];
}) {
  const [editing, setEditing] = useState<GameItem>();
  const [editingIconAssetId, setEditingIconAssetId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [restoringId, setRestoringId] = useState<string>();
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const payload = {
      name: String(data.get("name") ?? "").trim(),
      icon: String(data.get("icon") ?? "").trim() || null,
      iconAssetId: editingIconAssetId,
      description: String(data.get("description") ?? "").trim() || null,
    };
    startTransition(async () => {
      try {
        const result = await requestJson<{ game: { id: string } }>(
          editing ? `/api/v1/knowledge/games/${editing.id}` : "/api/v1/knowledge/games",
          {
            method: editing ? "PATCH" : "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(payload),
          },
          "게임을 저장하지 못했습니다.",
        );
        toast.success(editing ? "게임 정보를 수정했습니다." : "게임 노트북을 만들었습니다.");
        setEditing(undefined);
        setEditingIconAssetId(null);
        setOpen(false);
        if (!editing) router.push(`/games/${result.game.id}`);
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "게임을 저장하지 못했습니다."));
      }
    });
  }

  function archive(game: GameItem) {
    startTransition(async () => {
      try {
        await requestJson(
          `/api/v1/knowledge/games/${game.id}`,
          { method: "DELETE" },
          "게임을 보관하지 못했습니다.",
        );
        toast.success("게임과 연결된 자료를 보관함에서 숨겼습니다.");
        setEditing(undefined);
        setEditingIconAssetId(null);
        setOpen(false);
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "게임을 보관하지 못했습니다."));
      }
    });
  }

  function restore(game: GameItem) {
    setRestoringId(game.id);
    startTransition(async () => {
      try {
        await requestJson(`/api/v1/knowledge/games/${game.id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ archived: false }),
        }, "게임을 복원하지 못했습니다.");
        toast.success(`${game.name}을 게임 목록으로 복원했습니다.`);
        setArchiveOpen(false);
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "게임을 복원하지 못했습니다."));
      } finally {
        setRestoringId(undefined);
      }
    });
  }

  return (
    <div className="flex flex-wrap justify-end gap-2">
      {archivedGames.length > 0 && (
        <Dialog open={archiveOpen} onOpenChange={setArchiveOpen}>
          <DialogTrigger asChild>
            <Button variant="outline"><ArchiveRestore /> 보관함 {archivedGames.length}</Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>보관된 게임</DialogTitle>
              <DialogDescription>보관한 게임과 작성한 페이지를 다시 게임 목록에 표시할 수 있습니다.</DialogDescription>
            </DialogHeader>
            <div className="max-h-[60dvh] space-y-2 overflow-y-auto pr-1">
              {archivedGames.map((game) => (
                <div key={game.id} className="flex items-center gap-3 rounded-lg bg-muted/50 p-3">
                  <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-lg bg-muted text-lg">
                    <KnowledgeIcon
                      assetId={game.iconAssetId}
                      text={game.icon}
                      fallback="🎮"
                      className="size-full"
                    />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{game.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{game.description || "설명 없음"}</p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    aria-label={`${game.name} 복원`}
                    onClick={() => restore(game)}
                  >
                    {pending && restoringId === game.id ? <Loader2 className="animate-spin" /> : <ArchiveRestore />} 복원
                  </Button>
                </div>
              ))}
            </div>
          </DialogContent>
        </Dialog>
      )}

      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) {
            setEditing(undefined);
            setEditingIconAssetId(null);
          }
        }}
      >
        <DialogTrigger asChild><Button><Gamepad2 />게임 추가</Button></DialogTrigger>
        <DialogContent preventOutsideDismiss className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <form key={editing?.id ?? "new"} onSubmit={submit} className="space-y-5">
            <DialogHeader><DialogTitle>{editing ? "게임 수정" : "게임 노트북 만들기"}</DialogTitle><DialogDescription>게임을 만들면 바로 편집할 수 있는 메인 페이지도 함께 생성됩니다.</DialogDescription></DialogHeader>
            <div className="grid grid-cols-[72px_minmax(0,1fr)] gap-3">
              <div className="space-y-2">
                <Label>아이콘</Label>
                <KnowledgeIconPicker
                  name="icon"
                  defaultValue={editing?.icon}
                  imageAssetId={editingIconAssetId}
                  onValueChange={() => setEditingIconAssetId(null)}
                  label="게임 아이콘 선택"
                  placeholder="🎮"
                />
              </div>
              <div className="space-y-2"><Label htmlFor="knowledge-game-name">이름</Label><Input id="knowledge-game-name" name="name" defaultValue={editing?.name} required maxLength={120} autoFocus /></div>
            </div>
            <div className="space-y-2"><Label htmlFor="knowledge-game-description">설명</Label><Textarea id="knowledge-game-description" name="description" defaultValue={editing?.description ?? ""} maxLength={2_000} /></div>
            <DialogFooter><Button type="submit" disabled={pending}>{pending ? <Loader2 className="animate-spin" /> : editing ? <Pencil /> : <Plus />}{editing ? "변경 저장" : "노트북 만들기"}</Button></DialogFooter>
          </form>
          {games.length > 0 && (
            <div className="space-y-2 border-t pt-4">
              <p className="text-xs font-medium text-muted-foreground">현재 게임</p>
              {games.map((game) => (
                <div key={game.id} className="flex items-center gap-2 rounded-lg bg-muted/50 p-2">
                  <span className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-lg bg-muted text-lg">
                    <KnowledgeIcon
                      assetId={game.iconAssetId}
                      text={game.icon}
                      fallback="🎮"
                      className="size-full"
                    />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{game.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{game.description || "설명 없음"}</p>
                  </div>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    onClick={() => {
                      setEditing(game);
                      setEditingIconAssetId(game.iconAssetId);
                    }}
                    aria-label={`${game.name} 수정`}
                  >
                    <Pencil />
                  </Button>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button type="button" size="icon-sm" variant="ghost" aria-label={`${game.name} 보관`}><Archive /></Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>{game.name}을 보관할까요?</AlertDialogTitle>
                        <AlertDialogDescription>게임 목록에서 숨기지만 작성한 페이지는 삭제하지 않습니다.</AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>취소</AlertDialogCancel>
                        <AlertDialogAction onClick={() => archive(game)}>보관</AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
