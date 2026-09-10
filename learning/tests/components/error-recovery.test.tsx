import { act, fireEvent, within } from "@testing-library/react";
import {
  ErrorBoundaryHandler,
  type ErrorComponent,
  type ErrorInfo,
} from "next/dist/client/components/error-boundary";
import {
  AppRouterContext,
  type AppRouterInstance,
} from "next/dist/shared/lib/app-router-context.shared-runtime";
import { useState, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import AppError from "@learning/app/app/error";
import WorkspaceError from "@/app/(app)/error";
import CalendarError from "@/app/(app)/calendar/error";
import WorkshopError from "../../learning-labs/week-07/template/app/learn/[slug]/error";

function createErrorDocument(ErrorView: ComponentType<{
  error: Error;
  reset: () => void;
  retry: () => void;
}>): ErrorComponent {
  return function ErrorDocument({ error, ...recovery }: ErrorInfo) {
    if (!(error instanceof Error)) throw error;
    return (
      <html lang="ko">
        <body>
          <ErrorView error={error} reset={recovery.reset} retry={recovery.retry} />
        </body>
      </html>
    );
  };
}

function ServerPayload({ failure }: { failure: Error | null }) {
  if (failure) throw failure;
  return <h1>복구된 학습 대시보드</h1>;
}

let frame: HTMLIFrameElement;
let root: Root;

beforeEach(() => {
  // Mount a complete document so the learning segment error boundary is isolated.
  frame = document.createElement("iframe");
  document.body.append(frame);
  root = createRoot(frame.contentDocument!);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(async () => {
  await act(async () => root.unmount());
  frame.remove();
  vi.restoreAllMocks();
});

describe("Next.js error recovery", () => {
  it.each([
    { name: "learning", ErrorView: AppError, button: "다시 시도" },
    { name: "workspace", ErrorView: WorkspaceError, button: "다시 시도" },
    { name: "calendar", ErrorView: CalendarError, button: "다시 불러오기" },
    { name: "workshop", ErrorView: WorkshopError, button: "같은 요청 다시 시도" },
  ])("$name re-fetches a failed server payload when the dependency recovers", async ({ ErrorView, button }) => {
    const errorComponent = createErrorDocument(ErrorView);
    let dependencyAvailable = false;
    const loadServerPayload = vi.fn(() =>
      dependencyAvailable ? null : new Error("Temporary database outage"),
    );

    function RouterFixture() {
      const [failure, setFailure] = useState(loadServerPayload);
      const router: AppRouterInstance = {
        bfcacheId: "error-recovery-test",
        back: vi.fn(),
        forward: vi.fn(),
        push: vi.fn(),
        replace: vi.fn(),
        prefetch: vi.fn(),
        refresh: () => setFailure(loadServerPayload()),
      };

      return (
        <AppRouterContext.Provider value={router}>
          <ErrorBoundaryHandler
            pathname="/learning"
            errorComponent={errorComponent}
          >
            <html lang="ko">
              <body>
                <ServerPayload failure={failure} />
              </body>
            </html>
          </ErrorBoundaryHandler>
        </AppRouterContext.Provider>
      );
    }

    await act(async () => root.render(<RouterFixture />));
    const errorDocument = frame.contentDocument!;
    expect(
      within(errorDocument.body).getByRole("button", { name: button }),
    ).toBeVisible();
    // The remote dependency recovers, but the current RSC payload still holds
    // the previous failure. Clearing boundary state alone cannot repair it.
    dependencyAvailable = true;
    const loadsBeforeRetry = loadServerPayload.mock.calls.length;
    await act(async () => {
      fireEvent.click(
        within(errorDocument.body).getByRole("button", {
          name: button,
        }),
      );
    });

    expect(loadServerPayload).toHaveBeenCalledTimes(loadsBeforeRetry + 1);
    expect(
      within(errorDocument.body).getByRole("heading", {
        name: "복구된 학습 대시보드",
      }),
    ).toBeVisible();
    expect(
      within(errorDocument.body).queryByRole("button", { name: button }),
    ).not.toBeInTheDocument();
  });
});
