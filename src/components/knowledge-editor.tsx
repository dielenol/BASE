"use client";

import type { PartialBlock } from "@blocknote/core";
import { ko } from "@blocknote/core/locales";
import { useCreateBlockNote } from "@blocknote/react";
import { BlockNoteView } from "@blocknote/shadcn";
import {
  Check,
  CloudAlert,
  CloudUpload,
  ImagePlus,
  Loader2,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  deleteKnowledgeDraft,
  getKnowledgeDraft,
  saveKnowledgeDraft,
  type KnowledgeDraft,
} from "@/lib/knowledge-drafts";
import { LatestSaveQueue } from "@/lib/latest-save-queue";
import type { KnowledgePageBodyV1 } from "@/modules/knowledge/domain";

type SaveSnapshot = {
  revision: number;
  title: string;
  icon: string | null;
  coverAssetId: string | null;
  body: KnowledgePageBodyV1;
};

export type KnowledgeEditorProps = {
  document: {
    id: string;
    title: string;
    icon: string | null;
    coverAssetId: string | null;
    isHome: boolean;
    body: KnowledgePageBodyV1;
    updatedAt: string;
  };
  onDeletedHref: string;
};

export function KnowledgeEditor({ document, onDeletedHref }: KnowledgeEditorProps) {
  const router = useRouter();
  const { resolvedTheme } = useTheme();
  const [title, setTitle] = useState(document.title);
  const [icon, setIcon] = useState(document.icon);
  const [coverAssetId, setCoverAssetId] = useState(document.coverAssetId);
  const [saveState, setSaveState] = useState<"saved" | "dirty" | "saving" | "error" | "conflict">("saved");
  const [draft, setDraft] = useState<KnowledgeDraft>();
  const [deleting, setDeleting] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const revisionRef = useRef(0);
  const baseUpdatedAtRef = useRef(document.updatedAt);
  const latestMetadataRef = useRef({ title: document.title, icon: document.icon, coverAssetId: document.coverAssetId });
  const persistedMetadataRef = useRef({ title: document.title, icon: document.icon, coverAssetId: document.coverAssetId });
  const queueRef = useRef<LatestSaveQueue<SaveSnapshot> | null>(null);

  const editor = useCreateBlockNote({
    dictionary: ko,
    initialContent: document.body.blocks as PartialBlock[],
    defaultStyles: false,
    uploadFile,
    links: { HTMLAttributes: { rel: "noopener noreferrer" } },
  });

  useEffect(() => {
    queueRef.current = new LatestSaveQueue<SaveSnapshot>(async (snapshot) => {
      setSaveState("saving");
      const response = await fetch(`/api/v1/knowledge/documents/${document.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: snapshot.title,
          icon: snapshot.icon,
          coverAssetId: snapshot.coverAssetId,
          body: snapshot.body,
          baseUpdatedAt: baseUpdatedAtRef.current,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (response.status === 409) throw new SaveConflictError();
      if (!response.ok) throw new Error(result.message ?? "문서를 저장하지 못했습니다.");
      baseUpdatedAtRef.current = String(result.document.updatedAt);
      if (snapshot.revision === revisionRef.current) {
        const metadataChanged =
          snapshot.title !== persistedMetadataRef.current.title ||
          snapshot.icon !== persistedMetadataRef.current.icon ||
          snapshot.coverAssetId !== persistedMetadataRef.current.coverAssetId;
        persistedMetadataRef.current = {
          title: snapshot.title,
          icon: snapshot.icon,
          coverAssetId: snapshot.coverAssetId,
        };
        await deleteKnowledgeDraft(document.id);
        setSaveState("saved");
        if (metadataChanged) router.refresh();
      } else {
        setSaveState("dirty");
      }
    }, (error) => {
      if (error instanceof SaveConflictError) {
        setSaveState("conflict");
        toast.error("다른 곳에서 수정된 내용이 있어 자동 저장을 멈췄습니다.");
      } else {
        setSaveState("error");
        toast.error(error instanceof Error ? error.message : "문서를 저장하지 못했습니다.");
      }
    });
    return () => {
      queueRef.current = null;
    };
  }, [document.id, router]);

  useEffect(() => {
    let active = true;
    void getKnowledgeDraft(document.id)
      .then((savedDraft) => {
        if (!active || !savedDraft) return;
        if (new Date(savedDraft.savedAt).getTime() > new Date(document.updatedAt).getTime()) {
          setDraft(savedDraft);
        } else {
          void deleteKnowledgeDraft(document.id);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [document.id, document.updatedAt]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  function scheduleSave(nextMetadata = latestMetadataRef.current) {
    latestMetadataRef.current = nextMetadata;
    revisionRef.current += 1;
    const revision = revisionRef.current;
    const snapshot = createSnapshot(revision, nextMetadata);
    setSaveState("dirty");
    void saveKnowledgeDraft({
      documentId: document.id,
      ...snapshot,
      baseUpdatedAt: baseUpdatedAtRef.current,
      savedAt: new Date().toISOString(),
    }).catch(() => undefined);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      queueRef.current?.enqueue(createSnapshot(revisionRef.current, latestMetadataRef.current));
    }, 750);
  }

  function createSnapshot(revision: number, metadata: typeof latestMetadataRef.current): SaveSnapshot {
    return {
      revision,
      ...metadata,
      body: { version: 1, blocks: editor.document as unknown as KnowledgePageBodyV1["blocks"] },
    };
  }

  async function uploadFile(file: File) {
    const formData = new FormData();
    formData.set("file", file);
    const response = await fetch("/api/v1/knowledge/assets", { method: "POST", body: formData });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.message ?? "파일을 업로드하지 못했습니다.");
    return String(result.asset.url);
  }

  async function uploadCover(file: File) {
    setUploadingCover(true);
    try {
      const url = await uploadFile(file);
      const assetId = url.split("/").at(-1) ?? null;
      setCoverAssetId(assetId);
      scheduleSave({ ...latestMetadataRef.current, coverAssetId: assetId });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "커버를 업로드하지 못했습니다.");
    } finally {
      setUploadingCover(false);
    }
  }

  function recoverDraft() {
    if (!draft) return;
    editor.replaceBlocks(editor.document, draft.body.blocks as PartialBlock[]);
    setTitle(draft.title);
    setIcon(draft.icon);
    setCoverAssetId(draft.coverAssetId);
    latestMetadataRef.current = {
      title: draft.title,
      icon: draft.icon,
      coverAssetId: draft.coverAssetId,
    };
    setDraft(undefined);
    scheduleSave(latestMetadataRef.current);
    toast.success("임시 초안을 복구했습니다.");
  }

  async function discardDraft() {
    await deleteKnowledgeDraft(document.id);
    setDraft(undefined);
  }

  async function moveToTrash() {
    setDeleting(true);
    const response = await fetch(`/api/v1/knowledge/documents/${document.id}`, { method: "DELETE" });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      setDeleting(false);
      toast.error(result.message ?? "문서를 휴지통으로 옮기지 못했습니다.");
      return;
    }
    await deleteKnowledgeDraft(document.id);
    toast.success("문서를 휴지통으로 옮겼습니다.");
    router.push(onDeletedHref);
    router.refresh();
  }

  const coverUrl = coverAssetId ? `/api/v1/knowledge/assets/${coverAssetId}` : null;

  return (
    <>
      <div className="knowledge-editor">
        {coverUrl && (
          <div className="group relative mb-6 aspect-[5/1] min-h-36 overflow-hidden rounded-2xl border bg-muted">
            {/* eslint-disable-next-line @next/next/no-img-element -- private authenticated asset route */}
            <img src={coverUrl} alt="문서 커버" className="size-full object-cover" />
            <Button
              type="button"
              size="icon-sm"
              variant="secondary"
              className="absolute right-3 top-3 opacity-0 shadow-sm transition-opacity group-hover:opacity-100 focus:opacity-100"
              onClick={() => {
                setCoverAssetId(null);
                scheduleSave({ ...latestMetadataRef.current, coverAssetId: null });
              }}
              aria-label="커버 제거"
            >
              <X />
            </Button>
          </div>
        )}

        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Input
              value={icon ?? ""}
              onChange={(event) => {
                const value = event.target.value.slice(0, 16) || null;
                setIcon(value);
                scheduleSave({ ...latestMetadataRef.current, icon: value });
              }}
              className="h-10 w-14 border-transparent bg-transparent px-2 text-center text-2xl shadow-none hover:border-input focus-visible:border-input md:text-2xl"
              aria-label="페이지 아이콘"
              placeholder="📄"
            />
            {!coverUrl && (
              <Button type="button" variant="ghost" size="sm" asChild disabled={uploadingCover}>
                <label className="cursor-pointer">
                  {uploadingCover ? <Loader2 className="animate-spin" /> : <ImagePlus />}
                  커버 추가
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void uploadCover(file);
                      event.currentTarget.value = "";
                    }}
                  />
                </label>
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
            <SaveStateIcon state={saveState} />
            <span>{saveStateLabel(saveState)}</span>
            {saveState === "conflict" && (
              <Button type="button" variant="outline" size="xs" onClick={() => window.location.reload()}>
                <RotateCcw /> 서버 버전 열기
              </Button>
            )}
            {!document.isHome && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={deleting}
                onClick={() => void moveToTrash()}
                aria-label="문서를 휴지통으로 이동"
              >
                {deleting ? <Loader2 className="animate-spin" /> : <Trash2 />}
              </Button>
            )}
          </div>
        </div>

        <Input
          value={title}
          onChange={(event) => {
            const value = event.target.value;
            setTitle(value);
            scheduleSave({ ...latestMetadataRef.current, title: value || "제목 없음" });
          }}
          onBlur={() => {
            if (!title.trim()) setTitle("제목 없음");
          }}
          className="mb-5 h-auto border-0 bg-transparent px-0 py-2 font-heading text-3xl font-semibold tracking-[-0.04em] shadow-none placeholder:text-muted-foreground/50 focus-visible:ring-0 md:text-4xl"
          aria-label="문서 제목"
          placeholder="제목 없음"
          maxLength={200}
        />

        <BlockNoteView
          editor={editor}
          theme={resolvedTheme === "dark" ? "dark" : "light"}
          onChange={() => scheduleSave()}
          data-testid="knowledge-block-editor"
        />
      </div>

      <Dialog open={Boolean(draft)} onOpenChange={(open) => { if (!open) void discardDraft(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>저장되지 않은 초안이 있습니다</DialogTitle>
            <DialogDescription>
              이 기기에 남아 있는 임시 초안을 복구하거나 서버에 저장된 버전을 계속 사용할 수 있습니다.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => void discardDraft()}>서버 버전 사용</Button>
            <Button onClick={recoverDraft}>초안 복구</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

class SaveConflictError extends Error {}

function SaveStateIcon({ state }: { state: "saved" | "dirty" | "saving" | "error" | "conflict" }) {
  if (state === "saved") return <Check className="size-3.5 text-emerald-600" />;
  if (state === "saving") return <Loader2 className="size-3.5 animate-spin" />;
  if (state === "dirty") return <CloudUpload className="size-3.5" />;
  return <CloudAlert className="size-3.5 text-destructive" />;
}

function saveStateLabel(state: "saved" | "dirty" | "saving" | "error" | "conflict") {
  if (state === "saved") return "저장됨";
  if (state === "saving") return "저장 중";
  if (state === "dirty") return "변경 사항 있음";
  if (state === "conflict") return "저장 충돌";
  return "오프라인 초안 보관 중";
}
