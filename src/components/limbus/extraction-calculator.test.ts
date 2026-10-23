/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement as h } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LimbusExtractionCalculator } from "@/components/limbus/extraction-calculator";
import { limbusCatalog } from "@/modules/limbus/catalog";
import type { LimbusCatalog } from "@/modules/limbus/types";

const catalog: LimbusCatalog = {
  ...limbusCatalog,
  identities: limbusCatalog.identities.filter((entry) => ["10101", "10102", "10103", "10104"].includes(entry.id)),
  egos: limbusCatalog.egos.filter((entry) => ["20102", "20103", "20104"].includes(entry.id)),
};
const ego = catalog.egos.find((entry) => entry.id === "20103")!;
const otherEgo = catalog.egos.find((entry) => entry.id === "20104")!;
const passEgo = catalog.egos.find((entry) => entry.id === "20102")!;
const identity = catalog.identities.find((entry) => entry.id === "10103")!;

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function setup(ownedEgos: Record<string, { threadspin: number }> = {}) {
  return render(h(LimbusExtractionCalculator, { catalog, ownedEgos, lunacy: 1300 }));
}

function metric(label: string) {
  const term = within(screen.getByRole("region", { name: "배너 추출 결과" })).getByText(label);
  return term.parentElement!.querySelector("dd")!.textContent;
}

async function selectTarget(name: string) {
  await userEvent.click(screen.getByRole("combobox", { name: "추출 획득 목표" }));
  const options = screen.getAllByRole("option");
  const option = options.find((option) => option.textContent?.includes(name));
  if (!option) throw new Error(`missing option: ${name}`);
  await userEvent.click(option);
}

