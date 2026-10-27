import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/auth/session", () => ({ requireUser: vi.fn(), AuthenticationError: class AuthenticationError extends Error {} }));
vi.mock("@/modules/ledger/scenario-repository", () => ({ readScenarioPageData: vi.fn(), saveScenarioWorkspace: vi.fn() }));

import { GET, PUT } from "@/app/api/v1/ledger/scenarios/route";
import { PublicHttpError } from "@/lib/errors";
import { AuthenticationError, requireUser } from "@/modules/auth/session";
import { readScenarioPageData, saveScenarioWorkspace } from "@/modules/ledger/scenario-repository";

const body = { expectedRevision: null, expectedRevisionToken: null, expectedBaselineToken: "a".repeat(64), scenarios: [{ id: "scenario-a", name: "절감안 A", overrides: [] }] };
const request = (input: unknown, origin = "http://localhost") => new Request("http://localhost/api/v1/ledger/scenarios", {
  method: "PUT", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(input),
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireUser).mockResolvedValue({ id: "owner", timeZone: "Asia/Seoul" } as Awaited<ReturnType<typeof requireUser>>);
});

describe("scenario API boundary", () => {
  it("requires an authenticated reader and same-origin writer", async () => {
    expect((await PUT(request(body, "https://foreign.invalid"))).status).toBe(401);
    expect(requireUser).not.toHaveBeenCalled();
    vi.mocked(requireUser).mockRejectedValueOnce(new AuthenticationError());
    expect((await GET()).status).toBe(401);
    vi.mocked(requireUser).mockRejectedValueOnce(new AuthenticationError());
    expect((await PUT(request(body))).status).toBe(401);
    expect(saveScenarioWorkspace).not.toHaveBeenCalled();
  });

  it("rejects client snapshots and uses the session owner/date", async () => {
    expect((await PUT(request({ ...body, baseline: {}, userId: "forged-owner" }))).status).toBe(400);
    expect(saveScenarioWorkspace).not.toHaveBeenCalled();
    vi.mocked(saveScenarioWorkspace).mockResolvedValue({ workspace: {} as never, currentBaseline: {} as never, currentBaselineToken: "a".repeat(64) });
    expect((await PUT(request(body))).status).toBe(200);
    expect(saveScenarioWorkspace).toHaveBeenCalledWith("owner", body, expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
    vi.mocked(readScenarioPageData).mockResolvedValue({ workspace: null, currentBaseline: {} as never, currentBaselineToken: "a".repeat(64) });
    const response = await GET();
    expect(await response.json()).toEqual({ workspace: null, currentBaseline: {}, currentBaselineToken: "a".repeat(64) });
    expect(readScenarioPageData).toHaveBeenCalledWith("owner", expect.any(String));
  });

  it("returns revision and baseline conflicts without hiding their cause", async () => {
    vi.mocked(saveScenarioWorkspace).mockRejectedValueOnce(new PublicHttpError(409, "SCENARIO_REVISION_CONFLICT", "다시 불러와주세요."));
    const response = await PUT(request(body));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: "SCENARIO_REVISION_CONFLICT" });
  });
});
