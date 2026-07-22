"use server";

import { revalidatePath } from "next/cache";

export async function createTaskSeriesAction(input: unknown) {
  const [authModule, recurrenceModule, schemaModule] = await Promise.all([
    import("@/modules/auth/session"),
    import("@/modules/tasks/recurrence"),
    import("@/modules/tasks/schemas"),
  ]);
  const { requireUser } = authModule;
  const { createRecurringSeries } = recurrenceModule;
  const { taskSeriesSchema } = schemaModule;
  const user = await requireUser();
  const parsed = taskSeriesSchema.parse(input);
  await createRecurringSeries(user.id, parsed, user.timeZone);
  revalidateTaskViews();
}

export async function updateTaskSeriesAction(seriesId: string, input: unknown) {
  const [authModule, recurrenceModule, schemaModule] = await Promise.all([
    import("@/modules/auth/session"),
    import("@/modules/tasks/recurrence"),
    import("@/modules/tasks/schemas"),
  ]);
  const { requireUser } = authModule;
  const { updateRecurringSeries } = recurrenceModule;
  const { updateTaskSeriesSchema } = schemaModule;
  const user = await requireUser();
  const parsed = updateTaskSeriesSchema.parse(input);
  await updateRecurringSeries(user.id, seriesId, parsed);
  revalidateTaskViews();
}

function revalidateTaskViews() {
  revalidatePath("/tasks");
  revalidatePath("/today");
}
