import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { ARKNIGHTS_CATALOG } from "./catalog";
import { ARKNIGHTS_BANNER_REFERENCES, ARKNIGHTS_MIXED_BANNER_REFERENCES } from "./research";
import { getResearchOperatorPortrait } from "./research-portraits";

describe("future reference artwork", () => {
  it("ships a real local portrait for every listed operator except the two shown in the official banner", () => {
    const names = new Set([
      ...ARKNIGHTS_BANNER_REFERENCES.flatMap((banner) => [...banner.operators, ...(banner.exchange?.flatMap((pool) => pool.operators) ?? [])]),
      ...ARKNIGHTS_MIXED_BANNER_REFERENCES.flatMap((banner) => banner.operators.replace(/ 중 \d+명 선택$/, "").split(" · ")),
    ]);
    for (const name of names) {
      const plainName = name.replace(/\s*\([^)]*\)$/, "").trim();
      const portrait = getResearchOperatorPortrait(name);
      if (["탈룰라", "토스카"].includes(plainName)) {
        expect(portrait).toBeUndefined();
        continue;
      }
      expect(portrait, name).toBeDefined();
      expect(portrait!.src).toMatch(/^\/images\/arknights\/operators\/char_[a-z0-9_]+\.png$/);
      const bytes = readFileSync(join(process.cwd(), "public", portrait!.src));
      expect(bytes.subarray(0, 8).toString("hex"), name).toBe("89504e470d0a1a0a");
      const canonical = ARKNIGHTS_CATALOG.operators.find((operator) => operator.name === plainName);
      if (canonical) expect(portrait!.src, name).toBe(canonical.avatar);
    }
    const celebration = ARKNIGHTS_BANNER_REFERENCES.find((banner) => banner.id === "talulah-cn-7-5")!;
    expect(celebration.artwork).toMatchObject({ width: 1560, height: 500 });
    expect(readFileSync(join(process.cwd(), "public", celebration.artwork!.src)).subarray(0, 3).toString("hex")).toBe("ffd8ff");
  });

  it("uses the alter portrait for aliases and leaves unknown names unillustrated", () => {
    expect(getResearchOperatorPortrait("안젤리나 이격 (予愿安洁莉娜)")).toEqual(getResearchOperatorPortrait("안젤리나 이격"));
    expect(getResearchOperatorPortrait("은재 이격")?.src).toContain("char_1045_svash2");
    expect(getResearchOperatorPortrait("호시구마 더 브리처")?.src).toContain("char_1044_hsgma2");
    expect(getResearchOperatorPortrait("미확인 오퍼레이터")).toBeUndefined();
    expect(getResearchOperatorPortrait("constructor")).toBeUndefined();
  });
});
