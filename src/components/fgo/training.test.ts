/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FgoEquipTrainingEditor, FgoServantTrainingEditor } from "./training";
import { newOwnedServant } from "@/modules/fgo/types";
import { defaultFgoEquipTraining } from "@/modules/fgo/training-types";
import { FgoPlanPanel } from "./planning";

afterEach(cleanup);
describe("FGO training editors", () => {
  it("persists EXP and settings with the existing owned record and clamps level goals to current", async () => {
    const user = userEvent.setup(), onChange = vi.fn();
    const owned = { ...newOwnedServant(1), level: 90 };
    render(h(FgoServantTrainingEditor, { owned, disabled: false, onChange }));
    await user.clear(screen.getByLabelText("목표 서번트 레벨"));
    expect(onChange.mock.lastCall?.[0].targetLevel).toBe(90);
    await user.type(screen.getByLabelText("이미 사용한 성배"), "5");
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ targetLevel: 90, training: { grails: 5, expProgress: 0, batchSize: 20 } });
    await user.click(screen.getByRole("checkbox", { name: /동일 클래스/ }));
    expect(onChange.mock.lastCall?.[0].training.sameClass).toBe(false);
  });
  it("requires an explicit CE QP assumption and preserves all fields when edited", async () => {
    const user = userEvent.setup(), onChange = vi.fn();
    const owned = { id: 1, level: 1, copies: 1, limitBreak: true, training: defaultFgoEquipTraining(true) };
    const { rerender } = render(h(FgoEquipTrainingEditor, { owned, disabled: false, onChange }));
    expect(screen.queryByLabelText("예장 재료 1장당 예상 QP")).toBeNull();
    await user.click(screen.getByRole("checkbox", { name: "직접 확인한 QP로 추정" }));
    const next = onChange.mock.lastCall?.[0];
    expect(next).toMatchObject({ targetLevel: 1, limitBreak: true, training: { limitBreakCount: 4, qpPerFeed: 0 } });
    rerender(h(FgoEquipTrainingEditor, { owned: next, disabled: true, onChange }));
    expect(screen.getByLabelText("예장 재료 1장당 예상 QP")).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "예장 해방 횟수" })).toBeDisabled();
  });
  it("shows unknown CE QP explicitly and separates estimates from verified QP totals", () => {
    render(h(FgoPlanPanel, { plan: { materials: [], qp: 100, ownedQp: 0, missingQp: 100, estimatedQp: 500, incompleteIds: [1], training: [{ id: 1, kind: "equip", name: "포멀 크래프트", from: 1, to: 20, exp: 133000, cards: 8, levelingQp: null, grails: 0, grailQp: 0, coins: 0, estimated: true }] }, loading: false, error: "", onRetry: vi.fn(), onFarm: vi.fn() }));
    expect(screen.getByText("미확인 · 단가 입력 필요")).toBeVisible();
    expect(screen.getByText("별도 예장 QP 추정 500 · 위 합계에 미포함")).toBeVisible();
    expect(screen.queryByText("아직 계산할 육성 목표가 없어요")).toBeNull();
  });
});
