import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { generateRecurringTasks } from "@/modules/tasks/recurrence";
import {
  deactivateTaskSeries,
  getTaskSeries,
  updateTaskSeries,
} from "@/modules/tasks/repository";
import { updateTaskSeriesSchema } from "@/modules/tasks/schemas";

export async function GET(
  _request: Request,
  context: RouteContext<"/api/v1/task-series/[seriesId]">,
) {
  try {
    const user = await requireUser();
    const { seriesId } = await context.params;
    return Response.json({ series: await getTaskSeries(user.id, seriesId) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(
  request: Request,
  context: RouteContext<"/api/v1/task-series/[seriesId]">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { seriesId } = await context.params;
    const input = updateTaskSeriesSchema.parse(await request.json());
    const series = await updateTaskSeries(user.id, seriesId, input);
    const generation = series.isActive ? await generateRecurringTasks(user.id) : null;
    return Response.json({ series, generation });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(
  request: Request,
  context: RouteContext<"/api/v1/task-series/[seriesId]">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { seriesId } = await context.params;
    return Response.json({ series: await deactivateTaskSeries(user.id, seriesId) });
  } catch (error) {
    return jsonError(error);
  }
}
