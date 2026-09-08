import { z } from "zod";

export const workshopMetaSchema = z
  .object({
    id: z
      .string()
      .regex(/^(week-\d{2}|coding-practice|guided-activity-[a-z0-9-]+)$/),
    title: z.string().min(1),
    summary: z.string().min(1),
  })
  .strict();

export function validateWorkshops(
  entries: readonly unknown[],
  requiredIds: readonly string[],
) {
  const metadata = entries.map((entry) => workshopMetaSchema.parse(entry));
  const ids = new Set<string>();
  for (const entry of metadata) {
    if (ids.has(entry.id)) throw new Error(`실습 가이드 ID 중복: ${entry.id}`);
    ids.add(entry.id);
  }
  for (const id of requiredIds) {
    if (!ids.has(id)) throw new Error(`실습 가이드 누락: ${id}`);
  }
  return metadata;
}
