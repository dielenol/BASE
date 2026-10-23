import { gzipSync, gunzipSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import { encodeTeamCode, parseTeamCode } from "./team-code";
import type { LimbusCatalog } from "./types";

const catalog: LimbusCatalog = {
  metadata: { version: "test", updatedAt: "2026-10-23", importedAt: "2026-10-23", sources: [] },
  identities: Array.from({ length: 12 }, (_, index) => ({ id: `1${String(index + 1).padStart(2, "0")}01`, sinnerId: index + 1, name: "기본 인격", nameEn: "Base", image: "/identity.webp", localization: "ko", rarity: 1, season: "0", keywords: [], skills: [], passive: "", supportPassive: "" })),
  egos: Array.from({ length: 12 }, (_, index) => ({ id: `2${String(index + 1).padStart(2, "0")}01`, sinnerId: index + 1, name: "기본 EGO", nameEn: "Base", image: "/ego.webp", localization: "ko", rank: "ZAYIN", keywords: [], resourceCost: {}, sanityCost: 0, awakening: { id: "s", name: "각성", basePower: 1, coinPower: 1, coins: 1, description: "" }, passive: "" })),
  gifts: [], themePacks: [], choiceEvents: [], growth: { levelCap: 60, xp: [], uptie: {}, xpLux: [], threadLux: [], sourceNote: "" },
};
// Independently produced by upstream constructTeamCode (9d77e15) with its pako gzip
// replaced by node:zlib gzip at level 9. All base IDs, deployment [3,1,6,2,5,4].
const UPSTREAM_SAMPLE = "H4sIAAAAAAAACnMMdkx3dHR0dAp0BlGOroGeYDocKhwKFS6HCAdChR2hwo54hR1tbQEBwS3pYAAAAA==";
function payload(code: string) { return Buffer.from(gunzipSync(Buffer.from(code, "base64")).toString(), "base64"); }
function mutateBits(code: string, mutate: (bits: string[]) => void) {
  const bits = [...Array.from(payload(code), (byte) => byte.toString(2).padStart(8, "0")).join("")];
  mutate(bits);
  const bytes = Buffer.from(Array.from({ length: 70 }, (_, index) => Number.parseInt(bits.slice(index * 8, index * 8 + 8).join(""), 2)));
  return gzipSync(bytes.toString("base64")).toString("base64");
}

describe("Limbus game team codes", () => {
  it("imports a known upstream sample and preserves active deployment order", async () => {
    const members = await parseTeamCode(UPSTREAM_SAMPLE, catalog);
    expect(members.filter((entry) => entry.active).map((entry) => entry.sinnerId)).toEqual([3, 1, 6, 2, 5, 4]);
    expect(members).toHaveLength(12);
    expect(members.find((entry) => entry.sinnerId === 1)).toEqual({ sinnerId: 1, identityId: "10101", egoIds: ["20101"], active: true });
    const exported = await encodeTeamCode(members, catalog);
    expect(payload(exported)).toEqual(payload(UPSTREAM_SAMPLE));
    expect(await parseTeamCode(exported, catalog)).toEqual(members);
  });

  it("uses the upstream base ZAYIN fallback while keeping other slots empty", async () => {
    const members = (await parseTeamCode(UPSTREAM_SAMPLE, catalog)).map((entry) => ({ ...entry, egoIds: [], active: false }));
    const result = await parseTeamCode(await encodeTeamCode(members, catalog), catalog);
    expect(result.every((entry) => !entry.active && entry.egoIds.length === 1 && entry.egoIds[0] === `2${String(entry.sinnerId).padStart(2, "0")}01`)).toBe(true);
  });

  it("rejects unknown IDs and duplicate E.G.O ranks before exporting", async () => {
    const members = await parseTeamCode(UPSTREAM_SAMPLE, catalog);
    await expect(encodeTeamCode(members.map((entry, index) => index ? entry : { ...entry, identityId: "10399" }), catalog)).rejects.toThrow("카탈로그");
    await expect(encodeTeamCode(members.map((entry, index) => index ? entry : { ...entry, egoIds: [...entry.egoIds, ...entry.egoIds] }), catalog)).rejects.toThrow("하나씩");
    await expect(parseTeamCode(UPSTREAM_SAMPLE, { ...catalog, identities: catalog.identities.slice(1) })).rejects.toThrow("카탈로그");
  });

  it("rejects duplicate or discontinuous deployment positions", async () => {
    const duplicate = mutateBits(UPSTREAM_SAMPLE, (bits) => { bits.splice(8 + 46, 4, ..."0010"); });
    await expect(parseTeamCode(duplicate, catalog)).rejects.toThrow("출전 순서");
    const gap = mutateBits(UPSTREAM_SAMPLE, (bits) => { bits.splice(8, 4, ..."1100"); });
    await expect(parseTeamCode(gap, catalog)).rejects.toThrow("연속");
  });

  it("rejects unsupported versions, rank mismatch, corrupt and oversized data", async () => {
    await expect(parseTeamCode(mutateBits(UPSTREAM_SAMPLE, (bits) => { bits[0] = "1"; }), catalog)).rejects.toThrow("버전");
    await expect(parseTeamCode(UPSTREAM_SAMPLE, { ...catalog, egos: catalog.egos.map((entry) => ({ ...entry, rank: "HE" })) })).rejects.toThrow("등급");
    await expect(parseTeamCode("bad-code", catalog)).rejects.toThrow("Base64");
    await expect(parseTeamCode(gzipSync("A".repeat(10_000)).toString("base64"), catalog)).rejects.toThrow("크기");
    await expect(parseTeamCode(gzipSync("AAAA").toString("base64"), catalog)).rejects.toThrow("560비트");
  });
});
