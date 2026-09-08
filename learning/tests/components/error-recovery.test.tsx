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
import { useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import AppError from "@learning/app/app/error";

function AppErrorDocument({ error, ...recovery }: ErrorInfo) {
  if (!(error instanceof Error)) throw error;
  return (
    <html lang="ko">
      <body>
        <AppError
          error={error}
          reset={recovery.reset}
          unstable_retry={recovery.unstable_retry}
        />
      </body>
    </html>
  );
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
  it("re-fetches a failed server payload when the dependency recovers", async () => {
    const errorComponent: ErrorComponent = AppErrorDocument;
    let dependencyAvailable = false;
    const loadServerPayload = vi.fn(() =>
      dependencyAvailable ? null : new Error("Temporary database outage"),
    );

    function RouterFixture() {
      const [failure, setFailure] = useState(loadServerPayload);
      const router: AppRouterInstance = {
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
      within(errorDocument.body).getByRole("button", { name: "다시 시도" }),
    ).toBeVisible();
    // The remote dependency recovers, but the current RSC payload still holds
    // the previous failure. Clearing boundary state alone cannot repair it.
    dependencyAvailable = true;
    const loadsBeforeRetry = loadServerPayload.mock.calls.length;
    await act(async () => {
      fireEvent.click(
        within(errorDocument.body).getByRole("button", {
          name: "다시 시도",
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
      within(errorDocument.body).queryByRole("button", { name: "다시 시도" }),
    ).not.toBeInTheDocument();
  });
});
