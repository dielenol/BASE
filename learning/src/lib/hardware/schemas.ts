import { z } from "zod";

import { resourceSchema } from "@learning/lib/content/schemas";

/**
 * 번외 하드웨어 트랙의 영역 구분.
 * 공통 커리큘럼의 track과 분리해 두어야 로드맵 계산에 섞이지 않는다.
 */
export const hardwareAreaSchema = z.enum([
  "system",
  "compute",
  "memory",
  "platform",
  "display",
  "audio",
  "peripheral",
  "operations",
]);

export const hardwareUnitMetaSchema = z
  .object({
    id: z.string().regex(/^hardware-unit-[a-z0-9-]+$/),
    slug: z.string().regex(/^[a-z0-9-]+$/),
    order: z.number().int().min(1).max(30),
    area: hardwareAreaSchema,
    title: z.string().min(2),
    summary: z.string().min(10),
    estimatedMinutes: z.number().int().min(30).max(300),
    /** 먼저 읽어야 하는 같은 트랙의 단원. 자기보다 앞 order만 허용한다. */
    prerequisites: z
      .array(z.string().regex(/^hardware-unit-[a-z0-9-]+$/))
      .max(4),
    outcomes: z.array(z.string().min(2)).min(3).max(6),
    /** 이 단원이 책임지는 하드웨어 용어집 항목. 용어집에 없으면 빌드가 실패한다. */
    glossaryIds: z.array(z.string().min(1)).min(4),
    tags: z.array(z.string().min(1)).min(1),
    resources: z.array(resourceSchema).min(2),
  })
  .strict();

export type HardwareArea = z.infer<typeof hardwareAreaSchema>;
export type HardwareUnitMeta = z.infer<typeof hardwareUnitMetaSchema>;

export const hardwareAreaLabel: Record<HardwareArea, string> = {
  system: "시스템 구조",
  compute: "연산",
  memory: "기억장치",
  platform: "플랫폼",
  display: "디스플레이",
  audio: "오디오",
  peripheral: "주변기기",
  operations: "조립과 운영",
};
