import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { getDb } from "@/db/client";
import { users } from "@/db/schema";
import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { dayWindowSchema } from "@/modules/settings/schemas";

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = dayWindowSchema.parse(await request.json());
    await getDb().update(users).set({ ...input, updatedAt: new Date() }).where(eq(users.id, user.id));
    revalidatePath("/today");
    revalidatePath("/settings");
    return Response.json(input);
  } catch (error) { return jsonError(error); }
}
