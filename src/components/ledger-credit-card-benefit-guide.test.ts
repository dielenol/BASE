/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LedgerCreditCardBenefitGuide } from "@/components/ledger-credit-card-benefit-guide";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

afterEach(cleanup);

describe("LedgerCreditCardBenefitGuide", () => {
  it("shows the five-card guide with official sources", () => {
    render(createElement(LedgerCreditCardBenefitGuide, { creditCards: [] }));

    expect(screen.getByRole("heading", { name: "보유 카드 혜택 가이드" })).toBeInTheDocument();
    expect(screen.getByText("0장")).toBeInTheDocument();
    expect(screen.getByText("연 ₩0")).toBeInTheDocument();
    expect(screen.getByText("월 ₩0")).toBeInTheDocument();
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
    expect(screen.getAllByRole("button", { name: /결제수단으로 등록/ })).toHaveLength(5);
  });

  it("connects a registered guide card to its existing billing settings", () => {
    render(createElement(LedgerCreditCardBenefitGuide, { creditCards: [{
      id: "registered-card", name: "생활비 카드", catalogCardId: "hyundai-naver", statementClosingDay: 25, paymentDay: 14,
    }] }));

    expect(screen.getByRole("button", { name: "네이버 현대카드 결제 정보 수정" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "네이버 현대카드 결제수단으로 등록" })).not.toBeInTheDocument();
    expect(screen.getByText("등록됨")).toBeInTheDocument();
    expect(screen.getByText("1장")).toBeInTheDocument();
    expect(screen.getByText("연 ₩10,000")).toBeInTheDocument();
    expect(screen.getByText("월 ₩300,000")).toBeInTheDocument();
    expect(screen.getByText("매월 25일 청구 마감 · 14일 결제")).toBeInTheDocument();
  });
});
