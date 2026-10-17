import type { PlanningApplication, PlanningPreview, PlanningProposal } from "@/modules/planning/types";
import type { AgentProposalStatus } from "@/db/schema";
export type AgentPlanPreview = Pick<PlanningPreview, "period" | "timeZone" | "skipped"> & { proposals: Array<PlanningProposal & { beforePlannedOn: string | null }> };
export type AgentPlanDto = {
  id: string;
  runId: string | null;
  status: AgentProposalStatus;
  payloadHash: string;
  expiresAt: string;
  preview: AgentPlanPreview;
  selectedTaskIds: string[] | null;
  applicationResult: PlanningApplication | null;
  syncStatus: "pending" | "synced" | "failed" | "unknown" | null;
};
