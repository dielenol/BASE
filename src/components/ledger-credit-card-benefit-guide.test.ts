/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { LedgerCreditCardBenefitGuide } from "@/components/ledger-credit-card-benefit-guide";

afterEach(cleanup);

describe("LedgerCreditCardBenefitGuide", () => {
  it("shows the five-card guide with official sources", () => {
    render(createElement(LedgerCreditCardBenefitGuide));

    expect(screen.getByRole("heading", { name: "보유 카드 혜택 가이드" })).toBeInTheDocument();
    expect(screen.getByText("연 6만원")).toBeInTheDocument();
    expect(screen.getByText("월 110만원+")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Z work Edition2" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "SmileCard Edition2" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "넥슨 현대카드" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "네이버 현대카드" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "현대카드 ZERO Edition2(할인형)" })).toBeInTheDocument();
    expect(screen.getByText(/후불형 기후동행카드 이용은 2026년 8월 31일 종료됩니다/)).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /공식 혜택 보기/ })).toHaveLength(5);
    expect(screen.getByRole("link", { name: "Z work Edition2 공식 혜택 보기" })).toHaveAttribute(
      "href",
      "https://www.hyundaicard.com/cpc/cr/CPCCR0201_01.hc?cardWcd=ZWE2",
    );
    expect(screen.getAllByRole("img", { name: /대표 플레이트/ })).toHaveLength(5);
  });
});
