import { z } from "zod";
import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { createWeeklyFocusTask } from "@/modules/reviews/repository";

export async function POST(request: Request, { params }: { params: Promise<{ reviewId: string }> }) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { reviewId } = await params;
    const input = z.object({ index: z.number().int().min(0).max(2), baseUpdatedAt: z.string().datetime() }).parse(await request.json());
    return Response.json({ review: await createWeeklyFocusTask(user.id, z.string().uuid().parse(reviewId), input.index, input.baseUpdatedAt, user.timeZone) });
  } catch (error) { return jsonError(error); }
}
