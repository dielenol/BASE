import { z } from "zod";
import { accessErrorResponse, requireOwner } from "../../../lib/owner";
import { getProgress } from "../../../lib/store";
const inputSchema = z.object({ lessonId: z.literal("http") });
export async function POST(request: Request) {
  try {
    const userId = await requireOwner();
    const parsed = inputSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success)
      return Response.json(
        { error: "lessonId는 http여야 합니다." },
        { status: 400 },
      );
    const status = await getProgress(userId, parsed.data.lessonId);
    // This real HTTP boundary is where Week 13 adds a model call.
    return Response.json({
      status,
      hint: "Network에서 요청 URL과 응답 상태 코드를 먼저 비교하세요.",
      source: "교재 고정 힌트",
    });
  } catch (error) {
    return accessErrorResponse(error);
  }
}
