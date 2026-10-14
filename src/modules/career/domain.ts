import { PublicHttpError } from "@/lib/errors";

export const careerJobStages = ["saved", "preparing", "applied", "interviewing", "offer", "closed"] as const;
export const careerJobOutcomes = ["accepted", "rejected", "withdrawn", "closed"] as const;
export type CareerJobStage = typeof careerJobStages[number];
export type CareerJobOutcome = typeof careerJobOutcomes[number];

export function assertJobOutcome(stage: CareerJobStage, outcome: CareerJobOutcome | null) {
  if ((stage === "closed") !== (outcome !== null)) {
    throw new PublicHttpError(400, "INVALID_JOB_OUTCOME", "완료 상태에는 결과가 필요하며, 진행 중에는 결과를 설정할 수 없습니다.");
  }
}

/** Return detached JSON so a submitted document never aliases an editable draft. */
export function immutableSnapshot<T>(value: T): T {
  return structuredClone(value);
}
