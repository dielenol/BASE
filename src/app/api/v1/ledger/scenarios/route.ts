import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { readScenarioPageData, saveScenarioWorkspace } from "@/modules/ledger/scenario-repository";
import { scenarioSaveSchema } from "@/modules/ledger/scenario-schemas";
import { getDateKey } from "@/modules/tasks/domain";

export async function GET() {
  try {
    const user = await requireUser();
    return Response.json(await readScenarioPageData(user.id, getDateKey(new Date(), user.timeZone)));
  } catch (error) {
    return jsonError(error);
  }
}

export async function PUT(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = scenarioSaveSchema.parse(await request.json());
    return Response.json(await saveScenarioWorkspace(user.id, input, getDateKey(new Date(), user.timeZone)));
  } catch (error) {
    return jsonError(error);
  }
}
