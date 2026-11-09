import { z } from "zod";

import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { readMonthlyReports, saveMonthlyReport } from "@/modules/ledger/report-repository";
import { reportSaveSchema, reportYearSchema } from "@/modules/ledger/report-schemas";

const queryYearSchema = z.string().regex(/^\d{4}$/).transform(Number).pipe(reportYearSchema);

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    const year = queryYearSchema.parse(new URL(request.url).searchParams.get("year"));
    return Response.json(await readMonthlyReports(user.id, year));
  } catch (error) {
    return jsonError(error);
  }
}

export async function PUT(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = reportSaveSchema.parse(await request.json());
    return Response.json(await saveMonthlyReport(user.id, input));
  } catch (error) {
    return jsonError(error);
  }
}
