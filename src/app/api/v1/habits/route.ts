import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { createHabit, listHabits, listHabitSeries } from "@/modules/habits/repository";
import { createHabitSchema } from "@/modules/habits/schemas";
export async function GET() { try { const user = await requireUser(); const [habits, series] = await Promise.all([listHabits(user.id, user.timeZone), listHabitSeries(user.id)]); return Response.json({ habits, series }); } catch (error) { return jsonError(error); } }
export async function POST(request: Request) { try { assertSameOrigin(request); const user = await requireUser(); const input = createHabitSchema.parse(await request.json()); return Response.json({ habit: await createHabit(user.id, user.timeZone, input) }, { status: 201 }); } catch (error) { return jsonError(error); } }
