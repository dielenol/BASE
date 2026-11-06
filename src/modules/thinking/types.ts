import type {
  ProjectIconName,
  ThoughtKind,
  ThoughtRelationKind,
  ThinkingApplicationResult,
  ThinkingContext,
  ThinkingProposalPayload,
  ThinkingSourceSnapshot,
} from "@life-os/db-schema";

import type { CustomEmojiItem } from "@/modules/knowledge/custom-emojis";
import type { KnowledgePageBodyV1 } from "@/modules/knowledge/domain";

export type {
  ThoughtKind,
  ThoughtRelationKind,
  ThinkingApplicationResult,
  ThinkingContext,
  ThinkingContextSelection,
  ThinkingProposalPayload,
  ThinkingSourceSnapshot,
} from "@life-os/db-schema";

export type ThoughtDecisionStatus = "unconfirmed" | "confirmed";

export type ThinkingProject = {
  id: string;
  name: string;
  icon: ProjectIconName;
  color: string;
};

export type ThinkingThought = {
  id: string;
  title: string;
  icon: string | null;
  iconAssetId: string | null;
  kind: ThoughtKind;
  summary: string;
  revision: string;
  decisionStatus: ThoughtDecisionStatus;
  decisionNeedsReview: boolean;
  createdAt: string;
  updatedAt: string;
};

export type ThinkingRelation = {
  id: string;
  fromThoughtId: string;
  toThoughtId: string;
  kind: ThoughtRelationKind;
  createdAt: string;
};

export type ThinkingWorkspace = {
  project: ThinkingProject;
  thoughts: ThinkingThought[];
  relations: ThinkingRelation[];
};

export type ThinkingCandidate = {
  id: string;
  title: string;
  kind: ThoughtKind | null;
  updatedAt: string;
};

export type ThinkingDetail = {
  thought: ThinkingThought;
  document: {
    id: string;
    gameId: string | null;
    parentId: string | null;
    title: string;
    icon: string | null;
    iconAssetId: string | null;
    coverAssetId: string | null;
    coverPosition: number;
    isHome: boolean;
    body: KnowledgePageBodyV1;
    updatedAt: string;
    deletedAt: string | null;
  };
  links: Array<{ id: string; project: ThinkingProject }>;
  sources: Array<{ id: string; snapshot: ThinkingSourceSnapshot; createdAt: string }>;
  events: Array<{ id: string; type: string; payload: Record<string, unknown>; projectId: string | null; createdAt: string }>;
  customEmojis: CustomEmojiItem[];
  fullText: string;
};

export type ThinkingProposal = {
  id: string;
  projectId: string;
  runId: string;
  status: "pending" | "applied";
  context: ThinkingContext;
  payload: ThinkingProposalPayload;
  createdAt: string;
  application: ThinkingApplicationResult | null;
};

export type ThinkingProposalSummary = Pick<ThinkingProposal, "id" | "status" | "createdAt"> & {
  thoughtCount: number;
  relationCount: number;
};
