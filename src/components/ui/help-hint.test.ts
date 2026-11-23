/** @vitest-environment jsdom */

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement as h } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { HelpHint } from "@/components/ui/help-hint";

afterEach(cleanup);

describe("HelpHint", () => {
  it("names what it explains and shows the explanation only while it is open", async () => {
    const user = userEvent.setup();
    render(h(HelpHint, { label: "카드 사용분", children: "쓴 날 가용현금이 줄고 결제일에 보유현금이 줄어듭니다." }));

    const trigger = screen.getByRole("button", { name: "카드 사용분 도움말" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText(/결제일에 보유현금이/)).not.toBeInTheDocument();

    await user.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("dialog", { name: "카드 사용분 도움말" }))
      .toHaveTextContent("쓴 날 가용현금이 줄고 결제일에 보유현금이 줄어듭니다.");
  });

  it("opens from the keyboard and returns focus to the question mark when dismissed", async () => {
    const user = userEvent.setup();
    render(h(HelpHint, { label: "대출 납입", children: "정기 납입과 중도상환입니다." }));

    await user.tab();
    const trigger = screen.getByRole("button", { name: "대출 납입 도움말" });
    expect(trigger).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("dialog", { name: "대출 납입 도움말" })).toBeInTheDocument();

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });
});
