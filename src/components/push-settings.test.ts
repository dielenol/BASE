/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen } from "@testing-library/react";
import { createElement as h } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { PushSettings } from "@/components/push-settings";

afterEach(cleanup);

describe("PushSettings", () => {
  it("renders the final row shape on the server so hydration does not shift the card", () => {
    const html = renderToString(h(PushSettings));
    expect(html).toContain("이 브라우저의 알림 확인 중");
    expect(html).toContain("disabled");
    expect(html).not.toContain("Web Push를 지원하지 않습니다");
  });

  it("explains when the browser has no Web Push support", () => {
    // jsdom has neither a service worker container nor PushManager.
    render(h(PushSettings));
    expect(screen.getByText("이 브라우저는 Web Push를 지원하지 않습니다.")).toBeInTheDocument();
  });
});
