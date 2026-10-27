import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";

import { getDb } from "@/db/client";
import { ledgerScenarioWorkspaces } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import { dateKeySchema } from "@/lib/validation";
import { normalizeAvailableItems } from "@/modules/ledger/cashflow";
import { readAvailableItems, readLedgerState } from "@/modules/ledger/repository";
import { createScenarioBaseline, serializeScenarioBaseline } from "@/modules/ledger/scenarios";
import { scenarioSaveSchema, validateScenarioOverrides, type ScenarioSaveInput } from "@/modules/ledger/scenario-schemas";
import type { ExpenseScenario, ScenarioBaseline, ScenarioPageData, ScenarioWorkspace } from "@/modules/ledger/scenario-types";

type WorkspaceRow = typeof ledgerScenarioWorkspaces.$inferSelect;

function toWorkspace(row: WorkspaceRow): ScenarioWorkspace {
  return {
    baseline: row.baseline as ScenarioBaseline,
    scenarios: row.scenarios as ExpenseScenario[],
    revision: row.revision,
    revisionToken: row.revisionToken,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function revisionConflict() {
  return new PublicHttpError(409, "SCENARIO_REVISION_CONFLICT", "다른 화면에서 비교가 변경되었습니다. 새로 불러온 뒤 다시 저장해주세요.");
}

function baselineToken(baseline: ScenarioBaseline) {
  return createHash("sha256").update(serializeScenarioBaseline(baseline)).digest("hex");
}

async function captureBaseline(userId: string, today: string): Promise<ScenarioBaseline> {
  dateKeySchema.parse(today);
  return getDb().transaction(async (tx) => {
    const state = await readLedgerState(userId, { includeClassificationSuggestions: false }, tx, true);
    const items = normalizeAvailableItems(await readAvailableItems(userId, tx), today);
    return createScenarioBaseline(state, items, today);
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

export async function readScenarioPageData(userId: string, today: string): Promise<ScenarioPageData> {
  const [rows, currentBaseline] = await Promise.all([
    getDb().select().from(ledgerScenarioWorkspaces).where(eq(ledgerScenarioWorkspaces.userId, userId)),
    captureBaseline(userId, today),
  ]);
  return { workspace: rows[0] ? toWorkspace(rows[0]) : null, currentBaseline, currentBaselineToken: baselineToken(currentBaseline) };
}

export async function saveScenarioWorkspace(userId: string, input: ScenarioSaveInput, today: string) {
  const parsed = scenarioSaveSchema.parse(input);
  const db = getDb();
  const [existing] = await db.select().from(ledgerScenarioWorkspaces).where(eq(ledgerScenarioWorkspaces.userId, userId));
  if ((existing?.revision ?? null) !== parsed.expectedRevision || (existing?.revisionToken ?? null) !== parsed.expectedRevisionToken) throw revisionConflict();
  const currentBaseline = await captureBaseline(userId, today);
  const currentBaselineToken = baselineToken(currentBaseline);
  if (!existing && !parsed.refreshBaseline && parsed.expectedBaselineToken !== currentBaselineToken) {
    throw new PublicHttpError(409, "SCENARIO_BASELINE_CHANGED", "화면을 연 뒤 원장이나 비교 기간이 바뀌었습니다. ‘최신 원장 갱신’으로 기준선을 확인한 뒤 저장해주세요.");
  }
  const baseline = !existing || parsed.refreshBaseline ? currentBaseline : existing.baseline as ScenarioBaseline;
  const scenarios = parsed.refreshBaseline ? parsed.scenarios.map((scenario) => ({
    ...scenario,
    overrides: scenario.overrides.map((override) => ({ ...override, effectiveDate: override.effectiveDate < baseline.startDate ? baseline.startDate : override.effectiveDate })),
  })) : parsed.scenarios;
  try {
    validateScenarioOverrides(baseline, scenarios);
  } catch (error) {
    if (parsed.refreshBaseline && error instanceof PublicHttpError) {
      throw new PublicHttpError(409, "SCENARIO_BASELINE_CONFLICT", "최신 기준선에서 사용할 수 없는 고정비 변경이 있습니다. 해당 변경을 제거한 뒤 기준선을 갱신해주세요.", error.details);
    }
    throw error;
  }
  const values = { baseline, scenarios, revisionToken: randomUUID(), updatedAt: new Date() };
  const [saved] = existing
    ? await db.update(ledgerScenarioWorkspaces).set({ ...values, revision: sql`${ledgerScenarioWorkspaces.revision} + 1` })
      .where(and(eq(ledgerScenarioWorkspaces.userId, userId), eq(ledgerScenarioWorkspaces.revision, parsed.expectedRevision!), eq(ledgerScenarioWorkspaces.revisionToken, parsed.expectedRevisionToken!))).returning()
    : await db.insert(ledgerScenarioWorkspaces).values({ userId, ...values }).onConflictDoNothing({ target: ledgerScenarioWorkspaces.userId }).returning();
  if (!saved) throw revisionConflict();
  return { workspace: toWorkspace(saved), currentBaseline, currentBaselineToken };
}
