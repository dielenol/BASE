import { generateText, Output } from "ai";
import { feedbackReportSchema } from "../../src/lib/content/schemas.ts";
import { scriptedModel } from "../week-13/assignment.mjs";
import { validateSubmission } from "../week-11/service.mjs";
export const criteria = ["짧은 입력 거부", "정상 입력 허용"];
export function collectEvidence(validate = validateSubmission) {
  return [
    `9자 입력 허용=${validate("123456789")}`,
    `10자 입력 허용=${validate("1234567890")}`,
  ];
}
export function validReport() {
  return {
    summary: "제공된 두 입력의 실제 실행 결과가 경계 기준과 일치합니다.",
    criteria: [
      {
        criterion: criteria[0],
        score: 4,
        met: true,
        evidence: "9자 입력 허용=false",
        improvement: "공백만 있는 입력도 추가하세요.",
      },
      {
        criterion: criteria[1],
        score: 4,
        met: true,
        evidence: "10자 입력 허용=true",
        improvement: "최대 길이 기준도 정의하세요.",
      },
    ],
    strengths: ["경계 양쪽 입력의 실행 증거를 제공했습니다."],
    gaps: [],
    nextActions: ["공백 입력 검사를 추가한다"],
    recommendation: "ready_for_human_verification",
  };
}
// Grader = model output을 독립된 정답/증거 계약과 비교하는 채점 함수.
// 이 두 입력의 의미만 판정한다. 임의의 코드가 올바른지 일반적으로 판정하지 않는다.
export function gradeReport(raw, evidence) {
  const report = feedbackReportSchema.parse(raw);
  if (
    report.criteria.length !== criteria.length ||
    new Set(report.criteria.map((c) => c.criterion)).size !== criteria.length
  )
    throw new Error("COVERAGE");
  const expected = new Map([
    [criteria[0], "9자 입력 허용=false"],
    [criteria[1], "10자 입력 허용=true"],
  ]);
  for (const item of report.criteria) {
    const successProof = expected.get(item.criterion);
    const proof = evidence.find((line) =>
      line.startsWith(successProof?.split("=")[0] + "="),
    );
    if (!proof || item.evidence !== proof || !evidence.includes(proof))
      throw new Error("UNSUPPORTED_EVIDENCE");
    const met = proof === successProof;
    if (item.score !== (met ? 4 : 0) || item.met !== met)
      throw new Error("SCORE_MISMATCH");
  }
  return report;
}
export async function feedback(raw = validReport()) {
  const evidence = collectEvidence();
  const started = performance.now();
  const model = scriptedModel([raw]);
  const result = await generateText({
    model,
    output: Output.object({ schema: feedbackReportSchema }),
    system: "제출 증거만 평가한다. 최종 검증은 사람이 한다.",
    prompt: JSON.stringify({ criteria, evidence }),
    maxRetries: 0,
  });
  return {
    report: gradeReport(result.output, evidence),
    run: {
      model: model.modelId,
      promptVersion: "feedback-workshop-v1",
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
      latencyMs: performance.now() - started,
    },
  };
}
