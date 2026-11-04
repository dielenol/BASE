import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LanguageWeekSelect } from "@learning/components/languages/language-week-select";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const phases = [
  { id: "foundation" as const, title: "기초를 내 말로" },
  { id: "daily" as const, title: "일상에서 주고받기" },
];
const weeks = [
  { week: 1, title: "인사와 자기소개", phase: "foundation" as const },
  { week: 2, title: "주변 사물과 짧은 설명", phase: "foundation" as const },
  { week: 7, title: "길 묻기", phase: "daily" as const },
];

beforeEach(() => push.mockReset());
afterEach(cleanup);

describe("LanguageWeekSelect", () => {
  it("lists weeks by phase with the current week selected and navigates on change", async () => {
    render(<LanguageWeekSelect courseId="english" currentWeek={2} weeks={weeks} phases={phases} />);
    const select = screen.getByRole("combobox", { name: "주차 바로 가기" });
    expect(select).toHaveTextContent("2주차 · 주변 사물과 짧은 설명");
    await userEvent.click(select);
    expect(screen.getByText("기초를 내 말로")).toBeInTheDocument();
    expect(screen.getByText("일상에서 주고받기")).toBeInTheDocument();
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["1주차 · 인사와 자기소개", "2주차 · 주변 사물과 짧은 설명", "7주차 · 길 묻기"]);
    await userEvent.click(screen.getByRole("option", { name: "7주차 · 길 묻기" }));
    expect(push).toHaveBeenCalledWith("/learning/languages/english/7");
  });
});
