import { describe, expect, it } from "vitest";

import { calculateFgoNpLedger, evaluateFgoConditions } from "@/modules/game-hub/utilities/fate-grand-order";

const actor = { actor: "아츠 딜러", startNp: "50", npCap: "300" };
const action = { actor: "아츠 딜러", turn: "1", wave: "1", chargeBefore: "50", useNp: "사용", requiredNp: "100", refundAfter: "50", gainAfter: "0" };
const condition = { name: "서포트", type: "서포트", required: "스킬 10", actual: "스킬 10", status: "충족" };

describe("FGO per-actor sequential NP ledger", () => {
  it("carries refunds across three turns and includes starting CE and append NP once", () => {
    const result = calculateFgoNpLedger([actor], [action, { ...action, turn: "2", wave: "2" }, { ...action, turn: "3", wave: "3" }], [condition]);
    expect(result.actions.map((row) => [row.start, row.before, row.end])).toEqual([[50, 100, 50], [50, 100, 50], [50, 100, 50]]);
    expect(result.threeTurnReady).toBe(true);
  });
  it("consumes all held gauge rather than subtracting just 100 NP", () => {
    const result = calculateFgoNpLedger([{ ...actor, startNp: "180" }], [{ ...action, chargeBefore: "20", refundAfter: "30" }], [condition]);
    expect(result.actions[0]).toMatchObject({ before: 200, consumed: 200, end: 30 });
  });
  it("clamps initial, charged, and refunded gauge to the actor cap, exposing overflow", () => {
    const result = calculateFgoNpLedger([{ ...actor, startNp: "150", npCap: "100" }], [{ ...action, chargeBefore: "70", refundAfter: "130" }], [condition]);
    expect(result.actors[0]).toMatchObject({ gauge: 100, startOverflow: 50 });
    expect(result.actions[0]).toMatchObject({ before: 100, end: 100, overflow: 100 });
  });
  it("does not execute or refund insufficient NP and carries the retained gauge", () => {
    const result = calculateFgoNpLedger([{ ...actor, startNp: "20" }], [{ ...action, chargeBefore: "30", refundAfter: "200" }, { ...action, turn: "2", chargeBefore: "50", refundAfter: "10" }], [condition]);
    expect(result.actions[0]).toMatchObject({ before: 50, deficit: 50, consumed: 0, refund: 0, end: 50, success: false });
    expect(result.actions[1]).toMatchObject({ start: 50, before: 100, end: 10, success: true });
    expect(result.ready).toBe(false);
  });
  it("keeps each servant's NP separate and permits charge-only actions", () => {
    const result = calculateFgoNpLedger([actor, { actor: "서포트", startNp: "0", npCap: "100" }], [
      { ...action, actor: "서포트", useNp: "미사용", chargeBefore: "30", gainAfter: "20", refundAfter: "0" }, action,
      { ...action, actor: "서포트", turn: "2", chargeBefore: "50", refundAfter: "0" },
    ], [condition]);
    expect(result.actions.map((row) => row.end)).toEqual([50, 50, 0]);
    expect(result.actions[1].start).toBe(50);
    expect(result.actions[2].start).toBe(50);
    expect(result.ready).toBe(true);
  });
  it("uses an explicit higher required gauge and defaults blank required NP to 100", () => {
    expect(calculateFgoNpLedger([actor], [{ ...action, requiredNp: "200" }], [condition]).actions[0].deficit).toBe(100);
    expect(calculateFgoNpLedger([actor], [{ ...action, requiredNp: "" }], [condition]).actions[0].success).toBe(true);
  });
  it("supports decimal values without accumulating display floating point noise", () => {
    const result = calculateFgoNpLedger([{ ...actor, startNp: "99.7" }], [{ ...action, chargeBefore: "0.3", refundAfter: "33.3" }], [condition]);
    expect(result.actions[0]).toMatchObject({ before: 100, end: 33.3, deficit: 0 });
  });
  it("does not round a slightly insufficient gauge up into a successful NP", () => {
    const result = calculateFgoNpLedger([{ ...actor, startNp: "99.9999996" }], [{ ...action, chargeBefore: "0", refundAfter: "100" }], [condition]);
    expect(result.actions[0].success).toBe(false);
    expect(result.actions[0].deficit).toBeGreaterThan(0);
    expect(result.actions[0].refund).toBe(0);
  });
  it("does not assume missing or invalid values are zero and poisons later gauge certainty", () => {
    for (const value of ["", "-1", "NaN", "Infinity"]) {
      const result = calculateFgoNpLedger([actor], [{ ...action, chargeBefore: value }, { ...action, turn: "2" }], [condition]);
      expect(result.actions[0].success).toBe(false);
      expect(result.actions[0].end).toBeUndefined();
      expect(result.actions[1].before).toBeUndefined();
      expect(result.ready).toBe(false);
    }
    expect(calculateFgoNpLedger([{ ...actor, startNp: "" }], [action], [condition]).ready).toBe(false);
    expect(calculateFgoNpLedger([{ ...actor, npCap: "400" }], [action], [condition]).ready).toBe(false);
  });
  it("rejects normalized duplicate actors, unknown actors, and missing action selectors", () => {
    expect(calculateFgoNpLedger([actor, { ...actor, actor: " 아츠 딜러 " }], [action], [condition]).ready).toBe(false);
    expect(calculateFgoNpLedger([actor], [{ ...action, actor: "다른 딜러" }], [condition]).ready).toBe(false);
    for (const key of ["turn", "wave", "useNp", "refundAfter"]) expect(calculateFgoNpLedger([actor], [{ ...action, [key]: "" }], [condition]).ready).toBe(false);
  });
  it("rejects chronology regressions and refund misuse", () => {
    expect(calculateFgoNpLedger([actor], [{ ...action, turn: "2", wave: "2" }, action], [condition]).actions[1].errors).toContain("행 순서에서 턴이 역행합니다.");
    expect(calculateFgoNpLedger([actor], [{ ...action, useNp: "미사용" }], [condition]).actions[0].success).toBe(false);
    expect(calculateFgoNpLedger([actor], [{ ...action, gainAfter: "20" }], [condition]).actions[0].success).toBe(false);
  });
  it("never reports ready for missing, unchecked, unmet, or incomplete conditions", () => {
    for (const conditions of [[], [{ ...condition, status: "미확인" }], [{ ...condition, status: "미충족" }], [{ ...condition, actual: "" }], [{ ...condition, required: "" }]]) expect(calculateFgoNpLedger([actor], [action], conditions).ready).toBe(false);
    expect(evaluateFgoConditions([condition])[0].complete).toBe(true);
    expect(calculateFgoNpLedger([], [], [condition]).ready).toBe(false);
    expect(calculateFgoNpLedger([actor], [action], [condition]).threeTurnReady).toBe(false);
    expect(calculateFgoNpLedger([actor], [action, { ...action, turn: "2" }, { ...action, turn: "3" }, { ...action, turn: "4" }], [condition]).threeTurnReady).toBe(false);
  });
});
