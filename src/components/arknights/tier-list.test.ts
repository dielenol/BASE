/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { ARKNIGHTS_CATALOG } from "@/modules/arknights/catalog";
import { createEmptyOperatorProgress, createEmptyArknightsAccount } from "@/modules/arknights/state";
import { TierListPanel } from "./tier-list";

afterEach(cleanup);

describe("community tier list", () => {
  it("shows source, sample counts and account progress and supports search", () => {
    const state = createEmptyArknightsAccount();
    state.roster.char_103_angel = { ...createEmptyOperatorProgress(), elite: 2, level: 90 };
    render(h(TierListPanel, { catalog: ARKNIGHTS_CATALOG, state }));
    expect(screen.getByRole("link", { name: /로도스티스 원본/ })).toHaveAttribute("href", "https://rhodostis.co.kr");
    fireEvent.change(screen.getByLabelText("티어표 오퍼레이터 검색"), { target: { value: "Exusiai" } });
    expect(screen.getByRole("article", { name: /^엑시아 ·/ })).toHaveTextContent("내 육성 E2 · Lv.90");
    expect(screen.getByRole("article", { name: /^엑시아 ·/ })).toHaveTextContent(/사용자 평가 \d+표/);
    fireEvent.change(screen.getByLabelText("티어표 오퍼레이터 검색"), { target: { value: "no-such-operator" } });
    expect(screen.getByText(/조건에 맞는 오퍼레이터가 없습니다/)).toBeInTheDocument();
  });
});
