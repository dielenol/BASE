import { describe, expect, it } from "vitest";

import { solveLimbusTeam } from "./team-solver";
import type { LimbusIdentity } from "./types";

function identity(sinnerId: number, suffix: number, keywords: string[]): LimbusIdentity {
  return { id: `1${String(sinnerId).padStart(2, "0")}${String(suffix).padStart(2, "0")}`, sinnerId, name: "인격", nameEn: "Identity", localization: "ko", image: "/identity.webp", rarity: 3, season: "0", keywords, skills: [], passive: "", supportPassive: "" };
}
const identities = [identity(1, 1, ["Burn"]), identity(1, 2, ["Bleed"]), identity(2, 1, ["Burn", "Bleed"]), identity(3, 1, ["Bleed"]), identity(4, 1, [])];

describe("constraint-based Limbus team helper", () => {
  it("finds a deterministic feasible team with unique sinners", () => {
    const input = { identities, activeCount: 3, constraints: [{ keyword: "Burn", min: 2 }, { keyword: "Bleed", min: 2 }] };
    const result = solveLimbusTeam(input);
    expect(result.status).toBe("found");
    if (result.status !== "found") throw new Error("expected solution");
    expect(new Set(result.members.map((member) => member.sinnerId)).size).toBe(3);
    expect(result.members.map((member) => member.identityId)).toEqual(["10101", "10201", "10301"]);
    expect(solveLimbusTeam(input)).toEqual(result);
  });

  it("does not satisfy two constraints with different identities of the same sinner", () => {
    expect(solveLimbusTeam({ identities: identities.slice(0, 2), activeCount: 1, constraints: [{ keyword: "Burn", min: 1 }, { keyword: "Bleed", min: 1 }] }).status).toBe("no-solution");
  });

  it("respects owned-only eligibility and counts active slots exactly", () => {
    const ownedIds = ["10201", "10401"];
    const result = solveLimbusTeam({ identities, ownedIds, activeCount: 2, constraints: [{ keyword: "Burn", min: 1 }] });
    expect(result.status).toBe("found");
    if (result.status !== "found") throw new Error("expected solution");
    expect(result.members).toHaveLength(2);
    expect(result.members.every((member) => ownedIds.includes(member.identityId))).toBe(true);
    expect(solveLimbusTeam({ identities, ownedIds: [], activeCount: 2, constraints: [{ keyword: "Burn", min: 1 }] }).status).toBe("no-solution");
  });

  it("distinguishes a proven no-solution from the bounded search limit", () => {
    expect(solveLimbusTeam({ identities, activeCount: 3, constraints: [{ keyword: "Burn", min: 3 }] }).status).toBe("no-solution");
    expect(solveLimbusTeam({ identities, activeCount: 3, constraints: [{ keyword: "Burn", min: 2 }], maxNodes: 1 }).status).toBe("limit");
  });

  it("rejects invalid or duplicate constraints", () => {
    expect(solveLimbusTeam({ identities, activeCount: 1, constraints: [{ keyword: "Burn", min: 2 }] }).status).toBe("invalid");
    expect(solveLimbusTeam({ identities, activeCount: 2, constraints: [{ keyword: "Burn", min: 1 }, { keyword: "Burn", min: 1 }] }).status).toBe("invalid");
    expect(solveLimbusTeam({ identities, activeCount: 0, constraints: [] }).status).toBe("invalid");
  });
});
