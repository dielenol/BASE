import { isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { signIn, isDevelopmentBypassEnabled } = vi.hoisted(() => ({
  signIn: vi.fn(),
  isDevelopmentBypassEnabled: vi.fn(),
}));

vi.mock("@/auth", () => ({ signIn }));
vi.mock("@/lib/env", () => ({ isDevelopmentBypassEnabled }));

import SignInPage from "./page";

function findElements(node: ReactNode, type?: string): ReactElement[] {
  if (Array.isArray(node)) return node.flatMap((child) => findElements(child, type));
  if (!isValidElement(node)) return [];
  const children = (node.props as { children?: ReactNode }).children;
  return [...(!type || node.type === type ? [node] : []), ...findElements(children, type)];
}

function textOf(node: ReactNode): string {
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (!isValidElement(node)) return "";
  return textOf((node.props as { children?: ReactNode }).children);
}

describe("sign-in page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isDevelopmentBypassEnabled.mockReturnValue(false);
  });

  it("offers Google sign-in and submits to the original destination", async () => {
    const tree = await SignInPage({ searchParams: Promise.resolve({}) });
    const forms = findElements(tree, "form");
    expect(forms).toHaveLength(1);
    expect(findElements(tree).some((element) =>
      (element.props as { href?: string }).href === "/today",
    )).toBe(false);

    const action = (forms[0].props as { action: () => Promise<void> }).action;
    await action();
    expect(signIn).toHaveBeenCalledOnce();
    expect(signIn).toHaveBeenCalledWith("google", { redirectTo: "/today" });
  });

  it("offers the development bypass without a Google form", async () => {
    isDevelopmentBypassEnabled.mockReturnValue(true);
    const tree = await SignInPage({ searchParams: Promise.resolve({}) });

    expect(findElements(tree, "form")).toHaveLength(0);
    const link = findElements(tree).find((link) =>
      (link.props as { href?: string }).href === "/today",
    );
    expect(link).toBeDefined();
    expect(textOf((link?.props as { children?: ReactNode }).children).trim()).toBe("개발 모드로 들어가기");
  });

  it("shows an accessible recovery alert when authentication fails", async () => {
    const tree = await SignInPage({ searchParams: Promise.resolve({ error: "Configuration" }) });
    const alert = findElements(tree, "div").find((element) =>
      (element.props as { role?: string }).role === "alert",
    );
    expect(alert).toBeDefined();
    expect(textOf((alert?.props as { children?: ReactNode }).children)).toContain(
      "Google 로그인을 완료하지 못했습니다. 잠시 후 다시 시도해주세요.",
    );
  });
});
