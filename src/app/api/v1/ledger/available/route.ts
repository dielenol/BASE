import { z } from "zod";

import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { readAvailableItems, replaceAvailableItems } from "@/modules/ledger/repository";
import { availableItemSchema } from "@/modules/ledger/schemas";

export async function GET() {
  try {
    const user = await requireUser();
    return Response.json({ items: await readAvailableItems(user.id) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PUT(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const items = z.array(availableItemSchema).max(500).parse(await request.json());
    return Response.json({ items: await replaceAvailableItems(user.id, items) });
  } catch (error) {
    return jsonError(error);
  }
}
