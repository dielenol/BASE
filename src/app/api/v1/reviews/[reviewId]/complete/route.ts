import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { completeWeeklyReview } from "@/modules/reviews/repository";
import { completeWeeklyReviewSchema } from "@/modules/reviews/schemas";

export async function POST(
  request: Request,
  context: RouteContext<"/api/v1/reviews/[reviewId]/complete">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { reviewId } = await context.params;
    const input = completeWeeklyReviewSchema.parse(await request.json());
    return Response.json({
      review: await completeWeeklyReview(user.id, user.timeZone, reviewId, input),
    });
  } catch (error) {
    return jsonError(error);
  }
}
