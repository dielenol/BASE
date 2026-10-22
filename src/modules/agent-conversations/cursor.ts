import { z } from "zod";
import { PublicHttpError } from "@/lib/errors";

const cursorSchema = z.object({ at: z.iso.datetime({ offset: true }), id: z.uuid() }).strict();
export function encodeAgentCursor(at: Date | string, id: string) {
  return Buffer.from(JSON.stringify({ at: typeof at === "string" ? at : at.toISOString(), id })).toString("base64url");
}
export function decodeAgentCursor(input: string | null | undefined) {
  if (!input) return undefined;
  try {
    if (!/^[A-Za-z0-9_-]{1,300}$/.test(input)) throw new Error("cursor");
    const value = cursorSchema.parse(JSON.parse(Buffer.from(input, "base64url").toString("utf8")));
    return { createdAt: new Date(value.at), id: value.id };
  } catch { throw new PublicHttpError(400, "AGENT_CURSOR_INVALID", "대화 목록 위치를 확인해주세요."); }
}
