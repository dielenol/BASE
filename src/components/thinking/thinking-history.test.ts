/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement } from "react";
import { afterEach, expect, it, vi } from "vitest";

import type { KnowledgePageBodyV1 } from "@/modules/knowledge/domain";
import { thinkingDocumentText } from "@/modules/thinking/text";
import type { ThinkingDetail, ThinkingSourceSnapshot } from "@/modules/thinking/types";

import { ThinkingHistory } from "./thinking-history";

vi.mock("./thought-body-loader", () => ({
  ThoughtBodyLoader: ({ body }: { body: KnowledgePageBodyV1 }) => createElement("p", null, thinkingDocumentText(body)),
}));

afterEach(cleanup);

it("원문을 고치고 결정을 철회한 뒤에도 확정 당시 본문, 요약, 근거를 읽는다", async () => {
  const at = "2026-11-05T00:10:00.000Z";
  const later = "2026-11-05T00:35:00.000Z";
  const body = (content: string): KnowledgePageBodyV1 => ({ version: 1, blocks: [{ type: "paragraph", content }] });
  const oldSource: ThinkingSourceSnapshot = {
    thoughtId: "32f92496-de04-43fb-b2b0-c0289af7c079",
    revision: "a".repeat(32),
    title: "당시 관찰 기록",
    mode: "excerpt",
    text: "오전 실험의 근거 문장",
    originalLength: 45,
  };
  const detail: ThinkingDetail = {
    thought: {
      id: "decision",
      title: "수정된 결정",
      icon: null,
      iconAssetId: null,
      kind: "decision",
      summary: "수정된 원문의 요약",
      revision: "b".repeat(32),
      decisionStatus: "unconfirmed",
      decisionNeedsReview: false,
      createdAt: at,
      updatedAt: later,
    },
    document: {
      id: "decision", gameId: null, parentId: null, title: "수정된 결정", icon: null,
      iconAssetId: null, coverAssetId: null, coverPosition: 50, isHome: false,
      body: body("나중에 변경된 원문"), updatedAt: later, deletedAt: null,
    },
    links: [],
    customEmojis: [],
    fullText: "나중에 변경된 원문",
    sources: [{ id: "new-source", createdAt: later, snapshot: { ...oldSource, title: "나중에 추가된 근거", text: "나중에 확인된 사실" } }],
    events: [
      { id: "withdrawn", type: "decision_withdrawn", projectId: "project", createdAt: later, payload: {} },
      { id: "confirmed", type: "decision_confirmed", projectId: "project", createdAt: at, payload: {
        title: "확정했던 결정", body: body("오전에 확정한 원문"), summary: "확정할 때 적어 둔 요약", sources: [oldSource],
      } },
    ],
  };
  const user = userEvent.setup();
  render(createElement(ThinkingHistory, { detail, timeZone: "Asia/Seoul" }));

  expect(screen.getByText("사용자 결정 철회")).toBeVisible();
  expect(screen.getByText(/9:10/)).toHaveAttribute("datetime", at);
  expect(screen.getByText(/9:35/)).toHaveAttribute("datetime", later);
  expect(screen.queryByText("오전에 확정한 원문")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "확정 당시 기록 보기" }));
  const savedBody = screen.getByRole("region", { name: "확정 당시 본문" });
  const savedSummary = screen.getByRole("region", { name: "확정 당시 요약" });
  const savedEvidence = screen.getByRole("region", { name: "확정 당시 근거" });
  expect(within(savedBody).getByText("오전에 확정한 원문")).toBeVisible();
  expect(within(savedSummary).getByText("확정할 때 적어 둔 요약")).toBeVisible();
  expect(within(savedEvidence).getByText("오전 실험의 근거 문장")).toBeVisible();
  expect(screen.queryByText("나중에 변경된 원문")).not.toBeInTheDocument();
  expect(screen.queryByText("수정된 원문의 요약")).not.toBeInTheDocument();
  expect(within(savedEvidence).queryByText("나중에 확인된 사실")).not.toBeInTheDocument();
});
