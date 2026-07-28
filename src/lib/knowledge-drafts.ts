import { openDB } from "idb";

import type { KnowledgePageBodyV1 } from "@/modules/knowledge/domain";

const DATABASE_NAME = "life-os-knowledge";
const STORE_NAME = "drafts";

export type KnowledgeDraft = {
  documentId: string;
  title: string;
  icon: string | null;
  iconAssetId: string | null;
  coverAssetId: string | null;
  coverPosition?: number;
  body: KnowledgePageBodyV1;
  baseUpdatedAt: string;
  savedAt: string;
};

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
  return (await (await database()).get(STORE_NAME, documentId)) as KnowledgeDraft | undefined;
}

export async function saveKnowledgeDraft(draft: KnowledgeDraft) {
  await (await database()).put(STORE_NAME, draft);
}

export async function deleteKnowledgeDraft(documentId: string) {
  await (await database()).delete(STORE_NAME, documentId);
}

export async function clearKnowledgeDraftsForTests() {
  await (await database()).clear(STORE_NAME);
}
