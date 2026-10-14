import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { profileSchema } from "@/modules/career/schemas";
import { saveCareerProfile } from "@/modules/career/repository";

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = profileSchema.parse(await request.json());
    return Response.json({ profile: await saveCareerProfile(user.id, input) }, { status: 200 });
  } catch (error) { return jsonError(error); }
}
