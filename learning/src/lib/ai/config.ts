export const AI_PROMPT_VERSIONS = {
  assignment: "assignment-v2-json-boundary",
  hint: "hint-v2-json-boundary",
  feedback: "feedback-v2-criteria-coverage",
} as const;

export function getAiModel() {
  const model = process.env.AI_MODEL;
  if (!model) throw new Error("AI_MODEL이 설정되지 않았습니다.");
  if (!process.env.AI_GATEWAY_API_KEY) {
    throw new Error("AI_GATEWAY_API_KEY가 설정되지 않았습니다.");
  }
  return model;
}

export function getServerAiLimit() {
  const configured = Number(process.env.AI_DAILY_REQUEST_LIMIT ?? 20);
  return Number.isFinite(configured)
    ? Math.max(0, Math.min(configured, 100))
    : 20;
}

export function safeAiErrorCode(error: unknown) {
  if (!(error instanceof Error)) return "UNKNOWN_AI_ERROR";
  if (error.message.includes("AI_MODEL")) return "MODEL_NOT_CONFIGURED";
  if (error.message.includes("AI_GATEWAY_API_KEY"))
    return "GATEWAY_NOT_CONFIGURED";
  if (error.name === "AI_NoObjectGeneratedError")
    return "INVALID_STRUCTURED_OUTPUT";
  return "AI_GENERATION_FAILED";
}
