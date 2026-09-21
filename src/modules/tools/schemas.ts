import { z } from "zod";

export function isToolUrl(value: string) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password;
  } catch { return false; }
}

export const sideProjectInputSchema = z.object({
  name: z.string().trim().min(1, "이름을 입력해주세요.").max(100),
  url: z.string().trim().max(2000).refine((value) => !value || isToolUrl(value), "http 또는 https 주소를 입력해주세요."),
  kind: z.string().trim().min(1).max(40),
  isLocalOnly: z.boolean(),
});
export const sideProjectUpdateSchema = sideProjectInputSchema.extend({ baseUpdatedAt: z.string().datetime() });
