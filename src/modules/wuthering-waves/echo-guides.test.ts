import { describe, expect, it } from "vitest";

import { wuwaCatalog } from "./catalog";
import { getWuwaEchoGuide, searchWuwaGuideCharacters, WUWA_ECHO_GUIDES, WUWA_GUIDES_CHECKED_AT } from "./echo-guides";

describe("공명자별 근거 기반 에코 가이드", () => {
  it("covers all 64 catalog entries with 60 individually sourced guides and shares only Rover variants", () => {
    const ids = WUWA_ECHO_GUIDES.flatMap(({ characterIds }) => characterIds);
    expect(WUWA_ECHO_GUIDES).toHaveLength(60);
    expect(new Set(ids).size).toBe(64);
    expect(ids.toSorted()).toEqual(wuwaCatalog.characters.map(({ id }) => id).toSorted());
    for (const character of wuwaCatalog.characters) {
      const guide = getWuwaEchoGuide(character.id)!;
      expect(guide.status).toBe("verified");
      expect(guide.source.publisher).toBe("Prydwen");
      expect(guide.source.url).toMatch(/^https:\/\/www\.prydwen\.gg\/wuthering-waves\/characters\/[a-z-]+$/);
      expect(guide.source.checkedAt).toBe(WUWA_GUIDES_CHECKED_AT);
      expect(guide.presets.length).toBeGreaterThan(0);
      if (guide.characterIds.length > 1) expect(guide.englishName).toMatch(/^Rover /);
    }
  });

  it("resolves every recommended set and main echo to a local catalog image and a valid set threshold", () => {
    for (const guide of WUWA_ECHO_GUIDES) {
      expect(new Set(guide.presets.map(({ id }) => id)).size).toBe(guide.presets.length);
      for (const preset of guide.presets) {
        expect(preset.sets.reduce((sum, { pieces }) => sum + pieces, 0)).toBe(5);
        for (const { sonataId, pieces } of preset.sets) {
          const sonata = wuwaCatalog.sonatas.find(({ id }) => id === sonataId)!;
          expect(sonata, `${guide.englishName}: set ${sonataId}`).toBeDefined();
          expect(sonata.effects.some((effect) => effect.pieces === pieces)).toBe(true);
          expect(sonata.icon).toMatch(/^\/images\/wuthering-waves\/sonatas\/\d+\.webp$/);
        }
        for (const id of preset.mainEchoIds) {
          const echo = wuwaCatalog.echoes.find((entry) => entry.id === id)!;
          expect(echo, `${guide.englishName}: echo ${id}`).toBeDefined();
          expect(echo.icon).toMatch(/^\/images\/wuthering-waves\/echoes\/\d+\.webp$/);
          expect(preset.sets.some(({ sonataId }) => echo.sonataIds.includes(sonataId))).toBe(true);
          expect(preset.slots.some(({ cost }) => cost === echo.cost)).toBe(true);
        }
        expect(preset.slots).toHaveLength(5);
        expect([11, 12]).toContain(preset.slots.reduce((sum, { cost }) => sum + cost, 0));
        expect(preset.slots.every(({ stat }) => Boolean(stat.trim()))).toBe(true);
        expect(preset.substats.length).toBeGreaterThanOrEqual(3);
        expect(preset.explanation.trim()).not.toBe("");
        expect(preset.tips.length).toBeGreaterThan(0);
      }
    }
  });

  it("keeps character mechanics separate from generic elemental templates", () => {
    const cartethyia = getWuwaEchoGuide("1409")!.presets[0];
    expect(cartethyia.slots.map(({ cost }) => cost)).toEqual([4, 4, 1, 1, 1]);
    expect(cartethyia.slots.filter(({ cost }) => cost === 1).every(({ stat }) => stat === "HP %")).toBe(true);
    expect(getWuwaEchoGuide("1303")!.presets[0].explanation).toContain("원능의 권갑 · 견습IV");
    expect(getWuwaEchoGuide("1608")!.presets[0].substats.join(" ")).not.toContain("공명 효율");
    expect(getWuwaEchoGuide("1412")!.presets[0].slots[1].stat).toBe("공격력 %");
    expect(getWuwaEchoGuide("1505")!.presets[0].tips.join(" ")).toContain("230%");
    expect(getWuwaEchoGuide("1209")!.presets[0].substats[0]).toContain("260%");
    expect(getWuwaEchoGuide("1511")!.presets[0].sets.map(({ pieces }) => pieces)).toEqual([1, 2, 2]);
    expect(getWuwaEchoGuide("1306")!.presets[0].sets.map(({ pieces }) => pieces)).toEqual([3, 2]);
    expect(getWuwaEchoGuide("1312")!.presets).toHaveLength(3);
    expect(getWuwaEchoGuide("1309")).toBe(getWuwaEchoGuide("1310"));
  });

  it("searches Korean and researched English names and never invents a guide for unknown characters", () => {
    expect(searchWuwaGuideCharacters(wuwaCatalog, "cartethyia").map(({ id }) => id)).toEqual(["1409"]);
    expect(searchWuwaGuideCharacters(wuwaCatalog, "수수").map(({ id }) => id)).toEqual(["1110"]);
    expect(searchWuwaGuideCharacters(wuwaCatalog, "  sUoMiNg  ").map(({ id }) => id)).toEqual(["1312"]);
    expect(searchWuwaGuideCharacters(wuwaCatalog, "no-such-character")).toEqual([]);
    expect(getWuwaEchoGuide("future-character")).toBeUndefined();
  });
});
