import "server-only";

import { getDb } from "@/db/client";
import { PublicHttpError } from "@/lib/errors";
import { normalizeKnowledgeBody } from "@/modules/knowledge/domain";
import {
  THINKING_CONTEXT_MAX_CHARS,
  thinkingContextSelectionSchema,
} from "@/modules/thinking/schemas";
import { getLinkedThoughtRows, getOwnedThinkingProject, type ThinkingTransaction } from "@/modules/thinking/storage";
import { thinkingDocumentText } from "@/modules/thinking/text";
import type { ThinkingContext, ThinkingContextSelection, ThinkingSourceSnapshot } from "@/modules/thinking/types";

export async function snapshotThinkingContext(
  tx: ThinkingTransaction,
  userId: string,
  projectId: string,
  selection: ThinkingContextSelection[],
): Promise<ThinkingContext> {
  const requested = thinkingContextSelectionSchema.parse(selection);
  const project = await getOwnedThinkingProject(tx, userId, projectId);
  const rows = requested.length > 0
    ? await getLinkedThoughtRows(tx, userId, projectId, requested.map(({ thoughtId }) => thoughtId))
    : [];
  const byId = new Map(rows.map((row) => [row.id, row]));
  let totalChars = 0;
  const sources = requested.map((selected): ThinkingSourceSnapshot => {
    const thought = byId.get(selected.thoughtId);
    if (!thought || thought.revision !== selected.revision) {
      throw new PublicHttpError(409, "THINKING_CONTEXT_STALE", "원문 또는 프로젝트 연결이 변경되었습니다. 맥락을 다시 선택해 주세요.", { thoughtId: selected.thoughtId });
    }
    const fullText = thinkingDocumentText(normalizeKnowledgeBody(thought.document.body));
    let text: string;
    if (selected.mode === "summary") {
      text = thought.summary;
      if (!text.trim()) throw new PublicHttpError(422, "THINKING_SUMMARY_REQUIRED", "요약을 먼저 작성하거나 다른 범위를 선택해 주세요.", { thoughtId: thought.id });
    } else if (selected.mode === "excerpt") {
      text = selected.excerpt;
      if (!fullText.includes(text)) {
        throw new PublicHttpError(422, "THINKING_EXCERPT_MISMATCH", "선택한 문구가 현재 원문에 없습니다.", { thoughtId: thought.id });
      }
    } else {
      text = fullText;
      if (!text.trim()) throw new PublicHttpError(422, "THINKING_TEXT_REQUIRED", "전달할 본문이 없습니다. 내용을 작성하거나 다른 범위를 선택해 주세요.", { thoughtId: thought.id });
    }
    totalChars += text.length;
    if (totalChars > THINKING_CONTEXT_MAX_CHARS) {
      throw new PublicHttpError(422, "THINKING_CONTEXT_TOO_LARGE", "선택한 맥락이 너무 깁니다. 전달할 범위를 줄여 주세요.", { maxChars: THINKING_CONTEXT_MAX_CHARS });
    }
    return { thoughtId: thought.id, title: thought.title, revision: thought.revision, mode: selected.mode, text, originalLength: fullText.length };
  });
  return { scope: "thinking", projectId, projectName: project.name, sources };
}

export function previewThinkingContext(userId: string, projectId: string, selection: ThinkingContextSelection[]) {
  return getDb().transaction((tx) => snapshotThinkingContext(tx, userId, projectId, selection),
    { isolationLevel: "repeatable read", accessMode: "read only" });
}
