import { jsonError, assertSameOrigin, PublicHttpError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { getDateKey } from "@/modules/tasks/domain";
import { createTaskIdempotently, listTaskPage } from "@/modules/tasks/repository";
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
    const expectedUserId = request.headers.get("x-life-os-user-id");
    if (expectedUserId && expectedUserId !== user.id) {
      throw new PublicHttpError(401, "ACCOUNT_CHANGED", "원래 계정으로 로그인한 뒤 다시 시도하세요.");
    }
    const input = createTaskSchema.parse(await request.json());
    return Response.json({
      task: await createTaskIdempotently(user.id, input, {
        minimumDate: getDateKey(new Date(), user.timeZone),
      }),
    }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
