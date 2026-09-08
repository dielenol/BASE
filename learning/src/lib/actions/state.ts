import { ZodError } from "zod";

import { OwnerAccessError } from "@learning/lib/auth/owner";
import { DatabaseConfigurationError } from "@learning/lib/db/client";
import { UserFacingError } from "@learning/lib/errors/user-facing-error";
import type { ActionState } from "./action-state";

export type { ActionState } from "./action-state";

export function actionSuccess(message: string): ActionState {
  return { status: "success", message };
}

export function actionFailure(error: unknown): ActionState {
  if (error instanceof ZodError) {
    return {
      status: "error",
      message: "입력한 내용을 다시 확인해 주세요.",
      fieldErrors: error.flatten().fieldErrors,
    };
  }

  if (error instanceof OwnerAccessError) {
    return { status: "error", message: "소유자 권한이 필요합니다." };
  }

  if (error instanceof DatabaseConfigurationError) {
    return {
      status: "error",
      message:
        "데이터베이스가 아직 연결되지 않았습니다. 환경 설정을 확인해 주세요.",
    };
  }

  if (error instanceof UserFacingError) {
    return { status: "error", message: error.message };
  }

  const errorId = crypto.randomUUID();
  console.error("server_action_failed", {
    errorId,
    errorName: error instanceof Error ? error.name : "UnknownError",
  });

  return {
    status: "error",
    message: `요청을 처리하지 못했습니다. 다시 시도해 주세요. (오류 ID: ${errorId})`,
  };
}
