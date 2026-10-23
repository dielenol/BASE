import type { LimbusEgo, LimbusEgoStage, LimbusIdentity, LimbusIdentityStage, LimbusSkill } from "./types";

/** Upstream stage rows are shallow overrides; absent skills remain locked. */
export function resolveStageFields<T extends Record<string, unknown>>(definitions: readonly T[], stage: number): T | undefined {
  if (!Number.isInteger(stage) || stage < 1) return undefined;
  const applicable = definitions.filter(part => typeof part.uptie === "number" && part.uptie <= stage).sort((a, b) => Number(a.uptie) - Number(b.uptie));
  return applicable.length ? Object.assign({}, ...applicable) as T : undefined;
}

export function identityStage(entry: LimbusIdentity, stage: number): LimbusIdentityStage | undefined {
  return entry.stages?.find(value => value.stage === stage);
}

export function egoStage(entry: LimbusEgo, stage: number): LimbusEgoStage | undefined {
  return entry.stages?.find(value => value.stage === stage);
}

function skillComparable(skill: LimbusSkill): string {
  // The selected stage and translation provenance do not change gameplay effects.
  const { uptie: _uptie, effectsLocalization: _language, ...effects } = skill;
  void _uptie; void _language;
  return JSON.stringify(effects);
}

export function compareStageSkills(before: readonly LimbusSkill[], after: readonly LimbusSkill[]) {
  return [...new Set([...before.map(skill => skill.id), ...after.map(skill => skill.id)])].map(id => {
    const from = before.find(skill => skill.id === id), to = after.find(skill => skill.id === id);
    const status: "unlocked" | "removed" | "unchanged" | "changed" = !from ? "unlocked" : !to ? "removed" : skillComparable(from) === skillComparable(to) ? "unchanged" : "changed";
    return { id, from, to, status };
  });
}
