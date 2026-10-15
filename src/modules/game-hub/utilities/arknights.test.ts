import { describe, expect, it } from "vitest";

import { checkArknightsAlternatives, checkArknightsOperator, compareArknightsSquad } from "@/modules/game-hub/utilities/arknights";

const requirement = { operator: "Exusiai", requiredElite: "2", requiredLevel: "60", requiredMastery: "3", requiredModule: "2" };
const owned = { operator: "Exusiai", owned: "보유", elite: "2", level: "60", mastery: "3", module: "2" };

describe("Arknights ownership and training", () => {
  it("compares owned operators at exactly equal milestones", () => {
    expect(checkArknightsOperator(requirement, [owned]).status).toBe("충족");
    expect(compareArknightsSquad([requirement, {}], [owned])).toHaveLength(1);
  });
  it("reports missing ownership independently from training", () => {
    expect(checkArknightsOperator(requirement, []).status).toBe("미보유");
    expect(checkArknightsOperator(requirement, [{ ...owned, owned: "미보유" }]).ownership).toBe("미보유");
    expect(checkArknightsOperator(requirement, [{ ...owned, owned: "" }]).status).toBe("확인 필요");
  });
  it("reports numeric deficits without parsing old skill/module prose", () => {
    const result = checkArknightsOperator(requirement, [{ ...owned, level: "40", mastery: "1", module: "0" }]);
    expect(result.status).toBe("육성 부족");
    expect(result.training.map((item) => item.deficit)).toEqual([undefined, 20, 2, 2]);
    expect(checkArknightsOperator({ operator: "Exusiai", mastery: "M3", module: "2단계" }, [owned]).status).toBe("확인 필요");
  });
  it("does not approve missing, invalid, or out-of-range values", () => {
    for (const value of ["", "unknown", "91", "-1", "1.5"]) expect(checkArknightsOperator(requirement, [{ ...owned, level: value }]).status).toBe("확인 필요");
    expect(checkArknightsOperator({ ...requirement, requiredMastery: "" }, [owned]).training[2].status).toBe("미입력");
  });
  it("normalizes names but treats duplicate normalized roster entries as ambiguous", () => {
    expect(checkArknightsOperator(requirement, [{ ...owned, operator: "  ＥＸＵＳＩＡＩ  " }]).status).toBe("충족");
    const result = checkArknightsOperator(requirement, [owned, { ...owned, operator: " exusiai " }]);
    expect(result.ownership).toBe("중복 이름");
    expect(result.status).toBe("확인 필요");
  });
  it("respects promotion ordering across level resets", () => {
    expect(checkArknightsOperator({ ...requirement, requiredElite: "1", requiredLevel: "80" }, [{ ...owned, level: "1" }]).training[1].status).toBe("충족");
    expect(checkArknightsOperator(requirement, [{ ...owned, elite: "1", level: "80" }]).training[1].status).toBe("부족");
  });
  it("checks replacement ownership and training, preserving manual conditions", () => {
    const candidates = [{ requiredOperator: "Exusiai", replacementOperator: "Kroos", conditions: "사거리와 처치 타이밍 확인" }];
    expect(checkArknightsAlternatives([requirement], [], candidates)[0].check.status).toBe("미보유");
    const result = checkArknightsAlternatives([requirement], [{ ...owned, operator: "Kroos", mastery: "2" }], candidates)[0];
    expect(result.check.status).toBe("육성 부족");
    expect(result.conditions).toBe("사거리와 처치 타이밍 확인");
    expect(checkArknightsAlternatives([], [{ ...owned, operator: "Kroos" }], candidates)[0].requirementFound).toBe(false);
    expect(checkArknightsAlternatives([requirement], [{ ...owned, operator: "Kroos" }], candidates)[0].check.status).toBe("충족");
  });
});
