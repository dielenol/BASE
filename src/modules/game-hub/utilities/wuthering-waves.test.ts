import { describe, expect, it } from "vitest";
import { compareEchoes, ECHO_STATS, scoreEcho, statDeficit, WUWA_UTILITY } from "./wuthering-waves";

describe("명조 수치 도구", () => {
  it("기본 치명타 가중합과 옵션 없음(0)을 구분한다", () => {
    const result = scoreEcho({ critRate: "8.1", critDamage: "16.2" }, {});
    expect(result.score).toBeCloseTo(32.4);
    expect(result.missing).toContain("공격력 (%)");
    expect(result.terms.find((term) => term.key === "atkPercent")?.value).toBe(0);
    expect(ECHO_STATS).toHaveLength(13);
    expect(WUWA_UTILITY.tables?.map((table) => table.key)).toEqual(["echoCandidates", "statTargets"]);
  });
  it("사용자 가중치·0 가중치·고정 공격력을 그대로 적용한다", () => {
    expect(scoreEcho({ critRate: "8", critDamage: "20", atkPercent: "10", flatAtk: "50" }, { weight_critRate: "0", weight_critDamage: "0.5", weight_atkPercent: "3", weight_flatAtk: "0.1" }).score).toBe(45);
    expect(scoreEcho({}, {}).score).toBe(0);
  });
  it("HP·방어력 옵션을 보존하고 선택한 가중치로 비교한다", () => {
    const echo = { hpPercent: "10", flatHp: "400", defPercent: "12", flatDef: "50" };
    expect(scoreEcho(echo, {}).score).toBe(0);
    expect(scoreEcho(echo, { weight_hpPercent: "2", weight_flatHp: "0.01", weight_defPercent: "1", weight_flatDef: "0.1" }).score).toBe(41);
  });
  it.each(["abc", "-1", "NaN", "Infinity", "0x10", "1e999"])('%s 수치를 0으로 숨기지 않는다', (value) => {
    expect(scoreEcho({ critRate: value }, {}).score).toBeUndefined();
    expect(scoreEcho({ atkPercent: value }, {}).errors.length).toBeGreaterThan(0);
    expect(scoreEcho({}, { weight_critRate: value }).score).toBeUndefined();
  });
  it("지운 가중치는 기본값으로 되돌리지 않으며 오버플로를 차단한다", () => {
    expect(scoreEcho({}, { weight_critRate: "" }).score).toBeUndefined();
    expect(scoreEcho({ critRate: "1e308" }, { weight_critRate: "1e308" }).score).toBeUndefined();
  });
  it("B-A를 계산하되 비교 조건 불일치를 경고하고 입력을 보존한다", () => {
    const a = { name: "A", slot: "3", main: "공격력 30%", role: "딜러", set: "같은 세트", critRate: "8" };
    const b = { ...a, name: "B", critRate: "10", critDamage: "16" };
    const snapshot = JSON.stringify([a, b]);
    expect(compareEchoes(a, b, {})).toMatchObject({ delta: 20, warnings: [] });
    expect(compareEchoes(a, { ...b, slot: "4", main: "치명타", role: "서포터", set: "다른 세트" }, {}).warnings).toHaveLength(4);
    expect(compareEchoes({}, b, {}).warnings.length).toBeGreaterThan(0);
    expect(compareEchoes(a, { ...b, critRate: "invalid" }, {}).delta).toBeUndefined();
    expect(JSON.stringify([a, b])).toBe(snapshot);
  });
  it("현재 0을 유효하게 처리하고 부족분을 0 아래로 내리지 않는다", () => {
    expect(statDeficit({ current: "0", target: "120" })).toMatchObject({ deficit: 120, achieved: false });
    expect(statDeficit({ current: "140", target: "120" })).toMatchObject({ deficit: 0, achieved: true });
    expect(statDeficit({ current: "0", target: "0" })).toMatchObject({ deficit: 0, achieved: true });
    for (const value of ["", " ", "bad", "-1", "Infinity"]) expect(statDeficit({ current: value, target: "20" }).deficit).toBeUndefined();
    expect(statDeficit({ current: "20", target: "" }).deficit).toBeUndefined();
  });
});
