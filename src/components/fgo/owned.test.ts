/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FgoOwnedPanel } from "./owned";
import { FgoImage } from "./primitives";
import { emptyFgoAccount, newOwnedServant, type FgoCatalog } from "@/modules/fgo/types";
import { FgoInventoryPanel } from "./planning";

vi.mock("next/image", () => ({
  default: (props: Record<string, unknown>) => {
    const attrs = { ...props };
    delete attrs.fill;
    delete attrs.unoptimized;
    return h("img", attrs);
  },
}));
afterEach(cleanup);
const catalog: FgoCatalog = {
  region: "KR",
  fetchedAt: "2026-10-23",
  servants: [],
  equips: [],
  items: [],
};

describe("FGO owned progression", () => {
  it("raises the target when current progression advances", async () => {
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: vi.fn(),
    });
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      h(FgoOwnedPanel, {
        catalog,
        data: {
          ...emptyFgoAccount("KR").data,
          servants: [newOwnedServant(1)],
          equips: [],
          inventory: {},
          qp: 0,
        },
        disabled: false,
        onChange,
        onDetail: vi.fn(),
      }),
    );
    await user.click(screen.getByRole("button", { name: "육성 설정" }));
    const selector = screen.getByRole("combobox", { name: "현재 영기재림" });
    selector.focus();
    await user.keyboard("{ArrowDown}");
    await user.keyboard("{End}{Enter}");
    expect(onChange).toHaveBeenCalled();
    const owned = onChange.mock.lastCall?.[0].servants[0];
    expect(owned.current.ascension).toBe(4);
    expect(owned.target.ascension).toBe(4);
  });

  it("does not create a nested retry button in image triggers", () => {
    const { container } = render(
      h(FgoImage, { src: "", alt: "서번트", retry: false }),
    );
    expect(screen.getByText("서번트 · 이미지 없음")).toBeVisible();
    expect(container.querySelector("button")).toBeNull();
  });

  it("drops a farming snapshot once the selected shortage is covered", () => {
    const item = {
      id: 1,
      name: "영웅의 증거",
      icon: "https://example.test/item.png",
    };
    const { rerender } = render(
      h(FgoInventoryPanel, {
        catalog,
        data: emptyFgoAccount("KR").data,
        disabled: false,
        onChange: vi.fn(),
        plan: {
          materials: [{ item, required: 3, owned: 0, missing: 3 }],
          qp: 0,
          ownedQp: 0,
          missingQp: 0,
          incompleteIds: [],
        },
        farm: {
          region: "KR",
          sourceRegion: "JP",
          fetchedAt: "2026-10-23",
          notice: "실측 통계",
          quests: [
            {
              id: 1,
              name: "동쪽 마을",
              location: "오를레앙",
              ap: 10,
              runs: 100,
              drops: { "1": 0.5 },
              sourceUrl: "https://example.test/quest",
            },
          ],
        },
        farmLoading: false,
        farmError: "",
        onLoadFarm: vi.fn(),
        selectedNeed: { item, required: 3, owned: 0, missing: 3 },
      }),
    );
    expect(screen.getByText("동쪽 마을")).toBeVisible();
    rerender(
      h(FgoInventoryPanel, {
        catalog,
        data: { ...emptyFgoAccount("KR").data, inventory: { "1": 3 } },
        disabled: false,
        onChange: vi.fn(),
        plan: {
          materials: [{ item, required: 3, owned: 3, missing: 0 }],
          qp: 0,
          ownedQp: 0,
          missingQp: 0,
          incompleteIds: [],
        },
        farm: {
          region: "KR",
          sourceRegion: "JP",
          fetchedAt: "2026-10-23",
          notice: "실측 통계",
          quests: [
            {
              id: 1,
              name: "동쪽 마을",
              location: "오를레앙",
              ap: 10,
              runs: 100,
              drops: { "1": 0.5 },
              sourceUrl: "https://example.test/quest",
            },
          ],
        },
        farmLoading: false,
        farmError: "",
        onLoadFarm: vi.fn(),
        selectedNeed: { item, required: 3, owned: 0, missing: 3 },
      }),
    );
    expect(screen.queryByText("동쪽 마을")).not.toBeInTheDocument();
    expect(screen.getByText("부족한 재료가 없어요")).toBeVisible();
  });
});
