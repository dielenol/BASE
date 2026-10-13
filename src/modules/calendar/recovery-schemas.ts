import { z } from "zod";
import { intentPayloadSchema } from "@/modules/calendar/intent-schema";
const revision = { expectedUpdatedAt: z.iso.datetime(), remoteEtag: z.string().max(4096).nullable() };
export const resolveCalendarIntentSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("cancel"), ...revision }).strict(),
  z.object({ action: z.literal("reapply"), ...revision }).strict(),
  z.object({ action: z.literal("edit"), ...revision, payload: intentPayloadSchema }).strict(),
]);
export const resolveCalendarOrphanSchema = z.object({ action: z.enum(["remote", "recreate", "delete"]), ...revision }).strict();
