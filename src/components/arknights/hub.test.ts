/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement as h } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ArknightsAccountState } from "@/modules/arknights/state";

vi.mock("@/lib/client-request", async () => ({ ...await vi.importActual("@/lib/client-request"), requestJson: vi.fn() }));
vi.mock("@/modules/arknights/planning", () => ({ calculateTrainingPlan: () => ({ goals: [], materials: [], experience: { required: 0, missing: 0, owned: 0 }, crafting: [], farmNeeds: [], warnings: [] }) }));
vi.mock("@/components/arknights/roster", () => ({ GoalDialog: () => null, RosterPanel: ({ state, onChange, disabled }: { state: ArknightsAccountState; onChange: (state: ArknightsAccountState) => void; disabled: boolean }) => h("div", null, h("p", null, `예산 ${state.budget.orundum}`), h("button", { disabled, onClick: () => onChange({ ...state, budget: { ...state.budget, orundum: state.budget.orundum + 600 } }) }, "계정 편집") ) }));
vi.mock("@/components/arknights/training", () => ({ TrainingPanel: () => null }));
vi.mock("@/components/arknights/future", () => ({ FuturePanel: () => null }));
vi.mock("@/components/arknights/notes", () => ({ NotesPanel: () => null }));
vi.mock("@/components/arknights/recruitment", () => ({ RecruitmentDialog: () => null }));

import { ArknightsHub } from "@/components/arknights-hub";
import { ClientRequestError, requestJson } from "@/lib/client-request";
import type { ArknightsCatalog } from "@/modules/arknights/catalog-types";
import { createEmptyArknightsAccount } from "@/modules/arknights/state";

const catalog: ArknightsCatalog = { schemaVersion: 1, server: "KR", fetchedAt: "2026-10-23T00:00:00Z", sourceUpdatedAt: null, sources: [], operators: [], items: [], recruitmentTags: [], activities: [], limitations: [], level: { maxLevel: [], experience: [], lmd: [], promotionLmd: [] }, farming: { server: "KR", fetchedAt: "2026-10-23T00:00:00Z", source: "test", stages: [] } };
const updatedAt = "2026-10-22T00:00:00.000Z";
function setup() { render(h(ArknightsHub, { initialAccount: { state: createEmptyArknightsAccount(), updatedAt }, catalog, legacyRecords: [], notes: null })); }
async function edit() { await userEvent.click(screen.getByRole("tab", { name: "오퍼레이터" })); await userEvent.click(screen.getByRole("button", { name: "계정 편집" })); }
beforeEach(() => { vi.clearAllMocks(); });
afterEach(cleanup);

describe("Arknights explicit account saving", () => {
  it("retains the draft after a failed save and retries using the original revision", async () => {
    vi.mocked(requestJson).mockRejectedValueOnce(new ClientRequestError({ message: "네트워크 오류", kind: "network" }));
    setup(); await edit();
    await userEvent.click(screen.getByRole("button", { name: "변경사항 저장" }));
    await screen.findByRole("alert");
    expect(screen.getByText("예산 600")).toBeVisible();
    expect(screen.getByText("저장하지 않은 변경사항")).toBeVisible();
    expect(screen.getByRole("button", { name: "변경사항 저장" })).toBeEnabled();
    const init = vi.mocked(requestJson).mock.calls[0][1];
    expect(JSON.parse(String(init?.body))).toMatchObject({ expectedUpdatedAt: updatedAt, state: { budget: { orundum: 600 } } });
  });
  it("blocks a second write and account edits until the first request completes", async () => {
    let finish!: (value: unknown) => void;
    vi.mocked(requestJson).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    setup(); await edit();
    const save = screen.getByRole("button", { name: "변경사항 저장" });
    fireEvent.click(save); fireEvent.click(save);
    expect(requestJson).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "계정 편집" })).toBeDisabled();
    const state = createEmptyArknightsAccount(); state.budget.orundum = 600;
    finish({ account: { state, updatedAt: "2026-10-23T00:00:00.000Z" } });
    await waitFor(() => expect(save).toBeDisabled());
    expect(await screen.findByText("변경사항을 저장했습니다.")).toBeVisible();
  });
  it("preserves conflicting input and reloads only after deliberate discard confirmation", async () => {
    vi.mocked(requestJson).mockRejectedValueOnce(new ClientRequestError({ message: "다른 화면에서 변경되었습니다.", kind: "http", status: 409 }));
    setup(); await edit(); await userEvent.click(screen.getByRole("button", { name: "변경사항 저장" }));
    await screen.findByRole("alert");
    expect(screen.getByText("예산 600")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "최신 계정 불러오기" }));
    expect(requestJson).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: "취소" }));
    expect(screen.getByText("예산 600")).toBeVisible();
    vi.mocked(requestJson).mockResolvedValueOnce({ account: { state: createEmptyArknightsAccount(), updatedAt: "2026-10-23T00:00:00.000Z" } });
    await userEvent.click(screen.getByRole("button", { name: "최신 계정 불러오기" }));
    await userEvent.click(screen.getByRole("button", { name: "불러오기" }));
    expect(await screen.findByText("예산 0")).toBeVisible();
    expect(requestJson).toHaveBeenLastCalledWith("/api/v1/arknights/account", { cache: "no-store" }, "최신 계정을 불러오지 못했습니다.");
  });
  it("warns before unloading an unsaved account draft", async () => {
    setup(); await edit();
    await userEvent.click(screen.getByRole("tab", { name: "오늘" }));
    await userEvent.click(screen.getByRole("tab", { name: "오퍼레이터" }));
    expect(screen.getByText("예산 600")).toBeVisible();
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });
});
