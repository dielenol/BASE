import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { generateRecurringTasks } from "@/modules/tasks/recurrence";
import { createSeries } from "@/modules/tasks/repository";
import { taskSeriesSchema } from "@/modules/tasks/schemas";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = taskSeriesSchema.parse(await request.json());
    const series = await createSeries(user.id, input);
    const generation = await generateRecurringTasks(user.id);
    return Response.json({ series, generation }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
