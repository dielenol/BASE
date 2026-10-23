import type { LimbusIdentity } from "./types";

export type TeamConstraint = { keyword: string; min: number };
export type TeamCandidate = { sinnerId: number; identityId: string };
export type TeamSolveResult =
  | { status: "found"; members: TeamCandidate[]; visited: number }
  | { status: "no-solution" | "limit"; visited: number }
  | { status: "invalid"; message: string; visited: 0 };

type TeamSolveInput = { identities: LimbusIdentity[]; constraints: TeamConstraint[]; activeCount: number; ownedIds?: readonly string[]; maxNodes?: number };

/** Finds a feasible keyword composition, without ranking combat strength or meta value. */
export function solveLimbusTeam({ identities, constraints, activeCount, ownedIds, maxNodes = 100_000 }: TeamSolveInput): TeamSolveResult {
  if (!Number.isInteger(activeCount) || activeCount < 1 || activeCount > 12 || constraints.length < 1 || constraints.length > 2 || new Set(constraints.map((constraint) => constraint.keyword)).size !== constraints.length || constraints.some((constraint) => !constraint.keyword.trim() || !Number.isInteger(constraint.min) || constraint.min < 1 || constraint.min > activeCount) || !Number.isInteger(maxNodes) || maxNodes < 1 || maxNodes > 200_000) return { status: "invalid", message: "서로 다른 키워드 1~2개와 출전 인원 이하의 최소 인원을 입력하세요.", visited: 0 };
  const owned = ownedIds ? new Set(ownedIds) : undefined;
  const groups = Array.from({ length: 12 }, (_, index) => {
    // For these constraints, identities with the same keyword mask are equivalent.
    const masks = new Map<number, LimbusIdentity>();
    const choices = identities.filter((identity) => identity.sinnerId === index + 1 && (!owned || owned.has(identity.id))).sort((a, b) => a.id.localeCompare(b.id));
    for (const identity of choices) {
      const mask = constraints.reduce((value, constraint, bit) => value | (identity.keywords.includes(constraint.keyword) ? 1 << bit : 0), 0);
      if (!masks.has(mask)) masks.set(mask, identity);
    }
    return [...masks.entries()].sort(([a], [b]) => b - a).map(([mask, identity]) => ({ mask, sinnerId: index + 1, identityId: identity.id }));
  });
  const remaining = Array.from({ length: 13 }, () => constraints.map(() => 0));
  const available = Array<number>(13).fill(0);
  for (let index = 11; index >= 0; index--) {
    available[index] = available[index + 1] + (groups[index].length ? 1 : 0);
    for (let bit = 0; bit < constraints.length; bit++) remaining[index][bit] = remaining[index + 1][bit] + (groups[index].some((choice) => choice.mask & (1 << bit)) ? 1 : 0);
  }
  let visited = 0;
  let limited = false;
  const dead = new Set<string>();
  function search(index: number, members: TeamCandidate[], counts: number[]): TeamCandidate[] | null {
    if (visited >= maxNodes) { limited = true; return null; }
    visited++;
    const slots = activeCount - members.length;
    if (slots < 0 || available[index] < slots || constraints.some((constraint, bit) => counts[bit] + Math.min(remaining[index][bit], slots) < constraint.min)) return null;
    if (slots === 0) return constraints.every((constraint, bit) => counts[bit] >= constraint.min) ? members : null;
    if (index === 12) return null;
    const key = `${index}:${slots}:${counts.join(",")}`;
    if (dead.has(key)) return null;
    for (const choice of groups[index]) {
      const nextCounts = counts.map((count, bit) => Math.min(constraints[bit].min, count + (choice.mask & (1 << bit) ? 1 : 0)));
      const found = search(index + 1, [...members, { sinnerId: choice.sinnerId, identityId: choice.identityId }], nextCounts);
      if (found) return found;
      if (limited) return null;
    }
    const skipped = search(index + 1, members, counts);
    if (!skipped && !limited) dead.add(key);
    return skipped;
  }
  const members = search(0, [], constraints.map(() => 0));
  return members ? { status: "found", members, visited } : { status: limited ? "limit" : "no-solution", visited };
}
