/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement, type ComponentProps } from "react";
import { afterEach, expect, it, vi } from "vitest";

import type { KnowledgePageBodyV1 } from "@/modules/knowledge/domain";
import { thinkingDocumentText } from "@/modules/thinking/text";
import type { ThinkingDetail as ThinkingDetailData, ThinkingWorkspace } from "@/modules/thinking/types";

import { ThinkingDetail } from "./thinking-detail";

vi.mock("@/components/knowledge-editor-loader", () => ({
  KnowledgeEditorLoader: () => createElement("input", { "aria-label": "문서 제목 편집" }),
}));
vi.mock("./thinking-ai", () => ({
  ThinkingAi: () => createElement("button", null, "BASE AI와 생각하기"),
}));
vi.mock("./thought-body-loader", () => ({
  ThoughtBodyLoader: ({ body }: { body: KnowledgePageBodyV1 }) => createElement("p", null, thinkingDocumentText(body)),
}));

afterEach(cleanup);

const at = "2026-11-05T00:10:00.000Z";
const project = { id: "project", name: "기록 프로젝트", icon: "folder", color: "#2563eb" } as const;
const detail: ThinkingDetailData = {
  thought: {
    id: "decision",
    title: "관찰 결과로 남긴 결정",
    icon: null,
    iconAssetId: null,
    kind: "decision",
    summary: "관찰 요약",
    revision: "a".repeat(32),
    decisionStatus: "unconfirmed",
    decisionNeedsReview: false,
    createdAt: at,
    updatedAt: at,
  },
  document: {
    id: "decision", gameId: null, parentId: null, title: "관찰 결과로 남긴 결정", icon: null,
    iconAssetId: null, coverAssetId: null, coverPosition: 50, isHome: false,
    body: { version: 1, blocks: [{ type: "paragraph", content: "보관된 원문 내용" }] }, updatedAt: at, deletedAt: null,
  },
  links: [{ id: "link", project }],
  customEmojis: [],
  fullText: "보관된 원문 내용",
  sources: [],
  events: [{ id: "event", type: "thought_created", projectId: "project", createdAt: at, payload: {} }],
};
const workspace: ThinkingWorkspace = {
  project,
  thoughts: [detail.thought, { ...detail.thought, id: "neighbor", title: "연결된 다른 생각" }],
  relations: [{ id: "relation", fromThoughtId: detail.thought.id, toThoughtId: "neighbor", kind: "related", createdAt: at }],
};
const trashed: ThinkingDetailData = { ...detail, document: { ...detail.document, deletedAt: at } };
const props = {
  api: "/api/v1/projects/project/thinking",
  workspace,
  userId: "user",
  timeZone: "Asia/Seoul",
  editing: false,
  refreshing: false,
  onEditing: vi.fn(),
  onClose: vi.fn(),
  onSelect: vi.fn(),
  onChanged: vi.fn(),
  onRemoved: vi.fn(),
} satisfies Omit<ComponentProps<typeof ThinkingDetail>, "detail">;

it("저장 결과에서 휴지통 원문을 다시 열면 본문과 이력만 읽을 수 있다", async () => {
  const user = userEvent.setup();
  render(createElement(ThinkingDetail, { ...props, detail: trashed }));

  expect(screen.getByRole("status")).toHaveTextContent("휴지통 보관 원문 · 읽기 전용");
  expect(screen.getByRole("link", { name: "지식 휴지통 열기" })).toHaveAttribute("href", "/knowledge?trash=1");
  expect(screen.getByText("보관된 원문 내용")).toBeVisible();
  expect(screen.getByText("관찰 요약")).toBeVisible();
  for (const label of ["원문 편집", "요약 편집", "사용자 결정 확정", "BASE AI와 생각하기"]) {
    expect(screen.queryByRole("button", { name: label })).not.toBeInTheDocument();
  }

  await user.click(screen.getByRole("tab", { name: /연결/ }));
  expect(screen.getByText(project.name)).toBeVisible();
  expect(screen.getByRole("button", { name: /연결된 다른 생각/ })).toBeEnabled();
  for (const label of ["연결 해제", "관계 추가", "연결된 다른 생각 관계 해제", "원본을 휴지통으로"]) {
    expect(screen.queryByRole("button", { name: label })).not.toBeInTheDocument();
  }

  await user.click(screen.getByRole("tab", { name: "이력" }));
  expect(screen.getByText("생각 원문 기록")).toBeVisible();
});

it("편집 중 새로 받은 원문이 휴지통 상태면 편집기가 즉시 읽기 화면으로 전환된다", () => {
  const { rerender } = render(createElement(ThinkingDetail, { ...props, detail, editing: true }));
  expect(screen.getByRole("textbox", { name: "문서 제목 편집" })).toBeVisible();
  expect(screen.getByRole("tab", { name: "이력" })).toBeDisabled();

  rerender(createElement(ThinkingDetail, { ...props, detail: trashed, editing: true }));
  expect(screen.queryByRole("textbox", { name: "문서 제목 편집" })).not.toBeInTheDocument();
  expect(screen.getByText("보관된 원문 내용")).toBeVisible();
  expect(screen.getByRole("tab", { name: "이력" })).toBeEnabled();
});
