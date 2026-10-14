/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { useFormStatus } = vi.hoisted(() => ({ useFormStatus: vi.fn() }));

vi.mock("react-dom", async (importOriginal) => ({
  ...await importOriginal<typeof import("react-dom")>(),
  useFormStatus,
}));

import { SignInButton } from "./sign-in-button";

describe("sign-in button", () => {
  beforeEach(() => useFormStatus.mockReturnValue({ pending: false }));
  afterEach(cleanup);

  it("allows Google sign-in while the form is idle", () => {
    render(createElement(SignInButton));
    const button = screen.getByRole("button", { name: "Google로 로그인" });
    expect(button).not.toBeDisabled();
    expect(button).toHaveAttribute("type", "submit");
    expect(button).toHaveAttribute("aria-busy", "false");
  });

  it("disables duplicate submission and announces progress while pending", () => {
    useFormStatus.mockReturnValue({ pending: true });
    render(createElement(SignInButton));
    const button = screen.getByRole("button", { name: "Google 로그인 중…" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Google 로그인 중…");
  });
});
