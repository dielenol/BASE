import { z } from "zod";
import { dateKeySchema } from "@/lib/validation";

const limit = z.number().int().min(1).max(50).default(20);
const statuses = z.enum(["inbox", "active", "waiting", "someday", "done", "canceled", "skipped"]);
export const getTodayContextSchema = z.object({}).strict();
export const listAgentTasksSchema = z.object({
  from: dateKeySchema.optional(),
  to: dateKeySchema.optional(),
  status: statuses.optional(),
  limit,
  offset: z.number().int().min(0).max(1000).default(0),
}).strict().refine(({ from, to }) => {
  if (Boolean(from) !== Boolean(to)) return false;
  if (!from || !to) return true;
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
  return days >= 0 && days <= 30;
}, "기간은 시작·종료일을 함께 지정하고 최대 31일로 제한합니다.");
export const listAgentGoalsSchema = z.object({
  status: z.enum(["active", "completed", "archived"]).optional(),
  limit,
  offset: z.number().int().min(0).max(1000).default(0),
}).strict();
export const agentSearchDomains = ["tasks", "goals", "projects", "knowledge", "career", "calendar", "ledger", "habits", "collections"] as const;
export const searchAgentWorkspaceSchema = z.object({
  query: z.string().trim().min(1).max(100),
  domains: z.array(z.enum(agentSearchDomains)).min(1).max(9).default(["tasks", "goals"]),
  limit: z.number().int().min(1).max(30).default(12),
}).strict();
export const proposeAgentPlanSchema = z.object({
  recommendations: z.array(z.object({ taskId: z.uuid(), reason: z.string().trim().min(1).max(500) }).strict())
    .max(3).refine((items) => new Set(items.map(({ taskId }) => taskId)).size === items.length),
}).strict();
export const readAgentSourceSchema = z.object({ sourceId: z.string().min(1).max(220) }).strict();
export const proposeAgentActionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("knowledge_create"), title: z.string().trim().min(1).max(200), contentMarkdown: z.string().min(1).max(20_000) }).strict(),
  z.object({ kind: z.literal("knowledge_update"), sourceId: z.string().min(1).max(220), title: z.string().trim().min(1).max(200).optional(), contentMarkdown: z.string().min(1).max(20_000) }).strict(),
  z.object({ kind: z.literal("task_create"), title: z.string().trim().min(1).max(240), notes: z.string().trim().max(20_000).optional(), status: z.enum(["inbox", "active"]).default("inbox") }).strict(),
  z.object({ kind: z.literal("task_move"), sourceId: z.string().min(1).max(220), plannedOn: dateKeySchema.nullable(), status: z.enum(["inbox", "active", "waiting", "someday"]).optional() }).strict(),
]);
export type AgentActionInput = z.infer<typeof proposeAgentActionSchema>;
export const agentToolSchemas = {
  get_today_context: getTodayContextSchema,
  list_tasks: listAgentTasksSchema,
  list_goals: listAgentGoalsSchema,
  search_workspace: searchAgentWorkspaceSchema,
  propose_plan: proposeAgentPlanSchema,
  read_source: readAgentSourceSchema,
  propose_action: proposeAgentActionSchema,
} as const;
export type AgentToolName = keyof typeof agentToolSchemas;
