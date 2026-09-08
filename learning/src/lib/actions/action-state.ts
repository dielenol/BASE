export type ActionState = {
  status: "idle" | "success" | "error";
  message: string;
  fieldErrors?: Record<string, string[]>;
  lessonCheck?: {
    score: number;
    passed: boolean;
    feedback: Array<{
      questionId: string;
      correct: boolean;
      correctOptionId: string;
      explanation: string;
    }>;
  };
};

export const initialActionState: ActionState = {
  status: "idle",
  message: "",
};
