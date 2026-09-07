import { openDB } from "idb";

import type { KnowledgePageBodyV1 } from "@/modules/knowledge/domain";

const DATABASE_NAME = "life-os-knowledge";
const STORE_NAME = "drafts";

export type KnowledgeDraft = {
  documentId: string;
  draftId?: string;
  title: string;
  icon: string | null;
  iconAssetId: string | null;
  coverAssetId: string | null;
  coverPosition?: number;
  body: KnowledgePageBodyV1;
  baseUpdatedAt: string;
  savedAt: string;
};

type KnowledgeDraftVersion = Pick<KnowledgeDraft, "draftId" | "savedAt">;

function database() {
  return openDB(DATABASE_NAME, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "documentId" });
      }
    },
  });
}

export async function getKnowledgeDraft(documentId: string) {
  const db = await database();
  try {
    return await db.get(STORE_NAME, documentId) as KnowledgeDraft | undefined;
  } finally {
    db.close();
  }
}

export async function saveKnowledgeDraft(draft: KnowledgeDraft) {
  const db = await database();
  try {
    await db.put(STORE_NAME, draft);
  } finally {
    db.close();
  }
}

export async function deleteKnowledgeDraft(
  documentId: string,
  expectedVersion?: KnowledgeDraftVersion,
) {
  const db = await database();
  try {
    if (expectedVersion === undefined) {
      await db.delete(STORE_NAME, documentId);
      return true;
    }

    const transaction = db.transaction(STORE_NAME, "readwrite");
    const draft = await transaction.store.get(documentId) as KnowledgeDraft | undefined;
    const versionMatches = expectedVersion.draftId
      ? draft?.draftId === expectedVersion.draftId
      : draft?.draftId === undefined && draft?.savedAt === expectedVersion.savedAt;
    if (!versionMatches) {
      await transaction.done;
      return false;
    }

    await transaction.store.delete(documentId);
    await transaction.done;
    return true;
  } finally {
    db.close();
  }
}

export async function clearKnowledgeDraftsForTests() {
  const db = await database();
  try {
    await db.clear(STORE_NAME);
  } finally {
    db.close();
  }
}
