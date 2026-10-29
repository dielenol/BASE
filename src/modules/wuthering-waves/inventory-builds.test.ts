import { describe, expect, it } from "vitest";

import type { GameRecord, GameRecordInput } from "@/modules/game-hub/types";
import type { WuwaCatalog } from "./catalog-types";
import { copyOwnedEchoToBuild, legacyEchoForInventory } from "./inventory-builds";
import type { WuwaOwnedEcho } from "./inventory-state";

const catalog: WuwaCatalog = {
  schemaVersion: 1, version: "test", resourceVersion: "test", fetchedAt: "2026-10-29", sourceUpdatedAt: "2026-10-29", sources: [], limitations: [], images: { count: 0, manifest: [] }, characters: [], weapons: [], items: [],
  echoes: [{ id: "echo_one", name: "도감 에코", icon: "/test/echo.png", description: "", cost: 4, sonataIds: ["sonata_one"] }],
  sonatas: ["one", "two"].map((id) => ({ id: `sonata_${id}`, name: `소나타 ${id}`, icon: `/test/${id}.png`, description: "", effects: [] })),
};
const owned: WuwaOwnedEcho = { id: "owned_one", echoId: "echo_one", setId: "sonata_one", name: "장착 후보", main: "치명타 확률 22%", role: "힐러 겸 서브", level: 25, tuned: 5, locked: true, stats: { critRate: 6.3, critDamage: 12.6, hpPercent: 8.6, flatHp: 480, defPercent: 10.9 } };
const existing = { id: "old", name: "기존 후보", custom: "기존 필드" };
const build: GameRecordInput = { title: "기존 빌드", status: "active", fields: { characterId: "role_one", custom: "유지" }, notes: "유지할 긴 메모", tables: { echoCandidates: [existing], equippedEchoes: [{ slot: "1", candidateId: "old" }], anotherTable: [{ value: "기존 데이터" }] } };
const record: GameRecord = { ...build, id: "record_one", gameKey: "wuthering-waves", updatedAt: "2026-10-29T00:00:00.000Z", tables: { ...build.tables, echoCandidates: [{ id: "legacy", echoId: "echo_one", setId: "sonata_one", name: "이전 후보", main: "공격력 33%", role: "이전 역할", critRate: "6.3", critDamage: "12.6", hpPercent: "8.6", flatHp: "480", defPercent: "10.9", flatDef: "50", custom: "원본 전용" }] } };

