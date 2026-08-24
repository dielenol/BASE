"use client";

import { SuggestionMenu } from "@blocknote/core/extensions";
import { ko } from "@blocknote/core/locales";
import {
  getDefaultReactEmojiPickerItems,
  GridSuggestionMenuController,
  useCreateBlockNote,
} from "@blocknote/react";
import { BlockNoteView } from "@blocknote/shadcn";
import {
  Check,
  CloudAlert,
  CloudUpload,
  CopyPlus,
  ImagePlus,
  Loader2,
  MoveVertical,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useRouter } from "next/navigation";
import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  getCustomEmojiPickerItems,
  type KnowledgeCustomEmoji,
  knowledgeEditorSchema,
} from "@/components/knowledge-custom-emoji";
import { KnowledgeIconPicker } from "@/components/knowledge-icon-picker";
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
import {
  ClientRequestError,
  getClientRequestMessage,
  requestJson,
} from "@/lib/client-request";
import { LatestSaveQueue } from "@/lib/latest-save-queue";
import { extractKnowledgeAssetIds, type KnowledgePageBodyV1 } from "@/modules/knowledge/domain";
import { knowledgeDocumentHref } from "@/modules/knowledge/paths";

const BLOCK_NOTE_PORTALS = { slashMenu: null } as const;

type SaveSnapshot = {
  revision: number;
  title: string;
  icon: string | null;
  iconAssetId: string | null;
  coverAssetId: string | null;
  coverPosition: number;
  body: KnowledgePageBodyV1;
};

export type KnowledgeEditorProps = {
  document: {
    id: string;
    gameId: string | null;
    parentId: string | null;
    title: string;
    icon: string | null;
    iconAssetId: string | null;
    coverAssetId: string | null;
    coverPosition: number;
    isHome: boolean;
    body: KnowledgePageBodyV1;
    updatedAt: string;
  };
  customEmojis: KnowledgeCustomEmoji[];
  onDeletedHref: string;
};

