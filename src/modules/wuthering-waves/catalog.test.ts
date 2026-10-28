import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { wuwaCatalog } from "./catalog";
import type { WuwaCost } from "./catalog-types";

const requireNext = createRequire(import.meta.resolve("next/package.json"));
const sharp = requireNext("sharp");
const allEntities = [...wuwaCatalog.characters, ...wuwaCatalog.weapons, ...wuwaCatalog.echoes, ...wuwaCatalog.sonatas, ...wuwaCatalog.items];
function checkCost(cost: WuwaCost) {
  const items = new Set(wuwaCatalog.items.map(({ id }) => id));
  for (const [id, count] of Object.entries(cost)) {
    expect(items.has(id), `Referenced item ${id}`).toBe(true);
    expect(Number.isInteger(count) && count > 0).toBe(true);
  }
}
describe("Wuthering Waves immutable Korean catalog", () => {
  it("covers every normal roster, equipment, echo, sonata and referenced progression item in the pinned release", () => {
    expect(wuwaCatalog.schemaVersion).toBe(1);
    expect(wuwaCatalog.version).toBe("3.7.0");
    expect(wuwaCatalog.resourceVersion).toBe("3.7.8");
    expect([wuwaCatalog.characters.length, wuwaCatalog.weapons.length, wuwaCatalog.echoes.length, wuwaCatalog.sonatas.length, wuwaCatalog.items.length]).toEqual([64, 124, 229, 37, 148]);
    expect(wuwaCatalog.sources.every(({ revision }) => /^[0-9a-f]{40}$/.test(revision))).toBe(true);
    expect(Date.parse(wuwaCatalog.sourceUpdatedAt)).toBeLessThanOrEqual(Date.parse(wuwaCatalog.fetchedAt));
    for (const entities of [wuwaCatalog.characters, wuwaCatalog.weapons, wuwaCatalog.echoes, wuwaCatalog.sonatas, wuwaCatalog.items]) {
      expect(new Set(entities.map(({ id }) => id)).size).toBe(entities.length);
    }
    for (const entity of allEntities) {
      expect(entity.id).toMatch(/^\d+$/);
      expect(entity.name.trim()).not.toBe("");
      expect(entity.name).not.toMatch(/^(RoleInfo_|WeaponConf_|MonsterInfo_|PhantomFetter_|ItemInfo_)/);
      expect(entity.icon).toMatch(/^\/images\/wuthering-waves\/(characters|weapons|echoes|sonatas|items)\/\d+\.webp$/);
    }
    // IsShow=false is not a valid character exclusion: the shipped table sets it on Yangyang too.
    expect(wuwaCatalog.characters.find(({ id }) => id === "1402")?.name).toBe("양양");
    expect(wuwaCatalog.characters.filter(({ id }) => ["1501", "1502", "1604", "1605", "1406", "1408", "1309", "1310"].includes(id))).toHaveLength(8);
  });

  it("keeps all costs and sonatas referentially valid without shifting skill upgrade levels", () => {
    const sonatas = new Set(wuwaCatalog.sonatas.map(({ id }) => id));
    for (const echo of wuwaCatalog.echoes) {
      expect([1, 3, 4]).toContain(echo.cost);
      expect(echo.sonataIds.length).toBeGreaterThan(0);
      expect(echo.sonataIds.every((id) => sonatas.has(id))).toBe(true);
    }
    for (const sonata of wuwaCatalog.sonatas) {
      expect(sonata.effects.length).toBeGreaterThan(0);
      expect(sonata.effects.every(({ pieces, description }) => pieces > 0 && description.length > 0)).toBe(true);
    }
    for (const entity of [...wuwaCatalog.characters, ...wuwaCatalog.weapons]) {
      const caps = "baseAttack" in entity && entity.rarity <= 2 ? [20, 40, 50, 60, 70] : [20, 40, 50, 60, 70, 80, 90];
      expect(entity.ascensions.map(({ phase }) => phase)).toEqual(caps.map((_, index) => index));
      expect(entity.ascensions.map(({ maxLevel }) => maxLevel)).toEqual(caps);
      expect(entity.ascensions[0].cost).toEqual({});
      entity.ascensions.forEach(({ cost }) => checkCost(cost));
    }
    for (const character of wuwaCatalog.characters) {
      expect(character.skills.length).toBeGreaterThanOrEqual(5);
      expect(new Set(character.skills.map(({ id }) => id)).size).toBe(character.skills.length);
      expect(character.nodeCosts).toHaveLength(10);
      for (const skill of character.skills) { expect(skill.levelCosts).toHaveLength(9); skill.levelCosts.forEach(checkCost); }
      character.nodeCosts?.forEach(({ cost }) => checkCost(cost));
    }
    const yangyang = wuwaCatalog.characters.find(({ id }) => id === "1402")!;
    expect(yangyang.skills.find(({ id }) => id === "1000101")?.levelCosts[0]).toEqual({ "43020011": 2, "41100031": 2, "2": 1500 });
    expect(yangyang.ascensions[1].cost).toEqual({ "41100031": 4, "2": 5000 });
    // Weapon row zero is the cost to leave level 20. It must appear on destination phase one.
    expect(wuwaCatalog.weapons.find(({ id }) => id === "21010074")?.ascensions[1].cost).toEqual({ "41100011": 5, "2": 8000 });
    expect(wuwaCatalog.weapons.find(({ id }) => id === "21010074")?.ascensions[6].cost).toEqual({ "43020044": 10, "41100014": 7, "2": 96000 });
  });

  it("decodes every referenced local WebP and verifies its immutable source, signature, dimensions and content hash", async () => {
    const manifest = new Map(wuwaCatalog.images.manifest.map((image) => [image.path, image]));
    const references = new Set(allEntities.map(({ icon }) => icon));
    expect(wuwaCatalog.images.count).toBe(602);
    expect(manifest.size).toBe(wuwaCatalog.images.count);
    expect([...references].sort()).toEqual([...manifest.keys()].sort());
    await Promise.all([...manifest.values()].map(async (image) => {
      const bytes = await readFile(path.join(process.cwd(), "public", image.path));
      expect(bytes.subarray(0, 4).toString("ascii")).toBe("RIFF");
      expect(bytes.subarray(8, 12).toString("ascii")).toBe("WEBP");
      expect(createHash("sha256").update(bytes).digest("hex")).toBe(image.sha256);
      const { info } = await sharp(bytes).raw().toBuffer({ resolveWithObject: true });
      expect([info.width, info.height]).toEqual([image.width, image.height]);
      expect(info.width).toBeGreaterThanOrEqual(8);
      expect(info.height).toBeGreaterThanOrEqual(8);
      expect(Math.max(info.width, info.height)).toBeLessThanOrEqual(192);
      expect(image.source).toMatch(/^https:\/\/raw\.githubusercontent\.com\/555me\/Wuthering-Waves-GameAssets\/a59e6fccfd7e04bc6470315737941609bc7b4acf\/UI\/.+\.png$/);
    }));
    for (const category of ["characters", "weapons", "echoes", "sonatas", "items"]) {
      const files = await readdir(path.join(process.cwd(), "public/images/wuthering-waves", category));
      expect(files.every((file) => references.has(`/images/wuthering-waves/${category}/${file}`))).toBe(true);
    }
  }, 30_000);
});
