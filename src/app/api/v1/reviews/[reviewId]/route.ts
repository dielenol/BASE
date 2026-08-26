import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import {
  deleteWeeklyReviewDraft,
  updateCompletedWeeklyReview,
} from "@/modules/reviews/repository";
import {
  deleteWeeklyReviewDraftSchema,
  updateCompletedWeeklyReviewSchema,
} from "@/modules/reviews/schemas";

export async function PATCH(
  request: Request,
  context: RouteContext<"/api/v1/reviews/[reviewId]">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { reviewId } = await context.params;
    const input = updateCompletedWeeklyReviewSchema.parse(await request.json());
    return Response.json({
      review: await updateCompletedWeeklyReview(user.id, reviewId, input),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(
  request: Request,
  context: RouteContext<"/api/v1/reviews/[reviewId]">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { reviewId } = await context.params;
    const input = deleteWeeklyReviewDraftSchema.parse(await request.json());
    return Response.json({
      review: await deleteWeeklyReviewDraft(user.id, reviewId, input),
    });
  } catch (error) {
    return jsonError(error);
  }
}
