import { z } from "zod";

import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { addKnowledgeLink, getKnowledgeLinks, knowledgeEntitySchema, knowledgeLinkInputSchema, removeKnowledgeLink } from "@/modules/knowledge/links";

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    const params = Object.fromEntries(new URL(request.url).searchParams);
    const entity = knowledgeEntitySchema.parse(params);
    const query = z.string().max(200).parse(params.q ?? "");
    const targetType = z.enum(["project", "lesson"]).parse(params.targetType ?? "project");
    return Response.json(await getKnowledgeLinks(user.id, entity, query, targetType), { headers: { "cache-control": "private, no-store" } });
  } catch (error) { return jsonError(error); }
}
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    await addKnowledgeLink(user.id, knowledgeLinkInputSchema.parse(await request.json()));
    return Response.json({ ok: true });
  } catch (error) { return jsonError(error); }
}
export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { id } = z.object({ id: z.string().uuid() }).parse(await request.json());
    await removeKnowledgeLink(user.id, id);
    return Response.json({ ok: true });
  } catch (error) { return jsonError(error); }
}
