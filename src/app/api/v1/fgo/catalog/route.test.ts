import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/modules/auth/session", () => ({ requireUser: vi.fn(), AuthenticationError: class AuthenticationError extends Error {} }));
vi.mock("@/modules/fgo/atlas", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/modules/fgo/atlas")>(),
  getFgoCatalog: vi.fn(), getFgoDetail: vi.fn(), getFgoFarming: vi.fn(),
}));

import { GET as catalog } from "./route";
import { GET as detail } from "../detail/route";
import { GET as farming } from "../farming/route";
import { PublicHttpError } from "@/lib/errors";
import { AuthenticationError, requireUser } from "@/modules/auth/session";
import { getFgoCatalog, getFgoDetail, getFgoFarming } from "@/modules/fgo/atlas";

const request = (query: string) => new Request(`http://localhost/api/v1/fgo/catalog?${query}`);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireUser).mockResolvedValue({ id: "owner" } as Awaited<ReturnType<typeof requireUser>>);
});

describe("authenticated FGO public data routes", () => {
  it("requires authentication before every data access", async () => {
    vi.mocked(requireUser).mockRejectedValue(new AuthenticationError());
    for (const read of [catalog, detail, farming]) {
      const response = await read(request("region=KR&kind=servant&id=100100"));
      expect(response.status).toBe(401);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
    }
    expect(getFgoCatalog).not.toHaveBeenCalled(); expect(getFgoDetail).not.toHaveBeenCalled(); expect(getFgoFarming).not.toHaveBeenCalled();
  });
  it("rejects invalid region, kind and IDs before requesting upstream data", async () => {
    expect((await catalog(request("region=CN"))).status).toBe(400);
    expect((await farming(request("region=KR%2F.."))).status).toBe(400);
    for (const query of ["region=KR&kind=quest&id=1", "region=JP&kind=servant&id=0", "region=KR&kind=equip&id=https://evil.test"]) expect((await detail(request(query))).status).toBe(400);
    expect(getFgoCatalog).not.toHaveBeenCalled(); expect(getFgoDetail).not.toHaveBeenCalled(); expect(getFgoFarming).not.toHaveBeenCalled();
  });
  it("returns the direct data contract and private response caching", async () => {
    const data = { region: "KR" as const, fetchedAt: "2026-10-23", servants: [], equips: [], items: [] };
    vi.mocked(getFgoCatalog).mockResolvedValue(data);
    const response = await catalog(request("region=KR"));
    expect(await response.json()).toEqual(data);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(getFgoCatalog).toHaveBeenCalledExactlyOnceWith("KR");
  });
  it("passes validated region, kind and ID to detail and farming readers", async () => {
    const detailData = { id: 100100, collectionNo: 2, name: "알트리아", kind: "servant" as const, rarity: 5, className: "saber", face: "https://static.atlasacademy.io/KR/Faces/f_1001000.png", atkMax: 11000, hpMax: 15000, illustrations: [], skills: [], noblePhantasms: [], ascensionMaterials: {}, skillMaterials: {}, appendSkillMaterials: {} };
    const farmData = { region: "JP" as const, sourceRegion: "JP" as const, fetchedAt: "2026-10-23", notice: "일본 통계", quests: [] };
    vi.mocked(getFgoDetail).mockResolvedValue(detailData);
    vi.mocked(getFgoFarming).mockResolvedValue(farmData);
    const detailResponse = await detail(request("region=KR&kind=servant&id=100100"));
    const farmResponse = await farming(request("region=JP"));
    expect(await detailResponse.json()).toEqual(detailData);
    expect(await farmResponse.json()).toEqual(farmData);
    expect(getFgoDetail).toHaveBeenCalledExactlyOnceWith("KR", "servant", 100100);
    expect(getFgoFarming).toHaveBeenCalledExactlyOnceWith("JP");
    expect(detailResponse.headers.get("cache-control")).toBe("private, no-store");
    expect(farmResponse.headers.get("cache-control")).toBe("private, no-store");
  });
  it("keeps external failures as recoverable public 502 errors", async () => {
    vi.mocked(getFgoFarming).mockRejectedValue(new PublicHttpError(502, "FGO_DATA_UNAVAILABLE", "데이터 없음"));
    const response = await farming(request("region=JP"));
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ error: "FGO_DATA_UNAVAILABLE" });
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
});
