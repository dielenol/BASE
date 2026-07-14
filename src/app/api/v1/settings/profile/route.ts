import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { updateUserTimeZone } from "@/modules/settings/repository";
import { timeZoneSchema } from "@/modules/settings/schemas";

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = timeZoneSchema.parse(await request.json());
    return Response.json({ user: await updateUserTimeZone(user.id, input.timeZone) });
  } catch (error) {
    return jsonError(error);
  }
}
