import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { inspectCalendarIntent, processCalendarMutationQueue, resolveCalendarIntent } from "@/modules/calendar/mutations";
import { resolveCalendarIntentSchema } from "@/modules/calendar/recovery-schemas";
type Context = { params: Promise<{ intentId: string }> };
export async function GET(_request: Request, context: Context) {
  try {
    const user = await requireUser();
    const { intentId } = await context.params;
    return Response.json(await inspectCalendarIntent(user.id, z.uuid().parse(intentId)), { headers: { "cache-control": "private, no-store" } });
  } catch (error) { return jsonError(error); }
}
export async function POST(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { intentId } = await context.params;
    const id = z.uuid().parse(intentId);
    const input = resolveCalendarIntentSchema.parse(await request.json());
    const result = await resolveCalendarIntent(user.id, id, input);
    if (result.queued) after(async () => { try { await processCalendarMutationQueue(1, user.id, id); } catch { /* Durable intent remains available for reconciliation. */ } });
    revalidatePath("/calendar"); revalidatePath("/settings/recovery");
    return Response.json(result, { headers: { "cache-control": "private, no-store" } });
  } catch (error) { return jsonError(error); }
}
