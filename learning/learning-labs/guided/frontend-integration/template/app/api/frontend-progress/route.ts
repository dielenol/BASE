import { revalidatePath } from "next/cache";
import { requireOwner } from "../../../lib/owner";
import { listLessons, submitProgress } from "../../../lib/frontend-store";
function failure(error: unknown) {
  const status =
    error instanceof Error &&
    "status" in error &&
    typeof error.status === "number"
      ? error.status
      : 503;
  return Response.json({ error: "요청을 처리하지 못했습니다." }, { status });
}
export async function GET(request: Request) {
  try {
    const owner = await requireOwner();
    return Response.json({
      lessons: await listLessons(
        owner,
        new URL(request.url).searchParams.get("scenario") ?? undefined,
      ),
    });
  } catch (error) {
    return failure(error);
  }
}
export async function POST(request: Request) {
  try {
    const owner = await requireOwner();
    if (
      request.headers.get("origin") !==
      (process.env.WORKSHOP_ORIGIN ?? "http://127.0.0.1:3217")
    )
      return Response.json({ error: "ORIGIN", writes: 0 }, { status: 403 });
    let raw: unknown;
    try {
      raw = await request.json();
    } catch {
      return Response.json({ error: "JSON", writes: 0 }, { status: 400 });
    }
    const result = await submitProgress(owner, raw);
    if (result.ok) {
      revalidatePath("/dashboard");
      revalidatePath("/learn/[slug]", "page");
    }
    return Response.json(result, { status: result.ok ? 200 : 400 });
  } catch (error) {
    return failure(error);
  }
}
