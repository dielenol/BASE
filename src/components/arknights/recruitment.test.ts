/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RecruitmentDialog } from "./recruitment";
import { ARKNIGHTS_CATALOG } from "@/modules/arknights/catalog";
import { createEmptyArknightsAccount } from "@/modules/arknights/state";

vi.mock("next/image", () => ({ default: () => null }));
afterEach(cleanup);

describe("recruitment catalog integration", () => {
  it("uses stable tag IDs to show top operator candidates under their readable names", async () => {
    render(h(RecruitmentDialog, { catalog: ARKNIGHTS_CATALOG, state: createEmptyArknightsAccount(), onClose: vi.fn() }));
    await userEvent.click(screen.getByRole("button", { name: "고급 특별 채용" }));
    expect(screen.getByRole("button", { name: "고급 특별 채용" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("최소 6★")).toBeVisible();
    expect(screen.getByText("나이팅게일", { exact: true })).toBeVisible();
    expect(screen.getAllByText("고급 특별 채용", { exact: true })).toHaveLength(2);
    expect(screen.getByText(/태그가 탈락할 수 있습니다/)).toBeVisible();
  });
  it("limits selected source tags to five while allowing a selected tag to be removed", async () => {
    render(h(RecruitmentDialog, { catalog: ARKNIGHTS_CATALOG, state: createEmptyArknightsAccount(), onClose: vi.fn() }));
    for (const name of ["가드", "스나이퍼", "디펜더", "메딕", "서포터"]) await userEvent.click(screen.getByRole("button", { name }));
    expect(screen.getByRole("button", { name: "캐스터" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "가드" })).toBeEnabled();
    await userEvent.click(screen.getByRole("button", { name: "가드" }));
    expect(screen.getByRole("button", { name: "캐스터" })).toBeEnabled();
  });
});
