import { z } from "zod";

import { PublicHttpError } from "@/lib/errors";
import { scenarioBaselineSchema, scenarioListSchema, validateScenarioOverrides } from "@/modules/ledger/scenario-schemas";
import type { ScenarioBaseline } from "@/modules/ledger/scenario-types";

const workspaceBackupSchema = z.object({
  userId: z.uuid(),
  version: z.literal(1),
  baseline: scenarioBaselineSchema,
  scenarios: scenarioListSchema,
  revision: z.number().int().positive().max(2_147_483_647),
  revisionToken: z.uuid().optional(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
}).strict();

/** Frozen IDs refer to the captured inputs, independently of the live ledger. */
export function validateScenarioBackup(data: Record<string, unknown[]>) {
  if (!Object.hasOwn(data, "ledgerScenarioWorkspaces")) return;
  const result = z.array(workspaceBackupSchema).max(1).safeParse(data.ledgerScenarioWorkspaces);
  if (!result.success) {
    throw new PublicHttpError(400, "INVALID_SCENARIO_BACKUP", "시나리오 백업 형식이 유효하지 않습니다.");
  }
  for (const row of result.data) {
    // The snapshot schema validates the financial fields; ancillary JSON metadata
    // is never read by the projection or used to fetch operational records.
    validateScenarioOverrides(row.baseline as unknown as ScenarioBaseline, row.scenarios);
  }
  // Keep only parsed fields so unrecognized snapshot fields are not restored.
  data.ledgerScenarioWorkspaces = result.data;
}
