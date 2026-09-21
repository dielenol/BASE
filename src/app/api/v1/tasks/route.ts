import { jsonError, assertSameOrigin } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { getDateKey } from "@/modules/tasks/domain";
import { createTask, listTaskPage } from "@/modules/tasks/repository";
import { createTaskSchema, taskListQuerySchema } from "@/modules/tasks/schemas";

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    const url = new URL(request.url);
    const input = taskListQuerySchema.parse(Object.fromEntries(url.searchParams));
    return Response.json(await listTaskPage(user.id, { ...input, pageSize: input.limit }));
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = createTaskSchema.parse(await request.json());
    return Response.json({
      task: await createTask(user.id, input, {
        minimumDate: getDateKey(new Date(), user.timeZone),
      }),
    }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
