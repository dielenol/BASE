import { z } from "zod";

import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { importKnowledgeFavorites, listKnowledgeFavorites, setKnowledgeFavorite } from "@/modules/knowledge/favorites";

export async function GET() {
  try {
    const user = await requireUser();
    return Response.json({ userId: user.id, documentIds: await listKnowledgeFavorites(user.id) }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) { return jsonError(error); }
}

export async function PUT(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = z.object({ documentId: z.string().uuid(), favorite: z.boolean() }).parse(await request.json());
    await setKnowledgeFavorite(user.id, input.documentId, input.favorite);
    return Response.json({ documentIds: await listKnowledgeFavorites(user.id) });
  } catch (error) { return jsonError(error); }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = z.object({ documentIds: z.array(z.string().uuid()).max(500) }).parse(await request.json());
    await importKnowledgeFavorites(user.id, input.documentIds);
    return Response.json({ documentIds: await listKnowledgeFavorites(user.id) });
  } catch (error) { return jsonError(error); }
}
