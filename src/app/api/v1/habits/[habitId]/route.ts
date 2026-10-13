import { z } from "zod";
import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { deleteHabit, updateHabit } from "@/modules/habits/repository";
import { updateHabitSchema } from "@/modules/habits/schemas";
type Context = { params: Promise<{ habitId: string }> };
export async function PATCH(request: Request, context: Context) { try { assertSameOrigin(request); const user = await requireUser(); const habitId = z.uuid().parse((await context.params).habitId); const input = updateHabitSchema.parse(await request.json()); return Response.json({ habit: await updateHabit(user.id, habitId, user.timeZone, input) }); } catch (error) { return jsonError(error); } }
export async function DELETE(request: Request, context: Context) { try { assertSameOrigin(request); const user = await requireUser(); const habitId = z.uuid().parse((await context.params).habitId); return Response.json({ habit: await deleteHabit(user.id, habitId) }); } catch (error) { return jsonError(error); } }
