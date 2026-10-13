import { z } from "zod";
import { jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { getProgressReport } from "@/modules/reports/repository";
export async function GET(request: Request) { try { const user = await requireUser(); const mode = z.enum(["weekly", "monthly"]).parse(new URL(request.url).searchParams.get("period") ?? "weekly"); return Response.json({ report: await getProgressReport(user.id, user.timeZone, mode) }); } catch (error) { return jsonError(error); } }
