import "fake-indexeddb/auto";

import { afterEach, describe, expect, it } from "vitest";

import {
  clearKnowledgeDraftsForTests,
  deleteKnowledgeDraft,
  getKnowledgeDraft,
  saveKnowledgeDraft,
} from "@/lib/knowledge-drafts";

afterEach(() => clearKnowledgeDraftsForTests());

describe("knowledge drafts", () => {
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
