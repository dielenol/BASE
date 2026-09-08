"use server";
import { revalidatePath } from "next/cache";
import { requireOwner } from "../../../lib/owner";
import { submitProgress } from "../../../lib/frontend-store";
import type { SaveState } from "../../../lib/frontend-contract";
export async function updateProgress(
  _previous: SaveState,
  formData: FormData,
): Promise<SaveState> {
  const userId = await requireOwner();
  const raw = {
    lessonId: formData.get("lessonId"),
    minutes: formData.get("minutes"),
  };
  const values = {
    minutes: typeof raw.minutes === "string" ? raw.minutes : "",
  };
  try {
    const result = await submitProgress(userId, raw);
    if (!result.ok)
      return {
        ok: false,
        message: "입력을 확인하세요. 저장하지 않았습니다.",
        fieldErrors: result.fieldErrors,
        values,
      };
    revalidatePath("/dashboard");
    revalidatePath(`/learn/${raw.lessonId}`);
    return {
      ok: true,
      message: "저장했습니다. 목록과 상세가 같은 DB 값을 읽습니다.",
      fieldErrors: {},
      values,
    };
  } catch {
    return {
      ok: false,
      message:
        "저장에 실패했습니다. 입력을 보존했습니다. 연결을 복구하고 다시 시도하세요.",
      fieldErrors: {},
      values,
    };
  }
}
