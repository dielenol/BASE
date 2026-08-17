import { after } from "next/server";
import { z } from "zod";

import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { removePushSubscription, savePushSubscription } from "@/modules/notifications/push";
import { scheduleWorkerWake } from "@/modules/notifications/wake";

const subscriptionSchema = z.object({
  endpoint: z.string().url(),
  expirationTime: z.number().nullable().optional(),
  keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
});

export async function PUT(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = subscriptionSchema.parse(await request.json());
    const subscription = await savePushSubscription(
      user.id,
      input,
      request.headers.get("user-agent"),
    );
    after(scheduleWorkerWake);
    return Response.json({ subscription });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { endpoint } = z.object({ endpoint: z.string().url() }).parse(await request.json());
    await removePushSubscription(user.id, endpoint);
    after(scheduleWorkerWake);
    return new Response(null, { status: 204 });
  } catch (error) {
    return jsonError(error);
  }
}
