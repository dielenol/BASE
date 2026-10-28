/** @vitest-environment jsdom */

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { createElement as h } from "react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/image", () => ({
  default: (props: ComponentProps<"img">) => h("img", props),
}));
vi.mock("@/modules/arknights/research-portraits", () => ({
  getResearchOperatorPortrait: (name: string) => name === "미공개 이름" ? undefined : {
    src: `/images/arknights/operators/${name}.png`,
    ...(name === "크롭 지정" ? { objectPosition: "50% 20%" } : {}),
  },
}));

import { MixedResearchOperators, ResearchOperators } from "./research-operators";

afterEach(cleanup);

describe("research operator portraits", () => {
  it("pairs featured portraits with one visible caption and keeps unpublished names", () => {
    const { container } = render(h(ResearchOperators, {
      names: ["안젤리나 이격 (予愿安洁莉娜)", "미공개 이름"],
      variant: "featured",
      label: "픽업 오퍼레이터",
    }));

    const operators = screen.getByRole("list", { name: "픽업 오퍼레이터" });
    const rows = within(operators).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByText("안젤리나 이격 (予愿安洁莉娜)")).toBeVisible();
    expect(within(rows[1]).getByText("미공개 이름")).toBeVisible();
    expect(rows[1].querySelector("img")).toBeNull();
    const images = container.querySelectorAll("img");
    expect(images).toHaveLength(1);
    expect(images[0]).toHaveAttribute("alt", "");
    expect(images[0]).toHaveAttribute("width", "64");
    expect(images[0]).toHaveAttribute("height", "64");
  });

  it("uses compact portraits for exchanges and honors supplied portrait crops", () => {
    const { container } = render(h(ResearchOperators, {
      names: ["크롭 지정"],
      label: "계약 300장 교환 오퍼레이터",
    }));

    expect(screen.getByRole("list", { name: "계약 300장 교환 오퍼레이터" })).toHaveTextContent("크롭 지정");
    const image = container.querySelector("img");
    expect(image).toHaveAttribute("width", "32");
    expect(image).toHaveAttribute("height", "32");
    expect(image).toHaveStyle({ objectPosition: "50% 20%" });
  });

  it("keeps the mixed selection rule outside the final operator name", () => {
    render(h(MixedResearchOperators, {
      operators: "Mon3tr · 프라마닉스 더 프레리타 · 블레이즈 디 이그나이팅 스파크 중 3명 선택",
    }));

    const list = screen.getByRole("list", { name: "혼합 픽업 오퍼레이터" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
    expect(within(list).getByText("블레이즈 디 이그나이팅 스파크")).toBeVisible();
    expect(list).not.toHaveTextContent("중 3명 선택");
    expect(screen.getByText("중 3명 선택")).toBeVisible();
  });

  it("preserves every name in mixed banners without a selection rule", () => {
    render(h(MixedResearchOperators, { operators: "이네스 · 르무엔 · 내스티 · 오올헤약" }));

    const rows = within(screen.getByRole("list", { name: "혼합 픽업 오퍼레이터" })).getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual(["이네스", "르무엔", "내스티", "오올헤약"]);
    expect(screen.queryByText(/중 \d+명 선택/)).toBeNull();
  });
});
