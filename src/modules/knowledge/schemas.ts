import { z } from "zod";

export const customEmojiNameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, "이모지 이름은 2자 이상 입력해 주세요.")
  .max(32, "이모지 이름은 32자까지 입력할 수 있습니다.")
  .regex(
    /^[a-z0-9가-힣][a-z0-9가-힣_-]*$/,
    "이모지 이름에는 영문자, 숫자, 한글, 밑줄, 하이픈만 사용할 수 있습니다.",
  );

export const gameSchema = z.object({
  name: z.string().trim().min(1).max(120),
  icon: z.string().trim().max(16).optional().nullable(),
  iconAssetId: z.string().uuid().optional().nullable(),
  description: z.string().trim().max(2_000).optional().nullable(),
  coverAssetId: z.string().uuid().optional().nullable(),
  coverPosition: z.number().int().min(0).max(100).optional(),
});

export const updateGameSchema = gameSchema.partial().extend({
  archived: z.boolean().optional(),
});

export const knowledgeQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  gameId: z.string().uuid().optional(),
  cursor: z.string().max(300).optional(),
  scope: z.enum(["all", "general", "games"]).default("all"),
  trash: z
    .union([z.boolean(), z.enum(["0", "1", "false", "true"])])
    .optional()
    .transform((value) => value === true || value === "1" || value === "true"),
});

export const createDocumentSchema = z.object({
  gameId: z.string().uuid().optional().nullable(),
  parentId: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(1).max(200).default("제목 없음"),
  icon: z.string().trim().max(16).optional().nullable(),
  iconAssetId: z.string().uuid().optional().nullable(),
  coverAssetId: z.string().uuid().optional().nullable(),
  coverPosition: z.number().int().min(0).max(100).optional(),
  body: z.unknown().optional(),
});

export const updateDocumentSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    icon: z.string().trim().max(16).optional().nullable(),
    iconAssetId: z.string().uuid().optional().nullable(),
    coverAssetId: z.string().uuid().optional().nullable(),
    coverPosition: z.number().int().min(0).max(100).optional(),
    body: z.unknown().optional(),
    baseUpdatedAt: z.string().datetime({ offset: true }).optional(),
    restore: z.boolean().optional(),
  })
  .refine(
    (value) =>
      value.title !== undefined ||
      value.icon !== undefined ||
      value.iconAssetId !== undefined ||
      value.coverAssetId !== undefined ||
      value.coverPosition !== undefined ||
      value.body !== undefined ||
      value.restore !== undefined,
    { message: "변경할 내용을 입력해 주세요." },
  );

export const reorderDocumentSchema = z.object({
  documentId: z.string().uuid(),
  parentId: z.string().uuid().optional().nullable(),
  position: z.number().int().min(0),
});

const knowledgeCursorSchema = z.object({ updatedAt: z.iso.datetime({ offset: true }), id: z.uuid() });
export function encodeKnowledgeCursor(value: { updatedAt: Date | string; id: string }) {
  return btoa(JSON.stringify({ updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : value.updatedAt.toISOString(), id: value.id }));
}
export function decodeKnowledgeCursor(value: string) {
  try {
    const parsed = knowledgeCursorSchema.safeParse(JSON.parse(atob(value)));
    return parsed.success ? { updatedAt: parsed.data.updatedAt, id: parsed.data.id } : undefined;
  } catch { return undefined; }
}
