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
