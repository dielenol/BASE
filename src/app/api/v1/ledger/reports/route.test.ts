import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/auth/session", () => ({ requireUser: vi.fn(), AuthenticationError: class AuthenticationError extends Error {} }));
vi.mock("@/modules/ledger/report-repository", () => ({ readMonthlyReports: vi.fn(), saveMonthlyReport: vi.fn() }));

import { GET, PUT } from "@/app/api/v1/ledger/reports/route";
import { PublicHttpError } from "@/lib/errors";
import { AuthenticationError, requireUser } from "@/modules/auth/session";
import { createDefaultReport } from "@/modules/ledger/report-domain";
import { readMonthlyReports, saveMonthlyReport } from "@/modules/ledger/report-repository";

const body = { report: createDefaultReport("2026-08"), expectedRevision: null, expectedRevisionToken: null };
const request = (input: unknown, origin = "http://localhost") => new Request("http://localhost/api/v1/ledger/reports", {
  method: "PUT", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(input),
});
const get = (query = "year=2026") => GET(new Request(`http://localhost/api/v1/ledger/reports?${query}`));
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireUser).mockResolvedValue({ id: "owner" } as Awaited<ReturnType<typeof requireUser>>);
});

describe("monthly sharing report API", () => {
  it("requires authentication and rejects foreign-origin writes before reading the session", async () => {
    expect((await PUT(request(body, "https://foreign.invalid"))).status).toBe(401);
    expect(requireUser).not.toHaveBeenCalled();
    vi.mocked(requireUser).mockRejectedValueOnce(new AuthenticationError());
    expect((await get()).status).toBe(401);
    vi.mocked(requireUser).mockRejectedValueOnce(new AuthenticationError());
    expect((await PUT(request(body))).status).toBe(401);
    expect(saveMonthlyReport).not.toHaveBeenCalled();
    expect(readMonthlyReports).not.toHaveBeenCalled();
  });

  it("rejects invalid years, values and forged ownership before repository access", async () => {
    for (const query of ["", "year=1899", "year=9999", "year=2026.5", "year=2026x", "year="]) expect((await get(query)).status).toBe(400);
    expect((await PUT(request({ ...body, userId: "forged" }))).status).toBe(400);
    expect((await PUT(request({ ...body, report: { ...body.report, salary: -1 } }))).status).toBe(400);
    expect(saveMonthlyReport).not.toHaveBeenCalled();
    expect(readMonthlyReports).not.toHaveBeenCalled();
  });

  it("reads and saves the session owner's independent manual report", async () => {
    vi.mocked(readMonthlyReports).mockResolvedValue({ reports: [] });
    expect(await (await get()).json()).toEqual({ reports: [] });
    expect(readMonthlyReports).toHaveBeenCalledWith("owner", 2026);
    const saved = { ...body.report, revision: 1, revisionToken: "00000000-0000-4000-8000-000000000001", updatedAt: "2026-08-01T00:00:00.000Z" };
    vi.mocked(saveMonthlyReport).mockResolvedValue({ report: saved });
    expect(await (await PUT(request(body))).json()).toEqual({ report: saved });
    expect(saveMonthlyReport).toHaveBeenCalledWith("owner", body);
  });

  it("preserves the revision conflict and rejects invalid JSON", async () => {
    vi.mocked(saveMonthlyReport).mockRejectedValueOnce(new PublicHttpError(409, "REPORT_REVISION_CONFLICT", "다시 불러와주세요."));
    const response = await PUT(request(body));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: "REPORT_REVISION_CONFLICT" });
    expect((await PUT(new Request("http://localhost/api/v1/ledger/reports", { method: "PUT", body: "{" }))).status).toBe(400);
  });
});
