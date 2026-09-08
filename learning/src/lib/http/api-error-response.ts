import { z } from "zod";

import { DatabaseConfigurationError } from "@learning/lib/db/client";
import { UserFacingError } from "@learning/lib/errors/user-facing-error";

export function apiErrorResponse(error: unknown, fallbackMessage: string) {
  if (error instanceof z.ZodError || error instanceof SyntaxError) {
    return Response.json(
      { error: "요청 형식이 올바르지 않습니다." },
      { status: 400 },
    );
  }
  if (error instanceof UserFacingError) {
    return Response.json({ error: error.message }, { status: 400 });
  }
  if (error instanceof DatabaseConfigurationError) {
    return Response.json(
      { error: "데이터베이스 연결을 확인해 주세요." },
      { status: 503 },
    );
  }

  const errorId = crypto.randomUUID();
  console.error("api_request_failed", {
    errorId,
    errorName: error instanceof Error ? error.name : "UnknownError",
  });
  return Response.json(
    { error: `${fallbackMessage} (오류 ID: ${errorId})` },
    { status: 500 },
  );
}
