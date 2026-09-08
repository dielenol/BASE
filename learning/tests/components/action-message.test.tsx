import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ActionMessage } from "@learning/components/forms/action-message";

describe("ActionMessage", () => {
  it("announces server action errors", () => {
    render(
      <ActionMessage
        state={{ status: "error", message: "입력을 확인하세요." }}
      />,
    );
    expect(screen.getByText("입력을 확인하세요.")).toBeVisible();
  });

  it("renders nothing while idle", () => {
    const { container } = render(
      <ActionMessage state={{ status: "idle", message: "" }} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
