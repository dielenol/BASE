import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { createProject, listProjects } from "@/modules/tasks/repository";
import { projectSchema } from "@/modules/tasks/schemas";

export async function GET() {
  try {
    const user = await requireUser();
    return Response.json({ projects: await listProjects(user.id) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = projectSchema.parse(await request.json());
    return Response.json({ project: await createProject(user.id, input) }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
