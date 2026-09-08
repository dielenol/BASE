import { userFacingError } from "@learning/lib/errors/user-facing-error";

export const assignmentStatuses = [
  "assigned",
  "in_progress",
  "submitted",
  "needs_revision",
  "verified",
] as const;

export type AssignmentStatus = (typeof assignmentStatuses)[number];

const allowedTransitions: Record<
  AssignmentStatus,
  readonly AssignmentStatus[]
> = {
  assigned: ["in_progress"],
  in_progress: ["submitted"],
  submitted: ["needs_revision", "verified"],
  needs_revision: ["in_progress", "submitted"],
  verified: [],
};

export function canTransitionAssignment(
  from: AssignmentStatus,
  to: AssignmentStatus,
) {
  return allowedTransitions[from].includes(to);
}

export function assertAssignmentTransition(
  from: AssignmentStatus,
  to: AssignmentStatus,
) {
  if (!canTransitionAssignment(from, to)) {
    throw userFacingError(
      `허용되지 않은 과제 상태 전이입니다: ${from} → ${to}`,
    );
  }
}
