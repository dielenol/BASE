/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WuwaCatalog } from "@/modules/wuthering-waves/catalog-types";
import { EchoLevelingPanel } from "./echo-leveling-panel";

vi.mock("next/image", () => ({ default: (props: Record<string, unknown>) => { const attrs = { ...props }; delete attrs.unoptimized; return h("img", attrs); } }));
afterEach(cleanup);
const catalog: WuwaCatalog = { schemaVersion: 1, version: "test", resourceVersion: "test", fetchedAt: "2026-10-29", sourceUpdatedAt: "2026-10-29", sources: [], characters: [], weapons: [], echoes: [], sonatas: [], items: [], limitations: [], images: { count: 0, manifest: [] } };
const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("에코 육성 패널", () => {
  it("shows the five checkpoints, verified sources and local material artwork", () => {
    render(h(EchoLevelingPanel, { catalog }));
    expect(screen.getByRole("heading", { name: "에코 육성 재료 계산" })).toBeVisible();
    expect(screen.getByText("24,260")).toBeVisible();
    for (const level of [5, 10, 15, 20, 25]) expect(screen.getByRole("button", { name: `목표 +${level}로 계산` })).toBeVisible();
    expect(screen.getByRole("img", { name: "특급 비밀음파 통" })).toHaveAttribute("src", "/images/wuthering-waves/echo-growth/36000004.png");
    expect(screen.getByRole("link", { name: /게임 데이터 미러/ })).toHaveAttribute("href", expect.stringContaining("9218d612ad815e398e064e577e42aaf878899968"));
    expect(screen.getByText(/확인 2026-10-29/)).toBeVisible();
  });
  it("computes a staged target and deficits from typed ownership quantities", () => {
    render(h(EchoLevelingPanel, { catalog }));
    fireEvent.click(screen.getByRole("button", { name: "목표 +10로 계산" }));
    expect(screen.getByLabelText("목표 에코 레벨")).toHaveValue("10");
    expect(screen.getByLabelText("목표 총 튜닝 수")).toHaveValue("2");
    change("특급 비밀음파 통 보유량", "3");
    change("특급 튜너 보유량", "10");
    change("클램 코인 보유량", "2000");
    expect(screen.getByText("부족 1,500")).toBeVisible();
    expect(screen.getByText("부족 10")).toBeVisible();
    expect(screen.getByText("부족 3,650")).toBeVisible();
  });
  it("keeps invalid input visible and hides calculations instead of reporting zero costs", () => {
    render(h(EchoLevelingPanel, { catalog }));
    change("목표 에코 레벨", "4");
    expect(screen.getByRole("alert")).toHaveTextContent("목표 튜닝 수는 해당 레벨에서 열린 슬롯 수 이하여야 합니다.");
    expect(screen.queryByText("24,260")).not.toBeInTheDocument();
    change("목표 총 튜닝 수", "0");
    change("특급 비밀음파 통 보유량", "-1");
    expect(screen.getByLabelText("특급 비밀음파 통 보유량")).toHaveValue("-1");
    expect(screen.getByRole("alert")).toHaveTextContent("특급 비밀음파 통 보유량은");
    change("특급 비밀음파 통 보유량", "0.5");
    expect(screen.getByLabelText("특급 비밀음파 통 보유량")).toHaveValue("0.5");
    expect(screen.getByRole("alert")).toHaveTextContent("특급 비밀음파 통 보유량은");
    change("특급 비밀음파 통 보유량", "0");
    change("육성할 에코 수", "");
    expect(screen.getByRole("alert")).toHaveTextContent("에코 수는 1~999 정수로 입력하세요.");
  });
  it("keeps recovery estimates independent from required resources and ownership", () => {
    render(h(EchoLevelingPanel, { catalog }));
    fireEvent.click(screen.getByRole("button", { name: "별도 회수 예상 계산" }));
    expect(screen.getByText(/통으로 회수 예상 59,000 EXP · 특급 튜너 12개/)).toBeVisible();
    change("회수할 에코 수", "2");
    expect(screen.getByText(/통으로 회수 예상 118,000 EXP · 특급 튜너 24개/)).toBeVisible();
    expect(screen.getByLabelText("특급 비밀음파 통 보유량")).toHaveValue("0");
    expect(screen.getByText("부족 142,600")).toBeVisible();
    change("회수 완료 튜닝 수", "5");
    expect(screen.getByRole("alert")).toHaveTextContent("회수할 에코 튜닝 수는 해당 레벨에서 열린 슬롯 수 이하여야 합니다.");
  });
});
