/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, expect, it, vi } from "vitest";
const { retryTask, retryAll, discardTask, adoptLegacyTask, discardLegacyTask } = vi.hoisted(() => ({ retryTask: vi.fn().mockResolvedValue(undefined), retryAll: vi.fn().mockResolvedValue(undefined), discardTask: vi.fn().mockResolvedValue(undefined), adoptLegacyTask: vi.fn().mockResolvedValue(undefined), discardLegacyTask: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/components/inbox-sync-provider", () => ({ useInboxSync: () => ({ pendingTasks: [{ clientId: "failed", title: "실패 작업", state: "failed", attempts: 5, lastError: "서버 연결 실패" }], pendingCount: 1, legacyTasks: [{ id: "legacy", payload: { title: "이전 작업" } }], storageError: null, retryTask, retryAll, discardTask, adoptLegacyTask, discardLegacyTask }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
import { OfflineRecoveryPanel } from "@/components/offline-recovery-panel";
afterEach(() => { cleanup(); vi.clearAllMocks(); });
it("exposes failure and explicit retry/adoption without replaying legacy rows automatically", async () => {
  render(h(OfflineRecoveryPanel));
  expect(screen.getByText(/시도 5회.*서버 연결 실패/)).toBeInTheDocument(); expect(adoptLegacyTask).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /^다시 시도$/ }));
  await waitFor(() => expect(retryTask).toHaveBeenCalledWith("failed"));
  await waitFor(() => expect(screen.getByRole("button", { name: "현재 계정으로 가져오기" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "현재 계정으로 가져오기" }));
  await waitFor(() => expect(adoptLegacyTask).toHaveBeenCalledWith("legacy"));
});
it("requires an explicit confirmation before discarding a queued task", async () => {
  render(h(OfflineRecoveryPanel));
  fireEvent.click(screen.getAllByRole("button", { name: "기기에서 삭제" })[0]);
  expect(discardTask).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /^삭제$/ }));
  await waitFor(() => expect(discardTask).toHaveBeenCalledWith("failed"));
});
