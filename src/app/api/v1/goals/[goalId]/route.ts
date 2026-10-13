import { z } from "zod";
import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { deleteGoal, getGoal, updateGoal } from "@/modules/goals/repository";
import { updateGoalSchema } from "@/modules/goals/schemas";
type Context = { params: Promise<{ goalId: string }> };
export async function GET(_request: Request, context: Context) { try { const user = await requireUser(); const goalId = z.uuid().parse((await context.params).goalId); return Response.json({ goal: await getGoal(user.id, goalId) }); } catch (error) { return jsonError(error); } }
export async function PATCH(request: Request, context: Context) { try { assertSameOrigin(request); const user = await requireUser(); const goalId = z.uuid().parse((await context.params).goalId); const input = updateGoalSchema.parse(await request.json()); return Response.json({ goal: await updateGoal(user.id, goalId, input) }); } catch (error) { return jsonError(error); } }
export async function DELETE(request: Request, context: Context) { try { assertSameOrigin(request); const user = await requireUser(); const goalId = z.uuid().parse((await context.params).goalId); return Response.json({ goal: await deleteGoal(user.id, goalId) }); } catch (error) { return jsonError(error); } }
