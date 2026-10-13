import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/modules/auth/session", () => ({ requireUser: vi.fn(), AuthenticationError: class AuthenticationError extends Error {} }));
vi.mock("@/modules/game-hub/repository", () => ({ getGameRecord: vi.fn(), listGameRecordSummaries: vi.fn(), listGameRecords: vi.fn(), createGameRecord: vi.fn(), updateGameRecord: vi.fn(), deleteGameRecord: vi.fn() }));

import { revalidatePath } from "next/cache";
import { GET, POST } from "@/app/api/v1/game-workspaces/[gameKey]/records/route";
import { DELETE, GET as GET_DETAIL, PATCH } from "@/app/api/v1/game-workspaces/[gameKey]/records/[recordId]/route";
import { PublicHttpError } from "@/lib/errors";
import { AuthenticationError, requireUser } from "@/modules/auth/session";
import { GAME_PROFILES, createEmptyGameRecord } from "@/modules/game-hub/catalog";
import { createGameRecord, deleteGameRecord, getGameRecord, listGameRecordSummaries, listGameRecords, updateGameRecord } from "@/modules/game-hub/repository";

const recordId = "11111111-1111-4111-8111-111111111111";
const gameKey = "monster-hunter";
const expectedUpdatedAt = "2026-10-10T00:00:00.001Z";
const input = { ...createEmptyGameRecord(GAME_PROFILES[0]), title: "회복 장비" };
const record = { ...input, id: recordId, gameKey, updatedAt: expectedUpdatedAt } as const;
const context = (key = gameKey, id = recordId) => ({ params: Promise.resolve({ gameKey: key, recordId: id }) });
const request = (method: string, body?: unknown, origin = "http://localhost") => new Request("http://localhost/api/v1/game-workspaces/monster-hunter/records", {
  method, headers: { origin, "content-type": "application/json" }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireUser).mockResolvedValue({ id: "owner" } as Awaited<ReturnType<typeof requireUser>>);
});

