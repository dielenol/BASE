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
});
