/** Persisted thinking workspace contracts; validate all inputs at the server boundary. */
export type ThoughtKind = "note" | "question" | "evidence" | "decision";
export type ThoughtRelationKind = "related" | "supports" | "challenges" | "extends" | "questions";
export type ThinkingContextSelection = {
  thoughtId: string;
  revision: string;
  mode: "summary" | "excerpt" | "full";
  /** For excerpt mode: exact text selected from the current source. */
  excerpt?: string;
};
export type ThinkingSourceSnapshot = {
  thoughtId: string;
  title: string;
  revision: string;
  mode: ThinkingContextSelection["mode"];
  text: string;
  originalLength: number;
};
export type ThinkingContext = {
  scope: "thinking";
  projectId: string;
  projectName: string;
  sources: ThinkingSourceSnapshot[];
};
export type ThinkingProposalPayload = {
  thoughts: Array<{ key: string; title: string; kind: ThoughtKind; content: string; summary: string }>;
  /** Endpoints refer to a proposal thought key or a source thought UUID. */
  relations: Array<{ key: string; from: string; to: string; kind: ThoughtRelationKind }>;
};
export type ThinkingApplicationResult = {
  thoughtIds: string[];
  relationIds: string[];
  thoughtMap: Record<string, string>;
};