describe("Limbus banner extraction calculator", () => {
  it("shows the selected real item, normal cost, and separate direct/exchange probability", () => {
    setup();
    expect(screen.getByAltText(identity.name)).toHaveAttribute("src", expect.stringContaining(encodeURIComponent(identity.image)));
    expect(screen.getByText(/실시간 배너 목록이 아닙니다/)).toBeVisible();
    expect(metric("교환 포함 획득")).toBe(metric("추출로 직접 획득"));
    expect(metric("교환으로 추가 획득")).toBe("0.00%");
    expect(screen.getByText("13,000")).toBeVisible();
    expect(screen.getByText("10회", { exact: true })).toBeVisible();
    expect(screen.getByText(/11,700광기 부족/)).toBeVisible();
    expect(screen.getByRole("link", { name: "고정 버전 추출 규칙" })).toHaveAttribute("href", expect.stringContaining("9d77e15b"));
  });

  it("recomputes the E.G.O pool from collection ownership and handles an owned target", async () => {
    const rendered = setup();
    await userEvent.click(screen.getByRole("button", { name: /추출 풀·픽업 대상 편집/ }));
    await userEvent.click(screen.getByRole("checkbox", { name: `${ego.name} E.G.O 픽업군` }));
    await selectTarget(ego.name);
    expect(screen.getAllByText("0.65%", { exact: true })).toHaveLength(2);
    expect(screen.getByText(/미보유 2개 \(픽업군 1개\)/)).toBeVisible();
    rendered.rerender(h(LimbusExtractionCalculator, { catalog, ownedEgos: { [otherEgo.id]: { threadspin: 1 } }, lunacy: 1300 }));
    expect(screen.getAllByText("1.30%", { exact: true })).toHaveLength(2);
    expect(screen.getByText(/미보유 1개 \(픽업군 1개\)/)).toBeVisible();
    rendered.rerender(h(LimbusExtractionCalculator, { catalog, ownedEgos: { [ego.id]: { threadspin: 1 } }, lunacy: 1300 }));
    expect(metric("교환 포함 획득")).toBe("100.00%");
    expect(metric("추출로 직접 획득")).toBe("0.00%");
    expect(screen.getByText(/이미 보유한 E.G.O입니다/)).toBeVisible();
  });

  it("preserves every edited featured group and its rates when switching goals on the same banner", async () => {
    const nonfeaturedEgo = limbusCatalog.egos.find((entry) => entry.id === "20107")!;
    const otherIdentity = catalog.identities.find((entry) => entry.id === "10104")!;
    render(h(LimbusExtractionCalculator, { catalog: { ...catalog, egos: [...catalog.egos, nonfeaturedEgo] }, ownedEgos: {}, lunacy: 1300 }));
    fireEvent.change(screen.getByLabelText("픽업군 비중 (%)"), { target: { value: "75" } });
    fireEvent.change(screen.getByLabelText("추출 횟수"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("이 배너의 기존 이상"), { target: { value: "190" } });
    await userEvent.click(screen.getByRole("switch", { name: /목표가 이 배너의 이상 교환 목록에 있음/ }));
    await userEvent.click(screen.getByRole("button", { name: /추출 풀·픽업 대상 편집/ }));
    for (const entry of [ego, otherEgo]) await userEvent.click(screen.getByRole("checkbox", { name: `${entry.name} E.G.O 픽업군` }));
    await userEvent.click(screen.getByRole("tab", { name: "인격 풀" }));
    await userEvent.click(screen.getByRole("checkbox", { name: `${otherIdentity.name} 인격 픽업군` }));

    await selectTarget(ego.name);
    expect(screen.getAllByText("0.4875%", { exact: true })).toHaveLength(2);
    expect(screen.getByRole("switch", { name: /목표가 이 배너의 이상 교환 목록에 있음/ })).not.toBeChecked();
    expect(screen.getByLabelText("이 배너의 기존 이상")).toHaveValue("190");
    for (const entry of [identity, otherIdentity]) expect(screen.getByRole("checkbox", { name: `${entry.name} 인격 픽업군` })).toBeChecked();
    await userEvent.click(screen.getByRole("tab", { name: "E.G.O 풀" }));
    for (const entry of [ego, otherEgo]) expect(screen.getByRole("checkbox", { name: `${entry.name} E.G.O 픽업군` })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: `${nonfeaturedEgo.name} E.G.O 픽업군` })).not.toBeChecked();

    await selectTarget(otherEgo.name);
    expect(screen.getAllByText("0.4875%", { exact: true })).toHaveLength(2);
    await selectTarget(nonfeaturedEgo.name);
    expect(screen.getAllByText("0.325%", { exact: true })).toHaveLength(2);
    for (const entry of [ego, otherEgo]) expect(screen.getByRole("checkbox", { name: `${entry.name} E.G.O 픽업군` })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: `${nonfeaturedEgo.name} E.G.O 픽업군` })).not.toBeChecked();
  });

  it("adds only a confirmed exchange and clears banner-scoped points on a rule change", async () => {
    setup();
    fireEvent.change(screen.getByLabelText("추출 횟수"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("이 배너의 기존 이상"), { target: { value: "190" } });
    expect(metric("교환 포함 획득")).not.toBe("100.00%");
    const direct = metric("추출로 직접 획득");
    await userEvent.click(screen.getByRole("switch", { name: /목표가 이 배너의 이상 교환 목록에 있음/ }));
    expect(metric("교환 포함 획득")).toBe("100.00%");
    expect(metric("추출로 직접 획득")).toBe(direct);
    expect(metric("교환으로 추가 획득")).not.toBe("0.00%");
    await userEvent.click(screen.getByRole("combobox", { name: "추출 배너 규칙" }));
    await userEvent.click(screen.getByRole("option", { name: /통상 추출/ }));
    expect(screen.getByLabelText("이 배너의 기존 이상")).toHaveValue("0");
    expect(screen.getByLabelText("이 배너의 기존 이상")).toBeDisabled();
    expect(screen.getByRole("switch", { name: /목표가 이 배너의 이상 교환 목록에 있음/ })).toBeDisabled();
    expect(metric("교환으로 추가 획득")).toBe("0.00%");
    expect(screen.getByText("통상 추출에는 이상 교환이 없습니다.")).toBeVisible();
  });

  it("keeps pass E.G.O outside the source pool until explicitly included", async () => {
    setup();
    await selectTarget(passEgo.name);
    expect(screen.getByRole("alert")).toHaveTextContent("목표가 설정한 추출 풀에 없습니다");
    await userEvent.click(screen.getByRole("button", { name: /추출 풀·픽업 대상 편집/ }));
    const checkbox = screen.getByRole("checkbox", { name: `${passEgo.name} E.G.O 풀 포함` });
    expect(checkbox).not.toBeChecked();
    await userEvent.click(checkbox);
    expect(checkbox).toBeChecked();
    expect(screen.getByRole("checkbox", { name: `${passEgo.name} E.G.O 픽업군` })).not.toBeChecked();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("풀 대상 검색"), { target: { value: passEgo.name } });
    expect(screen.getAllByRole("group", { name: /E.G.O 풀 설정/ })).toHaveLength(1);
  });

  it("suppresses results for invalid totals and invalid drafts instead of displaying stale or nonfinite odds", async () => {
    setup();
    await userEvent.click(screen.getByRole("button", { name: "배너 확률표·보장 규칙 편집" }));
    fireEvent.change(screen.getByLabelText("일반 E.G.O (%)"), { target: { value: "2" } });
    expect(screen.getByRole("alert")).toHaveTextContent("일반 확률 합계는 100%");
    expect(screen.queryByText("교환 포함 획득", { exact: true })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("일반 E.G.O (%)"), { target: { value: "1.3" } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("추출 횟수"), { target: { value: "" } });
    expect(screen.getByLabelText("추출 횟수")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toHaveTextContent("추출 횟수는");
    expect(document.body).not.toHaveTextContent("NaN");
    expect(document.body).not.toHaveTextContent("Infinity");
  });

  it("supports individual draws without carrying the tenth guarantee across tickets", async () => {
    setup();
    fireEvent.change(screen.getByLabelText("추출 횟수"), { target: { value: "11" } });
    expect(screen.getByRole("alert")).toHaveTextContent("10회 단위");
    await userEvent.click(screen.getByRole("combobox", { name: "추출 방식" }));
    await userEvent.click(screen.getByRole("option", { name: /단챠 · 1회 단위/ }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText(/10연차 마지막/)).not.toBeInTheDocument();
  });
});