describe("공용 창고에서 빌드로 사본 복사", () => {
  it("preserves all existing build data and maps current catalog details and HP/DEF decimals", () => {
    const before = structuredClone(build);
    const source = structuredClone(owned);
    const inventoryBefore = structuredClone(source);
    const copied = copyOwnedEchoToBuild(catalog, build, source);
    expect(build).toEqual(before);
    expect(source).toEqual(inventoryBefore);
    expect(copied).toMatchObject({ title: build.title, status: build.status, fields: build.fields, notes: build.notes });
    expect(copied.tables.anotherTable).toEqual(build.tables.anotherTable);
    expect(copied.tables.equippedEchoes).toEqual(build.tables.equippedEchoes);
    expect(copied.tables.echoCandidates).toHaveLength(2);
    expect(copied.tables.echoCandidates[0]).toEqual(existing);
    expect(copied.tables.echoCandidates[1]).toMatchObject({ id: "warehouse_owned_one", echoId: "echo_one", setId: "sonata_one", slot: "4", set: "소나타 one", name: "장착 후보", main: owned.main, role: owned.role, critRate: "6.3", critDamage: "12.6", hpPercent: "8.6", flatHp: "480", defPercent: "10.9", flatDef: "", flatAtk: "" });
    source.stats.critRate = 9.9;
    source.name = "창고에서 나중에 변경";
    expect(copied.tables.echoCandidates[1].critRate).toBe("6.3");
    expect(copied.tables.echoCandidates[1].name).toBe("장착 후보");
  });

  it("accepts identical species as distinct owned echoes but rejects the same owned ID", () => {
    const copied = copyOwnedEchoToBuild(catalog, build, owned);
    expect(() => copyOwnedEchoToBuild(catalog, copied, owned)).toThrow("이미 이 창고 에코의 사본이 있습니다.");
    const next = copyOwnedEchoToBuild(catalog, copied, { ...owned, id: "owned_two" });
    expect(next.tables.echoCandidates.map((row) => row.id)).toEqual(["old", "warehouse_owned_one", "warehouse_owned_two"]);
  });

  it("allows the hundredth candidate and rejects candidate 101 without mutating the build", () => {
    const almostFull = { ...build, tables: { ...build.tables, echoCandidates: Array.from({ length: 99 }, (_, index) => ({ id: `candidate_${index}` })) } };
    const full = copyOwnedEchoToBuild(catalog, almostFull, owned);
    expect(almostFull.tables.echoCandidates).toHaveLength(99);
    expect(full.tables.echoCandidates).toHaveLength(100);
    expect(() => copyOwnedEchoToBuild(catalog, full, { ...owned, id: "new_one" })).toThrow("100개까지");
    expect(full.tables.echoCandidates).toHaveLength(100);
  });

  it.each<Partial<WuwaOwnedEcho>>([
    { echoId: "missing" }, { setId: "missing" }, { setId: "sonata_two" },
  ])("rejects missing or incompatible catalog references %j", (patch) => {
    expect(() => copyOwnedEchoToBuild(catalog, build, { ...owned, ...patch })).toThrow("도감 에코와 소나타를 확인하세요.");
  });

  it("handles a build with no candidates and uses species name when the owned name is blank", () => {
    const result = copyOwnedEchoToBuild(catalog, { ...build, tables: { anotherTable: build.tables.anotherTable } }, { ...owned, name: "" });
    expect(result.tables.echoCandidates).toHaveLength(1);
    expect(result.tables.echoCandidates[0].name).toBe("도감 에코");
    expect(result.tables.anotherTable).toEqual(build.tables.anotherTable);
  });
});

