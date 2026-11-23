import { z } from "zod";

export const THINKING_CONTEXT_MAX_SOURCES = 8;
export const THINKING_CONTEXT_MAX_CHARS = 24_000;
export const THINKING_PROPOSAL_MAX_THOUGHTS = 12;
export const THINKING_PROPOSAL_MAX_RELATIONS = 24;

export const thinkingIdSchema = z.uuid().transform((value) => value.toLowerCase());
export const thoughtKindSchema = z.enum(["note", "question", "evidence", "decision"]);
export const thoughtRelationKindSchema = z.enum(["related", "supports", "challenges", "extends", "questions"]);
const summarySchema = z.string().trim().max(2_000);
const titleSchema = z.string().trim().min(1).max(200);
const revisionSchema = z.string().regex(/^[a-f0-9]{32}$/);
const proposalKeySchema = z.string().regex(/^[a-z][a-z0-9_-]{0,31}$/i);
const endpointSchema = z.union([proposalKeySchema, thinkingIdSchema]);

export const createThoughtSchema = z.strictObject({
  title: titleSchema,
  kind: thoughtKindSchema,
  summary: summarySchema.optional(),
  body: z.unknown().optional(),
});

export const updateThoughtSchema = z.strictObject({
  revision: revisionSchema,
  summary: summarySchema.optional(),
  kind: thoughtKindSchema.optional(),
  decisionStatus: z.enum(["unconfirmed", "confirmed"]).optional(),
}).refine((input) => input.summary !== undefined || input.kind !== undefined || input.decisionStatus !== undefined, {
  message: "변경할 내용을 입력해 주세요.",
});

export const linkThoughtSchema = z.strictObject({ documentId: thinkingIdSchema });
export const unlinkThoughtSchema = z.strictObject({ thoughtId: thinkingIdSchema });
export const createRelationSchema = z.strictObject({
  fromThoughtId: thinkingIdSchema,
  toThoughtId: thinkingIdSchema,
  kind: thoughtRelationKindSchema,
}).refine((input) => input.fromThoughtId !== input.toThoughtId, { message: "같은 생각끼리는 관계를 만들 수 없습니다." });
export const unlinkRelationSchema = z.strictObject({ relationId: thinkingIdSchema });

const selectionBasis = { thoughtId: thinkingIdSchema, revision: revisionSchema };
export const thinkingContextSelectionSchema = z.array(z.discriminatedUnion("mode", [
  z.strictObject({ ...selectionBasis, mode: z.literal("summary") }),
  z.strictObject({
    ...selectionBasis,
    mode: z.literal("excerpt"),
    excerpt: z.string().min(1).max(THINKING_CONTEXT_MAX_CHARS).refine((value) => value.trim().length > 0),
  }),
  z.strictObject({ ...selectionBasis, mode: z.literal("full") }),
])).max(THINKING_CONTEXT_MAX_SOURCES)
  .refine((selection) => allUnique(selection.map(({ thoughtId }) => thoughtId)), {
    message: "한 생각의 맥락 범위는 한 번만 선택할 수 있습니다.",
  });

export const thinkingContextRequestSchema = z.strictObject({ selection: thinkingContextSelectionSchema });

export const thinkingSourceSnapshotSchema = z.strictObject({
  thoughtId: thinkingIdSchema,
  title: z.string().min(1).max(200),
  revision: revisionSchema,
  mode: z.enum(["summary", "excerpt", "full"]),
  text: z.string().min(1).max(THINKING_CONTEXT_MAX_CHARS),
  originalLength: z.number().int().nonnegative(),
}).refine(({ mode, text, originalLength }) => text.trim().length > 0 &&
  (mode === "summary" || (mode === "full" ? text.length === originalLength : text.length <= originalLength)));

export const thinkingContextSchema = z.strictObject({
  scope: z.literal("thinking"),
  projectId: thinkingIdSchema,
  projectName: z.string().min(1).max(160),
  sources: z.array(thinkingSourceSnapshotSchema).max(THINKING_CONTEXT_MAX_SOURCES),
}).refine(({ sources }) => allUnique(sources.map(({ thoughtId }) => thoughtId)) &&
  sources.reduce((length, source) => length + source.text.length, 0) <= THINKING_CONTEXT_MAX_CHARS);


export const thinkingProposalPayloadSchema = z.strictObject({
  thoughts: z.array(z.strictObject({
    key: proposalKeySchema,
    title: titleSchema,
    kind: thoughtKindSchema,
    content: z.string().min(1).max(12_000).refine((value) => value.trim().length > 0 && value.split("\n").length <= 5_000),
    summary: summarySchema,
  })).max(THINKING_PROPOSAL_MAX_THOUGHTS),
  relations: z.array(z.strictObject({
    key: proposalKeySchema,
    from: endpointSchema,
    to: endpointSchema,
    kind: thoughtRelationKindSchema,
  })).max(THINKING_PROPOSAL_MAX_RELATIONS),
}).superRefine(({ thoughts, relations }, context) => {
  if (thoughts.length + relations.length === 0) {
    context.addIssue({ code: "custom", path: ["thoughts"], message: "생각 또는 관계를 한 개 이상 제안해 주세요." });
  }
  if (!allUnique(thoughts.map(({ key }) => key))) {
    context.addIssue({ code: "custom", path: ["thoughts"], message: "생각 제안 키는 서로 달라야 합니다." });
  }
  if (!allUnique(relations.map(({ key }) => key)) || !allUnique(relations.map(({ from, to, kind }) => JSON.stringify([from, to, kind])))) {
    context.addIssue({ code: "custom", path: ["relations"], message: "같은 관계를 중복으로 제안할 수 없습니다." });
  }
  for (const [index, relation] of relations.entries()) {
    if (relation.from === relation.to) {
      context.addIssue({ code: "custom", path: ["relations", index], message: "같은 생각끼리는 관계를 만들 수 없습니다." });
    }
  }
});

export const applyThinkingProposalSchema = z.strictObject({
  requestId: thinkingIdSchema,
  thoughtKeys: z.array(proposalKeySchema).max(THINKING_PROPOSAL_MAX_THOUGHTS),
  relationKeys: z.array(proposalKeySchema).max(THINKING_PROPOSAL_MAX_RELATIONS),
}).refine(({ thoughtKeys, relationKeys }) =>
  thoughtKeys.length + relationKeys.length > 0 && allUnique(thoughtKeys) && allUnique(relationKeys), {
  message: "중복 없이 생각 또는 관계를 한 개 이상 선택해 주세요.",
});

function allUnique(values: string[]) {
  return new Set(values).size === values.length;
}

export const listThinkingProposalsSchema = z.strictObject({
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
