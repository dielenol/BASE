import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/auth/session", () => ({
  requireUser: vi.fn(), AuthenticationError: class AuthenticationError extends Error {},
}));
vi.mock("@/modules/ledger/repository", () => ({ addLoanPrepayment: vi.fn(), deleteLoanPrepayment: vi.fn() }));

import { DELETE, POST } from "@/app/api/v1/ledger/[entryId]/prepayments/route";
import { PublicHttpError } from "@/lib/errors";
import { AuthenticationError, requireUser } from "@/modules/auth/session";
import { addLoanPrepayment, deleteLoanPrepayment } from "@/modules/ledger/repository";

const payment = { id: "11111111-1111-4111-8111-111111111111", date: "2026-10-19", principalAmount: 100_000, interestAmount: 2_000, feeAmount: 500 };
const context = { params: Promise.resolve({ entryId: "loan-id" }) };
const request = (method: string, body: unknown, origin = "http://localhost") => new Request("http://localhost/api/v1/ledger/loan-id/prepayments", {
  method, headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body),
});

beforeEach(() => { vi.clearAllMocks(); vi.useRealTimers(); });

describe("loan prepayment API boundary", () => {
  it.each([POST, DELETE])("rejects foreign origins and unauthenticated requests before mutation", async (handler) => {
    expect((await handler(request("POST", payment, "https://unrelated.invalid"), context)).status).toBe(401);
    expect(requireUser).not.toHaveBeenCalled();
    vi.mocked(requireUser).mockRejectedValueOnce(new AuthenticationError());
    expect((await handler(request("POST", payment), context)).status).toBe(401);
    expect(addLoanPrepayment).not.toHaveBeenCalled();
    expect(deleteLoanPrepayment).not.toHaveBeenCalled();
  });

  it("validates monetary input and uses the session owner and local date", async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-10-19T16:00:00Z"));
    vi.mocked(requireUser).mockResolvedValue({ id: "owner", timeZone: "Asia/Seoul" } as Awaited<ReturnType<typeof requireUser>>);
    expect((await POST(request("POST", { ...payment, principalAmount: -1 }), context)).status).toBe(400);
    expect(addLoanPrepayment).not.toHaveBeenCalled();
    vi.mocked(addLoanPrepayment).mockResolvedValue({ id: "loan-id" } as Awaited<ReturnType<typeof addLoanPrepayment>>);
    const response = await POST(request("POST", { ...payment, recordExpense: false, userId: "forged" }), context);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ entry: { id: "loan-id" } });
    expect(addLoanPrepayment).toHaveBeenCalledExactlyOnceWith("owner", "loan-id", { ...payment, recordExpense: false }, "2026-10-20");
  });

  it("validates cancellation IDs and returns command errors", async () => {
    vi.mocked(requireUser).mockResolvedValue({ id: "owner", timeZone: "Asia/Seoul" } as Awaited<ReturnType<typeof requireUser>>);
    expect((await DELETE(request("DELETE", { id: "invalid" }), context)).status).toBe(400);
    expect(deleteLoanPrepayment).not.toHaveBeenCalled();
    vi.mocked(deleteLoanPrepayment).mockRejectedValueOnce(new PublicHttpError(409, "PREPAYMENT_NOT_LATEST", "최근 기록부터 취소해주세요."));
    expect((await DELETE(request("DELETE", { id: payment.id }), context)).status).toBe(409);
    vi.mocked(deleteLoanPrepayment).mockResolvedValueOnce({ id: "loan-id" } as Awaited<ReturnType<typeof deleteLoanPrepayment>>);
    const response = await DELETE(request("DELETE", { id: payment.id, userId: "forged" }), context);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ entry: { id: "loan-id" } });
    expect(deleteLoanPrepayment).toHaveBeenLastCalledWith("owner", "loan-id", payment.id);
    vi.mocked(addLoanPrepayment).mockRejectedValueOnce(new PublicHttpError(404, "ENTRY_NOT_FOUND", "원장을 찾을 수 없습니다."));
    expect((await POST(request("POST", payment), context)).status).toBe(404);
  });
});
