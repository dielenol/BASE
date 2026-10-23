import { z } from "zod";

import { ARKNIGHTS_CATALOG } from "./catalog";
import type { ArknightsCatalog, ArknightsOperator } from "./catalog-types";
import { progressProblems } from "./planning";
import { arknightsAccountWriteStateSchema } from "./schemas";
import type { ArknightsAccountState, OperatorProgress } from "./state";

/** Validate against the current KR snapshot only at save time; never erase unknown saved data. */
export function validateArknightsAccountState(state: ArknightsAccountState, catalog: ArknightsCatalog = ARKNIGHTS_CATALOG): ArknightsAccountState {
  const parsed = arknightsAccountWriteStateSchema.parse(state);
  const operators = new Map(catalog.operators.map((operator) => [operator.id, operator]));
  const itemIds = new Set(catalog.items.map((item) => item.id));
  const issues: z.ZodIssue[] = [];
  function problem(path: (string | number)[], message: string) {
    issues.push({ code: "custom", path, message });
  }
  function progress(operator: ArknightsOperator, value: OperatorProgress, path: (string | number)[]) {
    for (const message of progressProblems(operator, value)) problem(path, message);
    // Zero ranks still refer to a real skill/module; they cannot smuggle stale or unrelated IDs.
    const skillIds = new Set(operator.skills.map((skill) => skill.id));
    const moduleIds = new Set(operator.modules.map((module) => module.id));
    for (const id of Object.keys(value.masteries)) {
      if (!skillIds.has(id)) problem([...path, "masteries", id], "해당 오퍼레이터의 스킬을 선택하세요.");
    }
    for (const id of Object.keys(value.modules)) {
      if (!moduleIds.has(id)) problem([...path, "modules", id], "해당 오퍼레이터의 모듈을 선택하세요.");
    }
    if (value.skillLevel < 1) problem([...path, "skillLevel"], "스킬 레벨은 1 이상이어야 합니다.");
    if (value.potential < 1 || value.potential > 6) problem([...path, "potential"], "잠재능력은 1부터 6까지 입력하세요.");
  }
  for (const [id, value] of Object.entries(parsed.roster)) {
    const operator = operators.get(id);
    if (!operator) problem(["roster", id], "현재 데이터에 없는 오퍼레이터입니다.");
    else progress(operator, value, ["roster", id]);
  }
  for (const id of Object.keys(parsed.inventory)) {
    if (!itemIds.has(id)) problem(["inventory", id], "현재 데이터에 없는 재료입니다.");
  }
  parsed.goals.forEach((goal, index) => {
    const operator = operators.get(goal.operatorId);
    if (!operator) problem(["goals", index, "operatorId"], "현재 데이터에 없는 오퍼레이터입니다.");
    else progress(operator, goal.target, ["goals", index, "target"]);
  });
  parsed.plans.forEach((plan, index) => {
    if (plan.operatorId !== undefined && !operators.has(plan.operatorId)) {
      problem(["plans", index, "operatorId"], "현재 데이터에 없는 오퍼레이터입니다.");
    }
  });
  if (issues.length) throw new z.ZodError(issues);
  return parsed;
}
