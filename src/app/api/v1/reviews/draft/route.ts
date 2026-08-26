import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { saveWeeklyReviewDraft } from "@/modules/reviews/repository";
import { saveWeeklyReviewDraftSchema } from "@/modules/reviews/schemas";

export async function PUT(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = saveWeeklyReviewDraftSchema.parse(await request.json());
    return Response.json({
      review: await saveWeeklyReviewDraft(user.id, user.timeZone, input),
    });
  } catch (error) {
    return jsonError(error);
  }
}