export function KnowledgeEditor({
  document,
  customEmojis,
  onDeletedHref,
}: KnowledgeEditorProps) {
  const router = useRouter();
  const { resolvedTheme } = useTheme();
  const [title, setTitle] = useState(document.title);
  const [icon, setIcon] = useState(document.icon);
  const [iconAssetId, setIconAssetId] = useState(document.iconAssetId);
  const [coverAssetId, setCoverAssetId] = useState(document.coverAssetId);
  const [coverPosition, setCoverPosition] = useState(document.coverPosition);
  const [repositioningCover, setRepositioningCover] = useState(false);
  const [draggingCover, setDraggingCover] = useState(false);
  const [saveState, setSaveState] = useState<"saved" | "dirty" | "saving" | "error" | "conflict">("saved");
  const [draft, setDraft] = useState<KnowledgeDraft>();
  const [deleting, setDeleting] = useState(false);
  const [copyingConflict, setCopyingConflict] = useState(false);
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const editorInputBoundaryRef = useRef<HTMLDivElement>(null);
  const revisionRef = useRef(0);
  const baseUpdatedAtRef = useRef(document.updatedAt);
  const latestMetadataRef = useRef({
    title: document.title,
    icon: document.icon,
    iconAssetId: document.iconAssetId,
    coverAssetId: document.coverAssetId,
    coverPosition: document.coverPosition,
  });
  const persistedMetadataRef = useRef({
    title: document.title,
    icon: document.icon,
    iconAssetId: document.iconAssetId,
    coverAssetId: document.coverAssetId,
    coverPosition: document.coverPosition,
  });
  const coverDragRef = useRef<{
    pointerId: number;
    startY: number;
    startPosition: number;
    height: number;
  } | null>(null);
  const coverPositionRef = useRef(document.coverPosition);
  const coverPositionBeforeEditRef = useRef(document.coverPosition);
  const queueRef = useRef<LatestSaveQueue<SaveSnapshot> | null>(null);
  const pendingSnapshotRef = useRef<SaveSnapshot | null>(null);
  const persistedAssetIdsRef = useRef(
    documentAssetIds(document.body, document.iconAssetId, document.coverAssetId),
  );

  const editor = useCreateBlockNote({
    schema: knowledgeEditorSchema,
    dictionary: ko,
    initialContent: document.body.blocks as (typeof knowledgeEditorSchema.PartialBlock)[],
    defaultStyles: false,
    domAttributes: {
      editor: {
        "aria-label": "문서 본문",
        "aria-multiline": "true",
      },
    },
    uploadFile,
    links: { HTMLAttributes: { rel: "noopener noreferrer" } },
  });
  const getEmojiPickerItems = useCallback(async (query: string) => {
    const defaultItems = await getDefaultReactEmojiPickerItems(editor, query);
    return [
      ...getCustomEmojiPickerItems(editor, customEmojis, query),
      ...defaultItems,
    ];
  }, [customEmojis, editor]);

  useEffect(() => {
    const queue = new LatestSaveQueue<SaveSnapshot>(async (snapshot) => {
      setSaveState("saving");
      let result: { document: { updatedAt: string } };
      try {
        result = await requestJson<{ document: { updatedAt: string } }>(
          `/api/v1/knowledge/documents/${document.id}`,
          {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              title: snapshot.title,
              icon: snapshot.icon,
              iconAssetId: snapshot.iconAssetId,
              coverAssetId: snapshot.coverAssetId,
              coverPosition: snapshot.coverPosition,
              body: snapshot.body,
              baseUpdatedAt: baseUpdatedAtRef.current,
            }),
          },
          "문서를 저장하지 못했습니다.",
        );
      } catch (error) {
        if (error instanceof ClientRequestError && error.status === 409) {
          throw new SaveConflictError();
        }
        throw error;
      }
      baseUpdatedAtRef.current = String(result.document.updatedAt);
      if (snapshot.revision === revisionRef.current) {
        const nextAssetIds = snapshotAssetIds(snapshot);
        const removedAssetIds = [...persistedAssetIdsRef.current].filter((id) => !nextAssetIds.has(id));
        persistedAssetIdsRef.current = nextAssetIds;
        void deleteUnusedAssets(removedAssetIds);
        const metadataChanged =
          snapshot.title !== persistedMetadataRef.current.title ||
          snapshot.icon !== persistedMetadataRef.current.icon ||
          snapshot.iconAssetId !== persistedMetadataRef.current.iconAssetId ||
          snapshot.coverAssetId !== persistedMetadataRef.current.coverAssetId ||
          snapshot.coverPosition !== persistedMetadataRef.current.coverPosition;
        persistedMetadataRef.current = {
          title: snapshot.title,
          icon: snapshot.icon,
          iconAssetId: snapshot.iconAssetId,
          coverAssetId: snapshot.coverAssetId,
          coverPosition: snapshot.coverPosition,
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
    queueRef.current = queue;
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      const pendingSnapshot = pendingSnapshotRef.current;
      pendingSnapshotRef.current = null;
      if (pendingSnapshot) queue.enqueue(pendingSnapshot);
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
    const flushWhenHidden = () => {
      if (globalThis.document.visibilityState === "hidden") enqueuePendingSave();
    };
    window.addEventListener("pagehide", enqueuePendingSave);
    globalThis.document.addEventListener("visibilitychange", flushWhenHidden);
    return () => {
      window.removeEventListener("pagehide", enqueuePendingSave);
      globalThis.document.removeEventListener("visibilitychange", flushWhenHidden);
    };
  });

  useEffect(() => {
    const boundary = editorInputBoundaryRef.current;
    if (!boundary) return;

    // Korean IME composition can bypass React's synthetic beforeinput handler.
    const handleBeforeInput = (event: Event) => {
      if (!(event instanceof InputEvent)) return;
      if (
        event.data !== "/" ||
        typeof event.inputType !== "string" ||
        !event.inputType.startsWith("insert")
      ) return;

      const currentBlock = editor.getTextCursorPosition().block;
      if (!Array.isArray(currentBlock.content) || currentBlock.content.length > 0) return;

      event.preventDefault();
      editor.getExtension(SuggestionMenu)?.openSuggestionMenu("/");
    };

    boundary.addEventListener("beforeinput", handleBeforeInput, true);
    return () => boundary.removeEventListener("beforeinput", handleBeforeInput, true);
  }, [editor]);

  useEffect(() => {
    const boundary = editorInputBoundaryRef.current;
    if (!boundary) return;

    let mousePosition: { x: number; y: number } | null = null;
    let restoreFrame: number | null = null;

    const rememberMousePosition = (event: MouseEvent) => {
      mousePosition = { x: event.clientX, y: event.clientY };
    };
    const clearMousePosition = () => {
      mousePosition = null;
      if (restoreFrame !== null) cancelAnimationFrame(restoreFrame);
      restoreFrame = null;
    };
    const restoreBlockSideMenu = () => {
      if (!mousePosition) return;
      if (restoreFrame !== null) cancelAnimationFrame(restoreFrame);
      restoreFrame = requestAnimationFrame(() => {
        restoreFrame = null;
        const position = mousePosition;
        if (!position) return;
        const target = globalThis.document.elementFromPoint(position.x, position.y);
        if (!target || !boundary.contains(target)) return;

        // BlockNote hides the side menu on keydown and normally restores it only
        // after the mouse moves. Reuse the stationary pointer position instead.
        target.dispatchEvent(new MouseEvent("mousemove", {
          bubbles: true,
          clientX: position.x,
          clientY: position.y,
          view: window,
        }));
      });
    };

    boundary.addEventListener("mousemove", rememberMousePosition);
    boundary.addEventListener("mouseleave", clearMousePosition);
    boundary.addEventListener("keydown", restoreBlockSideMenu);
    return () => {
      boundary.removeEventListener("mousemove", rememberMousePosition);
      boundary.removeEventListener("mouseleave", clearMousePosition);
      boundary.removeEventListener("keydown", restoreBlockSideMenu);
      if (restoreFrame !== null) cancelAnimationFrame(restoreFrame);
    };
  }, []);

  function scheduleSave(nextMetadata = latestMetadataRef.current) {
    latestMetadataRef.current = nextMetadata;
    revisionRef.current += 1;
    const revision = revisionRef.current;
    const snapshot = createSnapshot(revision, nextMetadata);
    pendingSnapshotRef.current = snapshot;
    setSaveState("dirty");
    void saveKnowledgeDraft({
      documentId: document.id,
      ...snapshot,
      baseUpdatedAt: baseUpdatedAtRef.current,
      savedAt: new Date().toISOString(),
    }).catch(() => undefined);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(enqueuePendingSave, 750);
  }

  function enqueuePendingSave() {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const snapshot = pendingSnapshotRef.current;
    const queue = queueRef.current;
    if (!snapshot || !queue) return;
    pendingSnapshotRef.current = null;
    queue.enqueue(snapshot);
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
    const result = await requestJson<{ asset: { url: string } }>(
      "/api/v1/knowledge/assets",
      { method: "POST", body: formData },
      "파일을 업로드하지 못했습니다.",
    );
    return String(result.asset.url);
  }

  async function uploadCover(file: File) {
    if (!file.type.startsWith("image/")) {
      toast.error("커버에는 이미지 파일만 사용할 수 있습니다.");
      return;
    }
    setUploadingCover(true);
    try {
      const url = await uploadFile(file);
      const assetId = url.split("/").at(-1) ?? null;
      const nextMetadata = {
        ...latestMetadataRef.current,
        coverAssetId: assetId,
        coverPosition: 50,
      };
      setCoverAssetId(assetId);
      updateCoverPosition(50);
      setRepositioningCover(false);
      scheduleSave(nextMetadata);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "커버를 업로드하지 못했습니다.");
    } finally {
      setUploadingCover(false);
    }
  }

  async function uploadIcon(file: File) {
    const contentType = file.type.split(";")[0].trim().toLowerCase();
    if (!["image/avif", "image/gif", "image/jpeg", "image/png", "image/webp"].includes(contentType)) {
      toast.error("페이지 아이콘은 PNG, JPG, GIF, WebP, AVIF 이미지만 사용할 수 있습니다.");
      return;
    }
    if (file.size === 0) {
      toast.error("내용이 있는 페이지 아이콘 이미지를 선택해 주세요.");
      return;
    }
    setUploadingIcon(true);
    try {
      const url = await uploadFile(file);
      const assetId = url.split("/").at(-1) ?? null;
      setIconAssetId(assetId);
      scheduleSave({ ...latestMetadataRef.current, iconAssetId: assetId });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "페이지 아이콘을 업로드하지 못했습니다.");
    } finally {
      setUploadingIcon(false);
    }
  }

  function recoverDraft() {
    if (!draft) return;
    editor.replaceBlocks(
      editor.document,
      draft.body.blocks as (typeof knowledgeEditorSchema.PartialBlock)[],
    );
    setTitle(draft.title);
    setIcon(draft.icon);
    setIconAssetId(draft.iconAssetId ?? null);
    setCoverAssetId(draft.coverAssetId);
    const recoveredCoverPosition = draft.coverPosition ?? document.coverPosition;
    updateCoverPosition(recoveredCoverPosition);
    latestMetadataRef.current = {
      title: draft.title,
      icon: draft.icon,
      iconAssetId: draft.iconAssetId ?? null,
      coverAssetId: draft.coverAssetId,
      coverPosition: recoveredCoverPosition,
    };
    setDraft(undefined);
    scheduleSave(latestMetadataRef.current);
    toast.success("임시 초안을 복구했습니다.");
  }

  async function discardDraft() {
    await deleteKnowledgeDraft(document.id);
    setDraft(undefined);
  }

  function updateCoverPosition(value: number) {
    const nextPosition = Math.min(100, Math.max(0, Math.round(value)));
    coverPositionRef.current = nextPosition;
    setCoverPosition(nextPosition);
  }

  function beginCoverRepositioning() {
    coverPositionBeforeEditRef.current = coverPositionRef.current;
    setRepositioningCover(true);
  }

  function cancelCoverRepositioning() {
    updateCoverPosition(coverPositionBeforeEditRef.current);
    setDraggingCover(false);
    setRepositioningCover(false);
  }

  function saveCoverPosition() {
    setDraggingCover(false);
    setRepositioningCover(false);
    if (coverPositionRef.current === latestMetadataRef.current.coverPosition) return;
    scheduleSave({
      ...latestMetadataRef.current,
      coverPosition: coverPositionRef.current,
    });
  }

  function startCoverDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (!repositioningCover || event.button !== 0) return;
    if ((event.target as HTMLElement).closest("[data-cover-controls]")) return;
    const height = event.currentTarget.getBoundingClientRect().height;
    if (height <= 0) return;
    coverDragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startPosition: coverPositionRef.current,
      height,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDraggingCover(true);
  }

  function moveCover(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = coverDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    updateCoverPosition(drag.startPosition - ((event.clientY - drag.startY) / drag.height) * 100);
  }

  function stopCoverDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (coverDragRef.current?.pointerId !== event.pointerId) return;
    coverDragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDraggingCover(false);
  }

  async function moveToTrash() {
    setDeleting(true);
    try {
      await requestJson(
        `/api/v1/knowledge/documents/${document.id}`,
        { method: "DELETE" },
        "문서를 휴지통으로 옮기지 못했습니다.",
      );
      await deleteKnowledgeDraft(document.id);
      toast.success("문서를 휴지통으로 옮겼습니다.");
      router.replace(onDeletedHref);
    } catch (error) {
      toast.error(getClientRequestMessage(error, "문서를 휴지통으로 옮기지 못했습니다."));
    } finally {
      setDeleting(false);
    }
  }

  async function preserveConflictCopy() {
    setCopyingConflict(true);
    try {
      const snapshot = createSnapshot(revisionRef.current, latestMetadataRef.current);
      const suffix = " (충돌 사본)";
      const result = await requestJson<{ document: { id: string; gameId: string | null } }>(
        "/api/v1/knowledge/documents",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            gameId: document.gameId,
            parentId: document.isHome ? document.id : document.parentId,
            title: `${snapshot.title.slice(0, 200 - suffix.length)}${suffix}`,
            icon: snapshot.icon,
            iconAssetId: snapshot.iconAssetId,
            coverAssetId: snapshot.coverAssetId,
            coverPosition: snapshot.coverPosition,
            body: snapshot.body,
          }),
        },
        "로컬 사본을 만들지 못했습니다.",
      );
      await deleteKnowledgeDraft(document.id);
      toast.success("내 변경 내용을 새 페이지로 보존했습니다.");
      router.push(knowledgeDocumentHref(result.document));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "로컬 사본을 만들지 못했습니다.");
      setCopyingConflict(false);
    }
  }

  const coverUrl = coverAssetId ? `/api/v1/knowledge/assets/${coverAssetId}` : null;

  return (
    <>
      <div className="knowledge-editor">
        <input
          ref={coverInputRef}
          type="file"
          accept="image/*"
          className="sr-only"
          aria-label="커버 이미지 선택"
          disabled={uploadingCover}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void uploadCover(file);
            event.currentTarget.value = "";
          }}
        />
        {coverUrl && (
          <div className="-mx-4 -mt-3 mb-7 sm:-mx-8 sm:-mt-5">
            <div
              className={`group relative h-48 select-none overflow-hidden rounded-xl border bg-muted sm:h-56 md:h-64 ${
                repositioningCover
                  ? draggingCover
                    ? "cursor-grabbing touch-none"
                    : "cursor-grab touch-none"
                  : ""
              }`}
              data-testid="document-cover"
              onPointerDown={startCoverDrag}
              onPointerMove={moveCover}
              onPointerUp={stopCoverDrag}
              onPointerCancel={stopCoverDrag}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- private authenticated asset route */}
              <img
                src={coverUrl}
                alt="문서 커버"
                className="pointer-events-none size-full object-cover"
                style={{ objectPosition: `center ${coverPosition}%` }}
                draggable={false}
              />
              <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/45 to-transparent" />
              {repositioningCover ? (
                <div
                  className="absolute inset-x-3 bottom-3 flex flex-wrap items-center gap-2 rounded-xl border border-white/15 bg-black/75 p-2 text-xs text-white shadow-lg backdrop-blur"
                  data-cover-controls
                >
                  <span className="flex min-w-40 flex-1 items-center gap-1.5">
                    <MoveVertical className="size-4" /> 이미지를 위아래로 드래그하세요
                  </span>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={coverPosition}
                    onChange={(event) => updateCoverPosition(Number(event.target.value))}
                    className="w-28 accent-white"
                    aria-label="커버 세로 위치"
                  />
                  <Button type="button" size="xs" variant="ghost" className="text-white hover:bg-white/15 hover:text-white" onClick={cancelCoverRepositioning}>
                    <X /> 취소
                  </Button>
                  <Button type="button" size="xs" variant="secondary" onClick={saveCoverPosition}>
                    <Check /> 완료
                  </Button>
                </div>
              ) : (
                <div
                  className="absolute right-3 top-3 flex items-center gap-1.5 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
                  data-cover-controls
                >
                  <Button type="button" size="xs" variant="secondary" className="shadow-sm" onClick={beginCoverRepositioning}>
                    <MoveVertical /> 위치 조정
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    variant="secondary"
                    className="shadow-sm"
                    disabled={uploadingCover}
                    onClick={() => coverInputRef.current?.click()}
                  >
                    {uploadingCover ? <Loader2 className="animate-spin" /> : <ImagePlus />}
                    교체
                  </Button>
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="secondary"
                    className="shadow-sm"
                    onClick={() => {
                      const nextMetadata = {
                        ...latestMetadataRef.current,
                        coverAssetId: null,
                        coverPosition: 50,
                      };
                      setCoverAssetId(null);
                      updateCoverPosition(50);
                      scheduleSave(nextMetadata);
                    }}
                    aria-label="커버 제거"
                  >
                    <Trash2 />
                  </Button>
                </div>
              )}
              {uploadingCover && (
                <div className="absolute inset-0 grid place-items-center bg-black/35 text-sm text-white" role="status">
                  <span className="flex items-center gap-2 rounded-full bg-black/65 px-3 py-1.5"><Loader2 className="size-4 animate-spin" /> 커버 업로드 중</span>
                </div>
              )}
            </div>
          </div>
        )}

        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KnowledgeIconPicker
              value={icon ?? ""}
              imageAssetId={iconAssetId}
              uploadingImage={uploadingIcon}
              onImageUpload={(file) => void uploadIcon(file)}
              onImageRemove={() => {
                setIconAssetId(null);
                scheduleSave({ ...latestMetadataRef.current, iconAssetId: null });
              }}
              onValueChange={(value) => {
                setIcon(value);
                setIconAssetId(null);
                scheduleSave({
                  ...latestMetadataRef.current,
                  icon: value,
                  iconAssetId: null,
                });
              }}
              label="페이지 아이콘 선택"
              placeholder="📄"
            />
            {!coverUrl && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={uploadingCover}
                onClick={() => coverInputRef.current?.click()}
              >
                {uploadingCover ? <Loader2 className="animate-spin" /> : <ImagePlus />}
                커버 추가
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
            <SaveStateIcon state={saveState} />
            <span>{saveStateLabel(saveState)}</span>
            {saveState === "conflict" && (
              <>
                <Button
                  type="button"
                  variant="default"
                  size="xs"
                  disabled={copyingConflict}
                  onClick={() => void preserveConflictCopy()}
                >
                  {copyingConflict ? <Loader2 className="animate-spin" /> : <CopyPlus />} 내 변경 사본 만들기
                </Button>
                <Button type="button" variant="outline" size="xs" onClick={() => window.location.reload()}>
                  <RotateCcw /> 서버 버전 열기
                </Button>
              </>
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
          className="mb-5 h-auto cursor-text rounded-none border-0 bg-transparent px-0 py-2 font-heading text-3xl font-semibold tracking-[-0.04em] caret-foreground shadow-none placeholder:text-muted-foreground/50 focus-visible:ring-0 dark:bg-transparent md:text-4xl"
          aria-label="문서 제목"
          placeholder="제목 없음"
          maxLength={200}
        />

        <div ref={editorInputBoundaryRef}>
          <BlockNoteView
            editor={editor}
            theme={resolvedTheme === "dark" ? "dark" : "light"}
            portalElements={BLOCK_NOTE_PORTALS}
            emojiPicker={false}
            onChange={() => scheduleSave()}
            data-testid="knowledge-block-editor"
          >
            <GridSuggestionMenuController
              triggerCharacter=":"
              columns={10}
              minQueryLength={2}
              getItems={getEmojiPickerItems}
            />
          </BlockNoteView>
        </div>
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

function snapshotAssetIds(snapshot: SaveSnapshot) {
  return documentAssetIds(snapshot.body, snapshot.iconAssetId, snapshot.coverAssetId);
}

function documentAssetIds(
  body: KnowledgePageBodyV1,
  iconAssetId: string | null,
  coverAssetId: string | null,
) {
  const ids = extractKnowledgeAssetIds(body);
  if (iconAssetId) ids.add(iconAssetId);
  if (coverAssetId) ids.add(coverAssetId);
  return ids;
}

async function deleteUnusedAssets(assetIds: string[]) {
  await Promise.all(assetIds.map(async (assetId) => {
    try {
      await requestJson(
        `/api/v1/knowledge/assets/${assetId}`,
        { method: "DELETE" },
        "미사용 첨부파일을 정리하지 못했습니다.",
      );
    } catch (error) {
      if (error instanceof ClientRequestError && (error.status === 404 || error.status === 409)) return;
      throw error;
    }
  })).catch(() => undefined);
}
