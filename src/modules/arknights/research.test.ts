/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FuturePanel } from "@/components/arknights/future";
import { NotesPanel } from "@/components/arknights/notes";
import { ARKNIGHTS_CATALOG } from "./catalog";
import type { ArknightsCatalog } from "./catalog-types";
import { activeArknightsDeadlines, ARKNIGHTS_BANNER_REFERENCES, ARKNIGHTS_DEADLINE_REFERENCES } from "./research";
import { createEmptyArknightsAccount } from "./state";

const catalog: ArknightsCatalog = { schemaVersion: 1, server: "KR", fetchedAt: "2026-10-27T00:00:00Z", sourceUpdatedAt: null, sources: [], operators: [], items: [], recruitmentTags: [], activities: [], limitations: [], level: { maxLevel: [], experience: [], lmd: [], promotionLmd: [] }, farming: { server: "KR", fetchedAt: "2026-10-27T00:00:00Z", source: "test", stages: [] } };
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("Arknights public research", () => {
  it("matches the six operators in official global news 4980 to Korean catalog names", () => {
    // Rechecked against /api/resource/news/detail?id=4980 on 2026-10-27.
    // The notice includes Pramanix the Prerita, not Reed the Flame Shadow.
    const officialOperatorIds = ["char_1043_leizi2", "char_1046_sbell2", "char_2012_typhon", "char_4133_logos", "char_1039_thorn2", "char_4065_judge"];
    const banner = ARKNIGHTS_BANNER_REFERENCES.find((item) => item.id === "orienteering-2026-10")!;
    expect(banner.operators).toEqual(officialOperatorIds.map((id) => ARKNIGHTS_CATALOG.operators.find((operator) => operator.id === id)?.name));
    expect(banner.operators).not.toContain("리드 더 플레임 섀도우");
    const celebration = ARKNIGHTS_BANNER_REFERENCES.find((item) => item.id === "talulah-cn-7-5")!;
    expect(celebration.exchange?.[0].operators).toContain(ARKNIGHTS_CATALOG.operators.find((operator) => operator.id === "char_1035_wisdel")?.name);
  });

  it("keeps estimated Korean windows distinct from confirmed global dates and provides primary evidence", () => {
    expect(ARKNIGHTS_BANNER_REFERENCES.filter((item) => item.certainty === "global-confirmed")).toHaveLength(1);
    for (const item of ARKNIGHTS_BANNER_REFERENCES) {
      expect(item.sources.length).toBeGreaterThan(0);
      expect(item.sources.every((source) => /^https:\/\/(ak\.hypergryph\.com|arknights\.global)\//.test(source.url))).toBe(true);
      if (item.certainty === "cn-reference") {
        expect(item.window).toContain("예상");
        expect(item.window).not.toMatch(/\d{4}\.\d{2}\.\d{2}/);
      }
    }
  });

  it("shows banner and exchange reference data without changing the account", () => {
    const state = createEmptyArknightsAccount();
    const onChange = vi.fn();
    render(h(FuturePanel, { state, onChange, disabled: false }));
    expect(screen.getByRole("heading", { name: "지향 헤드헌팅" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "중국 7.5주년 · 탈룰라 / 토스카" })).toBeVisible();
    expect(screen.getAllByText(/계약 200장/)).toHaveLength(2);
    expect(screen.getByText(/특정 오퍼레이터 확정·300회 교환 없음/)).toBeVisible();
    expect(screen.getByLabelText("보유 합성옥")).toHaveValue("0");
    expect(onChange).not.toHaveBeenCalled();
    expect(state.plans).toEqual([]);
  });

  it("expires Korean deadline reminders at the server reset boundary", () => {
    const reset = Date.parse("2026-10-28T04:00:00+09:00");
    expect(activeArknightsDeadlines(reset - 1).map((item) => item.id)).toContain("ep17-free");
    expect(activeArknightsDeadlines(reset).map((item) => item.id)).not.toContain("ep17-free");
    expect(activeArknightsDeadlines(Date.parse("2026-11-16T04:00:00+09:00"))).toEqual([]);
    expect(new Set(ARKNIGHTS_DEADLINE_REFERENCES.map((item) => item.id)).size).toBe(ARKNIGHTS_DEADLINE_REFERENCES.length);
  });

  it("keeps personal notes while hiding expired reminders in an open page", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-28T03:59:30+09:00"));
    const onChange = vi.fn();
    render(h(NotesPanel, { catalog, state: createEmptyArknightsAccount(), records: [], notes: h("p", null, "내 스테이지 공략"), onChange, onGoal: vi.fn(), disabled: false }));
    expect(screen.getByRole("heading", { name: "EP17 무료 모집·게시판·출석" })).toBeVisible();
    act(() => vi.advanceTimersByTime(30_000));
    expect(screen.queryByRole("heading", { name: "EP17 무료 모집·게시판·출석" })).not.toBeInTheDocument();
    expect(screen.getByText("내 스테이지 공략")).toBeVisible();
    expect(screen.getByRole("heading", { name: "매주 · 기본 합성옥 최대 3,000개" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "기존 편성과 연결" })).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });
});
