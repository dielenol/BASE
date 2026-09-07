import "fake-indexeddb/auto";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  clearKnowledgeDraftsForTests,
  deleteKnowledgeDraft,
  getKnowledgeDraft,
  saveKnowledgeDraft,
} from "@/lib/knowledge-drafts";

afterEach(async () => {
  vi.restoreAllMocks();
  await clearKnowledgeDraftsForTests();
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase("life-os-knowledge");
    request.addEventListener("success", () => resolve(), { once: true });
    request.addEventListener("error", () => reject(request.error), { once: true });
    request.addEventListener("blocked", () => reject(new Error("Draft storage still has open connections.")), { once: true });
  });
});

describe("knowledge drafts", () => {
  it("closes the connection even when storing a draft fails", async () => {
    vi.spyOn(IDBObjectStore.prototype, "put").mockImplementationOnce(() => {
      throw new DOMException("Quota exceeded", "QuotaExceededError");
    });

    await expect(saveKnowledgeDraft({
      documentId: "failed-document",
      title: "저장 실패",
      icon: null,
      iconAssetId: null,
      coverAssetId: null,
      body: { version: 1, blocks: [] },
      baseUpdatedAt: "2026-07-22T00:00:00.000Z",
      savedAt: "2026-07-22T00:00:01.000Z",
    })).rejects.toThrow("Quota exceeded");
  });

  it("stores, restores and removes a local draft", async () => {
    const draft = {
      documentId: "document-1",
      draftId: "draft-1",
      title: "PALWORLD",
      icon: "🎮",
      iconAssetId: null,
      coverAssetId: null,
      coverPosition: 32,
      body: { version: 1 as const, blocks: [{ type: "paragraph", content: "초안" }] },
      baseUpdatedAt: "2026-07-22T00:00:00.000Z",
      savedAt: "2026-07-22T00:00:01.000Z",
    };
    await saveKnowledgeDraft(draft);
    expect(await getKnowledgeDraft(draft.documentId)).toEqual(draft);
    await deleteKnowledgeDraft(draft.documentId);
    expect(await getKnowledgeDraft(draft.documentId)).toBeUndefined();
  });

  it("only removes the draft version that was saved to the server", async () => {
    const draft = {
      documentId: "document-1",
      draftId: "draft-2",
      title: "PALWORLD",
      icon: "🎮",
      iconAssetId: null,
      coverAssetId: null,
      coverPosition: 32,
      body: { version: 1 as const, blocks: [{ type: "paragraph", content: "최신 초안" }] },
      baseUpdatedAt: "2026-07-22T00:00:00.000Z",
      savedAt: "2026-07-22T00:00:02.000Z",
    };
    await saveKnowledgeDraft(draft);

    expect(await deleteKnowledgeDraft(draft.documentId, {
      draftId: "draft-1",
      savedAt: "2026-07-22T00:00:01.000Z",
    }))
      .toBe(false);
    expect(await getKnowledgeDraft(draft.documentId)).toEqual(draft);

    expect(await deleteKnowledgeDraft(draft.documentId, draft)).toBe(true);
    expect(await getKnowledgeDraft(draft.documentId)).toBeUndefined();
  });

  it("removes a matching legacy draft without deleting a newer replacement", async () => {
    const legacyDraft = {
      documentId: "document-1",
      title: "PALWORLD",
      icon: "🎮",
      iconAssetId: null,
      coverAssetId: null,
      coverPosition: 32,
      body: { version: 1 as const, blocks: [{ type: "paragraph", content: "구버전 초안" }] },
      baseUpdatedAt: "2026-07-22T00:00:00.000Z",
      savedAt: "2026-07-22T00:00:01.000Z",
    };
    await saveKnowledgeDraft(legacyDraft);

    expect(await deleteKnowledgeDraft(legacyDraft.documentId, {
      savedAt: "2026-07-22T00:00:00.000Z",
    })).toBe(false);
    expect(await getKnowledgeDraft(legacyDraft.documentId)).toEqual(legacyDraft);

    expect(await deleteKnowledgeDraft(legacyDraft.documentId, legacyDraft)).toBe(true);
    expect(await getKnowledgeDraft(legacyDraft.documentId)).toBeUndefined();
  });
});
