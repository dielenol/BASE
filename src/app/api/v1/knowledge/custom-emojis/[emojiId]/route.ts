import { z } from "zod";

import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { deleteCustomEmoji } from "@/modules/knowledge/custom-emojis";

export async function DELETE(
  request: Request,
  context: RouteContext<"/api/v1/knowledge/custom-emojis/[emojiId]">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { emojiId } = await context.params;
    const emoji = await deleteCustomEmoji(user.id, z.string().uuid().parse(emojiId));
    return Response.json({ emoji: { id: emoji.id } });
  } catch (error) {
    return jsonError(error);
  }
}
