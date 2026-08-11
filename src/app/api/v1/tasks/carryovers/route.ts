import { revalidatePath } from "next/cache";

import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { removeTodayRecurringCarryovers } from "@/modules/tasks/recurrence";

export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const result = await removeTodayRecurringCarryovers(
      user.id,
      user.timeZone,
    );
    revalidatePath("/tasks");
    revalidatePath("/today");
    return Response.json(result);
  } catch (error) {
    return jsonError(error);
  }
}
