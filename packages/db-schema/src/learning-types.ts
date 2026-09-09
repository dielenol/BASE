/** Persisted JSON contracts. Runtime validation remains in the learning content schemas. */
export interface LearningAssignmentSpec {
  title: string;
  objectives: string[];
  brief: string;
  constraints: string[];
  acceptanceCriteria: string[];
  testPlan: string[];
  reflectionQuestions: string[];
  estimatedMinutes: number;
}

export interface LearningFeedbackReport {
  summary: string;
  criteria: {
    criterion: string;
    score: number;
    met: boolean;
    evidence: string;
    improvement: string;
  }[];
  strengths: string[];
  gaps: string[];
  nextActions: string[];
  recommendation: "revise" | "ready_for_human_verification";
}

/** Self-reported assessment inputs; passing is always recomputed by the application. */
export type LearningCompetencyAssessment = {
  version: 1;
  protocolUrl: string;
  attemptKey: string;
  elapsedMinutes: number;
} & (
  | {
      kind: "interview";
      scores: { accuracy: number; evidence: number; alternatives: number; communication: number };
      completedSections: ("technical" | "behavioral" | "design" | "coding")[];
    }
  | {
      kind: "coding";
      timeLimitMinutes: number;
      requiredProblemIds: string[];
      passedProblemIds: string[];
      complexityExplained: boolean;
      boundaryTestsPassed: boolean;
    }
  | {
      kind: "practical";
      verifiedCriteria: ("search" | "empty" | "loading" | "error-recovery" | "lesson-link" | "keyboard" | "responsive")[];
    }
);
