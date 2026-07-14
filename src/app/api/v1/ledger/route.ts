import { randomUUID } from "node:crypto";

import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { buildLedgerAnalytics, getAccountingMonthKey } from "@/modules/ledger/domain";
import { createLedgerEntry, readLedgerState } from "@/modules/ledger/repository";
import { ledgerEntrySchema } from "@/modules/ledger/schemas";

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    const state = await readLedgerState(user.id);
    const month = new URL(request.url).searchParams.get("month") ?? getAccountingMonthKey();
    return Response.json({ state, analytics: buildLedgerAnalytics(state, month) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = ledgerEntrySchema.parse(await request.json());
    const entry = await createLedgerEntry(user.id, {
      ...input,
      id: input.id ?? `entry-${randomUUID()}`,
    });
    return Response.json({ entry }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