describe("기존 빌드 후보를 창고로 가져오기", () => {
  it("creates an independent draft without inferring historic level or tuning count", async () => {
    const before = structuredClone(record);
    const echo = await legacyEchoForInventory(record, 0);
    expect(record).toEqual(before);
    expect(echo).toMatchObject({ id: expect.stringMatching(/^legacy_[a-f0-9]{64}$/), echoId: "echo_one", setId: "sonata_one", name: "이전 후보", main: "공격력 33%", role: "이전 역할", level: 0, tuned: 0, locked: false, stats: { critRate: 6.3, critDamage: 12.6, hpPercent: 8.6, flatHp: 480, defPercent: 10.9, flatDef: 50 } });
    echo.stats.critRate = 10.5;
    echo.name = "가져온 뒤 변경";
    expect(record).toEqual(before);
  });

  it("retains unlinked legacy candidates for explicit catalog correction in the editor", async () => {
    const unlinked = { ...record, tables: { echoCandidates: [{ name: "미연결", critRate: " 6.3 ", hpPercent: " ", flatDef: "0" }] } };
    expect(await legacyEchoForInventory(unlinked, 0)).toMatchObject({ echoId: "", setId: "", name: "미연결", level: 0, tuned: 0, stats: { critRate: 6.3, flatDef: 0 } });
    expect((await legacyEchoForInventory(unlinked, 0)).stats).not.toHaveProperty("hpPercent");
  });

  it("retains a unique source identity after reordering, deleting earlier rows and editing its options", async () => {
    const target = record.tables.echoCandidates[0];
    const other = { ...target, id: "other", name: "다른 후보" };
    const original = { ...record, tables: { echoCandidates: [other, target] } };
    const imported = await legacyEchoForInventory(original, 1);
    const reordered = { ...record, tables: { echoCandidates: [target, other] } };
    const deletedEarlier = { ...record, tables: { echoCandidates: [target] } };
    const edited = { ...record, tables: { echoCandidates: [{ ...target, name: "바꾼 이름", critRate: "10.5", role: "다른 역할" }] } };
    expect((await legacyEchoForInventory(reordered, 0)).id).toBe(imported.id);
    expect((await legacyEchoForInventory(deletedEarlier, 0)).id).toBe(imported.id);
    const editedImport = await legacyEchoForInventory(edited, 0);
    expect(editedImport.id).toBe(imported.id);
    expect(editedImport.stats.critRate).toBe(10.5);
    expect(editedImport.name).toBe("바꾼 이름");
  });

  it("distinguishes separate candidate IDs and separate source records even for identical options", async () => {
    const row = record.tables.echoCandidates[0];
    const two = { ...record, tables: { echoCandidates: [{ ...row, id: "source_A" }, { ...row, id: "source_B" }] } };
    const first = await legacyEchoForInventory(two, 0);
    expect((await legacyEchoForInventory(two, 1)).id).not.toBe(first.id);
    expect((await legacyEchoForInventory({ ...two, id: "record_two" }, 0)).id).not.toBe(first.id);
  });

  it("hashes long arbitrary source identifiers to a bounded schema-compatible ID", async () => {
    const row = { ...record.tables.echoCandidates[0], id: "옵션 / ? [] : ".repeat(100) };
    const imported = await legacyEchoForInventory({ ...record, id: "소스 / : ? ".repeat(100), tables: { echoCandidates: [row] } }, 0);
    expect(imported.id).toMatch(/^legacy_[a-f0-9]{64}$/);
    expect(imported.id.length).toBeLessThanOrEqual(120);
  });

  it("keeps ID-less content stable after row and field order changes and deduplicates identical legacy rows", async () => {
    const row = { name: "식별자 없는 후보", echoId: "echo_one", setId: "sonata_one", critRate: "6.3" };
    const same = Object.fromEntries(Object.entries(row).reverse());
    const other = { ...row, name: "다른 내용" };
    const original = { ...record, tables: { echoCandidates: [other, row, same] } };
    const imported = await legacyEchoForInventory(original, 1);
    expect((await legacyEchoForInventory(original, 2)).id).toBe(imported.id);
    const reordered = { ...record, tables: { echoCandidates: [same, other] } };
    expect((await legacyEchoForInventory(reordered, 0)).id).toBe(imported.id);
    expect((await legacyEchoForInventory(reordered, 1)).id).not.toBe(imported.id);
  });

  it("uses canonical content when source IDs are duplicated", async () => {
    const first = { id: "duplicate", name: "첫 후보", critRate: "6.3" };
    const second = { id: "duplicate", name: "다른 후보", critRate: "10.5" };
    const original = { ...record, tables: { echoCandidates: [first, second, { ...first }] } };
    const imported = await legacyEchoForInventory(original, 0);
    expect((await legacyEchoForInventory(original, 2)).id).toBe(imported.id);
    expect((await legacyEchoForInventory(original, 1)).id).not.toBe(imported.id);
    const reordered = { ...record, tables: { echoCandidates: [second, first] } };
    expect((await legacyEchoForInventory(reordered, 1)).id).toBe(imported.id);
  });

  it.each(["-1", "NaN", "Infinity", "100001", "1,000", "잘못된 값"])("rejects corrupt legacy stat %s instead of silently importing zero", async (value) => {
    const invalid = { ...record, tables: { echoCandidates: [{ critRate: value }] } };
    await expect(legacyEchoForInventory(invalid, 0)).rejects.toThrow("기존 후보의 부 옵션 수치를 먼저 수정하세요.");
  });

  it.each([-1, 1, 0.5, Number.NaN])("rejects nonexistent candidate index %s", async (index) => {
    await expect(legacyEchoForInventory(record, index)).rejects.toThrow("가져올 후보가 없습니다.");
  });
});