describe("game workspace API boundary", () => {
  it("requires authentication for reads and all mutations", async () => {
    vi.mocked(requireUser).mockRejectedValue(new AuthenticationError());
    expect((await GET(request("GET"), context())).status).toBe(401);
    expect((await POST(request("POST", input), context())).status).toBe(401);
    expect((await PATCH(request("PATCH", { ...input, expectedUpdatedAt }), context())).status).toBe(401);
    expect((await DELETE(request("DELETE", { expectedUpdatedAt }), context())).status).toBe(401);
    expect(listGameRecords).not.toHaveBeenCalled();
    expect(createGameRecord).not.toHaveBeenCalled();
    expect(updateGameRecord).not.toHaveBeenCalled();
    expect(deleteGameRecord).not.toHaveBeenCalled();
  });

  it("rejects foreign origins before authentication or writing", async () => {
    expect((await POST(request("POST", input, "https://foreign.invalid"), context())).status).toBe(401);
    expect((await PATCH(request("PATCH", { ...input, expectedUpdatedAt }, "https://foreign.invalid"), context())).status).toBe(401);
    expect((await DELETE(request("DELETE", { expectedUpdatedAt }, "https://foreign.invalid"), context())).status).toBe(401);
    expect(requireUser).not.toHaveBeenCalled();
    expect(createGameRecord).not.toHaveBeenCalled();
    expect(updateGameRecord).not.toHaveBeenCalled();
    expect(deleteGameRecord).not.toHaveBeenCalled();
  });

  it("rejects unknown games, invalid ids, forged keys and missing update/delete versions", async () => {
    expect((await GET(request("GET"), context("unknown"))).status).toBe(404);
    expect((await POST(request("POST", input), context("unknown"))).status).toBe(404);
    expect((await PATCH(request("PATCH", { ...input, expectedUpdatedAt }), context("unknown"))).status).toBe(404);
    expect((await DELETE(request("DELETE", { expectedUpdatedAt }), context("unknown"))).status).toBe(404);
    expect((await PATCH(request("PATCH", { ...input, expectedUpdatedAt }), context(gameKey, "bad-id"))).status).toBe(400);
    expect((await DELETE(request("DELETE", { expectedUpdatedAt }), context(gameKey, "bad-id"))).status).toBe(400);
    expect((await POST(request("POST", { ...input, userId: "forged" }), context())).status).toBe(400);
    expect((await POST(request("POST", { ...input, fields: { stage: "foreign game" } }), context())).status).toBe(400);
    expect((await PATCH(request("PATCH", input), context())).status).toBe(400);
    expect((await DELETE(request("DELETE", {}), context())).status).toBe(400);
    expect(createGameRecord).not.toHaveBeenCalled();
    expect(updateGameRecord).not.toHaveBeenCalled();
    expect(deleteGameRecord).not.toHaveBeenCalled();
  });

  it("returns session-scoped DTOs and invalidates the hub and game page after successful writes", async () => {
    vi.mocked(listGameRecords).mockResolvedValue([record]);
    vi.mocked(createGameRecord).mockResolvedValue(record);
    vi.mocked(updateGameRecord).mockResolvedValue(record);
    const read = await GET(request("GET"), context());
    expect(await read.json()).toEqual({ records: [record] });
    expect(listGameRecords).toHaveBeenCalledExactlyOnceWith("owner", gameKey);
    expect(revalidatePath).not.toHaveBeenCalled();
    const created = await POST(request("POST", input), context());
    expect(created.status).toBe(201);
    expect(await created.json()).toEqual({ record });
    expect(createGameRecord).toHaveBeenCalledExactlyOnceWith("owner", gameKey, input);
    expect(await (await PATCH(request("PATCH", { ...input, expectedUpdatedAt }), context())).json()).toEqual({ record });
    expect(updateGameRecord).toHaveBeenCalledExactlyOnceWith("owner", gameKey, recordId, input, expectedUpdatedAt);
    expect(await (await DELETE(request("DELETE", { expectedUpdatedAt }), context())).json()).toEqual({ ok: true });
    expect(deleteGameRecord).toHaveBeenCalledExactlyOnceWith("owner", gameKey, recordId, expectedUpdatedAt);
    expect(revalidatePath).toHaveBeenCalledWith("/games");
    expect(revalidatePath).toHaveBeenCalledWith("/games/workspaces/monster-hunter");
    expect(revalidatePath).toHaveBeenCalledTimes(6);
  });

  it("preserves public conflict errors and never invalidates unsuccessful writes", async () => {
    vi.mocked(updateGameRecord).mockRejectedValue(new PublicHttpError(409, "GAME_RECORD_CONFLICT", "충돌"));
    vi.mocked(deleteGameRecord).mockRejectedValue(new PublicHttpError(404, "GAME_RECORD_NOT_FOUND", "없음"));
    const update = await PATCH(request("PATCH", { ...input, expectedUpdatedAt }), context());
    expect(update.status).toBe(409);
    expect(await update.json()).toMatchObject({ error: "GAME_RECORD_CONFLICT" });
    expect((await DELETE(request("DELETE", { expectedUpdatedAt }), context())).status).toBe(404);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("game summary and detail reads", () => {
  it("keeps the full list contract and returns the opt-in summary projection", async () => {
    const summary = { id: recordId, title: input.title, gameKey: "monster-hunter" as const, status: input.status, updatedAt: expectedUpdatedAt, searchText: "", goalCount: 0, completedGoalCount: 0 };
    vi.mocked(listGameRecordSummaries).mockResolvedValue([summary]);
    const response = await GET(new Request("http://localhost/api/v1/game-workspaces/monster-hunter/records?view=summary"), context());
    expect(await response.json()).toEqual({ records: [summary] });
    expect(listGameRecordSummaries).toHaveBeenCalledExactlyOnceWith("owner", gameKey);
    expect(listGameRecords).not.toHaveBeenCalled();
  });
  it("validates detail identifiers, uses the session owner and safely handles missing records", async () => {
    expect((await GET_DETAIL(request("GET"), context(gameKey, "bad-id"))).status).toBe(400);
    vi.mocked(getGameRecord).mockResolvedValue(undefined);
    expect((await GET_DETAIL(request("GET"), context())).status).toBe(404);
    vi.mocked(getGameRecord).mockResolvedValue(record);
    const response = await GET_DETAIL(request("GET"), context());
    expect(await response.json()).toEqual({ record });
    expect(getGameRecord).toHaveBeenLastCalledWith("owner", gameKey, recordId);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
});
