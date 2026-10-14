import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { listCareerPublications, publishCareer } from "@/modules/career/publication";
export async function GET() {
  try { const user = await requireUser(); return Response.json({ publications: await listCareerPublications(user.id) }, { headers: { "cache-control": "private, no-store" } }); }
  catch (error) { return jsonError(error); }
}
export async function POST(request: Request) {
  try { assertSameOrigin(request); const user = await requireUser(); return Response.json({ publication: await publishCareer(user.id, await request.json()) }, { status: 201 }); }
  catch (error) { return jsonError(error); }
}
