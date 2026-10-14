import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ select: vi.fn(), get: vi.fn(), publicAsset: vi.fn() }));
vi.mock("@/db/client", () => ({ getDb: () => ({ select: mocks.select }) }));
vi.mock("@vercel/blob", () => ({ get: mocks.get, put: vi.fn(), del: vi.fn() }));
vi.mock("@/lib/env", () => ({ requireEnv: () => "test-token" }));
vi.mock("./publication", () => ({ isPublicCareerAsset: mocks.publicAsset }));
import { careerAssetResponse } from "./assets";

const id = "df02c998-40f9-4a77-a62e-402f4325d5c6";
const ownerId = "8f61f345-b7a3-416e-bd96-f0a0b4e1cb46";
const asset = { id, userId: ownerId, pathname: `career/${ownerId}/${id}.png`, contentType: "image/png", size: 8, originalName: "proof.png" };
function result(rows: unknown[]) { return { from: () => ({ where: () => ({ limit: async () => rows }) }) }; }
beforeEach(() => {
  vi.clearAllMocks();
  mocks.get.mockResolvedValue({ statusCode: 200, blob: { contentType: "image/png", size: 8 }, stream: new ReadableStream() });
});
describe("career asset access", () => {
  it("checks ownership for private preview and sends strict no-store image responses", async () => {
    mocks.select.mockReturnValueOnce(result([asset]));
    const response = await careerAssetResponse(id, ownerId);
    expect(response.headers.get("cache-control")).toBe("private, no-store, max-age=0");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(mocks.get).toHaveBeenCalledWith(asset.pathname, { access: "private", token: "test-token", useCache: false });
    mocks.select.mockReturnValueOnce(result([]));
    await expect(careerAssetResponse(id, "other-owner")).rejects.toMatchObject({ status: 404 });
    expect(mocks.get).toHaveBeenCalledTimes(1);
  });
  it("rejects unpublished images before any storage or owner lookup", async () => {
    mocks.publicAsset.mockResolvedValue(false);
    await expect(careerAssetResponse(id)).rejects.toMatchObject({ status: 404 });
    expect(mocks.select).not.toHaveBeenCalled();
    expect(mocks.get).not.toHaveBeenCalled();
  });
  it("checks current publication on each anonymous request so revocation denies new requests", async () => {
    const old = process.env.ALLOWED_GOOGLE_EMAIL;
    process.env.ALLOWED_GOOGLE_EMAIL = "owner@example.com";
    mocks.publicAsset.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    mocks.select.mockReturnValueOnce(result([{ id: ownerId }])).mockReturnValueOnce(result([asset]));
    try {
      expect((await careerAssetResponse(id)).status).toBe(200);
      await expect(careerAssetResponse(id)).rejects.toMatchObject({ status: 404 });
      expect(mocks.publicAsset).toHaveBeenCalledTimes(2);
      expect(mocks.get).toHaveBeenCalledTimes(1);
    } finally { if (old === undefined) delete process.env.ALLOWED_GOOGLE_EMAIL; else process.env.ALLOWED_GOOGLE_EMAIL = old; }
  });
  it("blocks knowledge paths and MIME mismatches even if the asset table is corrupted", async () => {
    mocks.select.mockReturnValueOnce(result([{ ...asset, pathname: `knowledge/${ownerId}/secret.png` }]));
    await expect(careerAssetResponse(id, ownerId)).rejects.toMatchObject({ status: 404 });
    expect(mocks.get).not.toHaveBeenCalled();
    mocks.select.mockReturnValueOnce(result([asset]));
    mocks.get.mockResolvedValueOnce({ statusCode: 200, blob: { contentType: "text/html", size: 8 }, stream: new ReadableStream() });
    await expect(careerAssetResponse(id, ownerId)).rejects.toMatchObject({ status: 404 });
  });
});
