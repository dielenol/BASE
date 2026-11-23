/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ThinkingProposal } from "@/modules/thinking/types";

import { ThinkingProposalReview } from "./thinking-proposal";

const api = "/api/v1/projects/project-one/thinking";
const proposal: ThinkingProposal = {
  id: "proposal-one",
  projectId: "project-one",
  runId: "run-one",
  status: "pending",
  createdAt: "2026-11-05T00:00:00.000Z",
  application: null,
  context: {
    scope: "thinking",
    projectId: "project-one",
    projectName: "테스트 프로젝트",
    sources: [{ thoughtId: "source", title: "기록 원문", revision: "r1", mode: "summary", text: "기록을 먼저 남긴다.", originalLength: 50 }],
  },
  payload: {
    thoughts: [{ key: "draft", title: "기록 흐름의 결정", kind: "decision", content: "첫 화면에 입력창을 둔다.", summary: "먼저 입력한다." }],
    relations: [{ key: "related", from: "source", to: "draft", kind: "extends" }],
  },
};

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe("생각 제안 검토", () => {
  it("관계만 저장한 과거 제안을 다시 열어 당시 원문 맥락을 읽을 수 있다", async () => {
    const relationOnly: ThinkingProposal = {
      ...proposal,
      status: "applied",
      application: { thoughtIds: [], relationIds: ["saved-link"], thoughtMap: {} },
      context: {
        ...proposal.context,
        sources: [
          ...proposal.context.sources,
          { thoughtId: "second", title: "관찰 노트", revision: "r2", mode: "excerpt", text: "입력이 밀렸던 첫날의 기록.", originalLength: 45 },
        ],
      },
      payload: { thoughts: [], relations: [{ key: "related", from: "source", to: "second", kind: "supports" }] },
    };
    const fetchProposal = vi.fn(async () => Response.json({ proposal: relationOnly }));
    vi.stubGlobal("fetch", fetchProposal);
    const user = userEvent.setup();
    render(createElement(ThinkingProposalReview, { api, proposalId: proposal.id, userId: "tester", onApplied: vi.fn(), onRead: vi.fn() }));

    await user.click(screen.getByRole("button", { name: "AI 제안 검토" }));
    expect(await screen.findByRole("region", { name: "제안 저장 결과" })).toHaveTextContent("생각 0개 · 관계 1개 저장됨");
    expect(screen.queryByText("입력이 밀렸던 첫날의 기록.")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "제안에 사용한 맥락" }));
    expect(screen.getByText("관찰 노트 · 선택 단락")).toBeVisible();
    expect(screen.getByText("입력이 밀렸던 첫날의 기록.")).toBeVisible();
    expect(screen.getByText("기록을 먼저 남긴다.")).toBeVisible();
    expect(fetchProposal).toHaveBeenCalledOnce();
  });

  it("끝점에 포함된 새 생각을 해제하면 관계가 해제되고 저장할 수 없다", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ proposal })));
    const user = userEvent.setup();
    render(createElement(ThinkingProposalReview, { api, proposalId: proposal.id, userId: "tester", onApplied: vi.fn(), onRead: vi.fn() }));

    await user.click(screen.getByRole("button", { name: "AI 제안 검토" }));
    const thought = await screen.findByRole("checkbox", { name: /생각 추가.*기록 흐름의 결정/ });
    const relation = screen.getByRole("checkbox", { name: /관계 추가/ });
    expect(relation).toBeChecked();

    await user.click(thought);
    expect(relation).not.toBeChecked();
    expect(relation).toBeDisabled();
    expect(screen.getByRole("button", { name: "선택한 제안 저장" })).toBeDisabled();
  });

  it("저장 결과는 객체 기본 속성과 이름이 같은 미선택 제안을 제외한다", async () => {
    const pendingProposal: ThinkingProposal = {
      ...proposal,
      payload: {
        thoughts: [
          { key: "constructor", kind: "decision", title: "선택하지 않은 결정", content: "결정 본문", summary: "" },
          { key: "toString", kind: "note", title: "선택하지 않은 메모", content: "메모 본문", summary: "" },
          { key: "saved", kind: "note", title: "선택한 생각", content: "생각 본문", summary: "" },
        ],
        relations: [],
      },
    };
    const result = { thoughtIds: ["saved-thought"], relationIds: [], thoughtMap: { saved: "saved-thought" } };
    const onRead = vi.fn();
    let submittedSelection: unknown;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/apply")) {
        submittedSelection = JSON.parse(String(init?.body));
        return Response.json({ result });
      }
      return Response.json({ proposal: submittedSelection ? { ...pendingProposal, status: "applied", application: result } : pendingProposal });
    }));
    const user = userEvent.setup();
    render(createElement(ThinkingProposalReview, { api, proposalId: proposal.id, userId: "tester", onApplied: vi.fn(), onRead }));

    await user.click(screen.getByRole("button", { name: "AI 제안 검토" }));
    await user.click(await screen.findByRole("checkbox", { name: /선택하지 않은 결정/ }));
    await user.click(screen.getByRole("checkbox", { name: /선택하지 않은 메모/ }));
    await user.click(screen.getByRole("button", { name: "선택한 제안 1개 저장" }));

    const receipt = within(await screen.findByRole("region", { name: "제안 저장 결과" }));
    expect(submittedSelection).toMatchObject({ thoughtKeys: ["saved"], relationKeys: [] });
    expect(receipt.queryByRole("button", { name: /선택하지 않은/ })).not.toBeInTheDocument();
    expect(receipt.queryByText(/결정은 저장한 생각을 열어/)).not.toBeInTheDocument();
    await user.click(receipt.getByRole("button", { name: "선택한 생각" }));
    expect(onRead).toHaveBeenCalledWith("saved-thought");
  });

  it("저장 응답이 끊겨도 같은 요청 ID로 다시 반영하고 결정은 미확정으로 안내한다", async () => {
    const requests: unknown[] = [];
    const onApplied = vi.fn();
    const onRead = vi.fn();
    const result = { thoughtIds: ["saved-draft"], relationIds: ["saved-link"], thoughtMap: { draft: "saved-draft" } };
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/apply")) {
        requests.push(JSON.parse(String(init?.body)));
        if (requests.length === 1) throw new TypeError("응답 유실");
        return Response.json({ result });
      }
      return Response.json({ proposal: requests.length > 1 ? { ...proposal, status: "applied", application: result } : proposal });
    }));
    const user = userEvent.setup();
    render(createElement(ThinkingProposalReview, { api, proposalId: proposal.id, userId: "tester", onApplied, onRead }));

    await user.click(screen.getByRole("button", { name: "AI 제안 검토" }));
    await user.click(await screen.findByRole("button", { name: "선택한 제안 2개 저장" }));
    const retry = await screen.findByRole("button", { name: "같은 선택으로 저장 다시 확인" });
    expect(screen.getByRole("checkbox", { name: /생각 추가.*기록 흐름의 결정/ })).toBeDisabled();
    await user.click(retry);

    expect(await screen.findByRole("region", { name: "제안 저장 결과" })).toHaveTextContent("생각 1개 · 관계 1개 저장됨");
    expect(requests).toEqual([
      { requestId: expect.any(String), thoughtKeys: ["draft"], relationKeys: ["related"] },
      requests[0],
    ]);
    await waitFor(() => expect(onApplied).toHaveBeenCalledOnce());
    await user.click(screen.getByRole("button", { name: /미확정 결정 보기/ }));
    expect(onRead).toHaveBeenCalledWith("saved-draft");
  });
});
