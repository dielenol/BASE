import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { createGoal, listGoals } from "@/modules/goals/repository";
import { createGoalSchema } from "@/modules/goals/schemas";
export async function GET() { try { const user = await requireUser(); return Response.json({ goals: await listGoals(user.id) }); } catch (error) { return jsonError(error); } }
export async function POST(request: Request) { try { assertSameOrigin(request); const user = await requireUser(); const input = createGoalSchema.parse(await request.json()); return Response.json({ goal: await createGoal(user.id, input) }, { status: 201 }); } catch (error) { return jsonError(error); } }
