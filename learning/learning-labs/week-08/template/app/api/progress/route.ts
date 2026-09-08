import { accessErrorResponse, requireOwner } from "../../../lib/owner";
import { getProgress } from "../../../lib/store";
export async function GET() {
  try {
    const userId = await requireOwner();
    return Response.json({
      lessonId: "http",
      status: await getProgress(userId, "http"),
    });
  } catch (error) {
    return accessErrorResponse(error);
  }
}
