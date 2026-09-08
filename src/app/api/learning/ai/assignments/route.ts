import { assertSameOrigin, jsonError } from "@/lib/http";
import { POST as handlePost } from "@learning/app/api/ai/assignments/route";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    return await handlePost(request);
  } catch (error) {
    return jsonError(error);
  }
}
