import { revalidatePath } from "next/cache";

import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { createRecurringSeries } from "@/modules/tasks/recurrence";
import { taskSeriesSchema } from "@/modules/tasks/schemas";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = taskSeriesSchema.parse(await request.json());
    const result = await createRecurringSeries(user.id, input, user.timeZone);
    revalidatePath("/tasks");
    revalidatePath("/today");
    return Response.json(result, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
