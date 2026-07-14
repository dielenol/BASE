import path from "node:path";

import { sql } from "drizzle-orm";

import { getDb, getPool } from "../src/db/client";
import {
  availableItems,
  cardSyncs,
  ledgerEntries,
  ledgerSettings,
  users,
} from "../src/db/schema";
import { parseOptionalJson, readCliOption, readLegacyLedger } from "./legacy-ledger";

const source = path.resolve(
  readCliOption("source", path.resolve(process.cwd(), "../household-ledger/data/ledger.sqlite"))!,
);
const email = (
  readCliOption("email") ??
  process.env.ALLOWED_GOOGLE_EMAIL ??
  process.env.AUTH_DEV_EMAIL
)?.toLowerCase();

if (!email) throw new Error("Pass --email or configure ALLOWED_GOOGLE_EMAIL/AUTH_DEV_EMAIL.");

const legacy = readLegacyLedger(source);
const db = getDb();

await db.insert(users).values({ email, timeZone: process.env.APP_TIME_ZONE ?? "Asia/Seoul" }).onConflictDoNothing();
const [user] = await db.select().from(users).where(sql`lower(${users.email}) = ${email}`).limit(1);
if (!user) throw new Error("Unable to resolve migration user.");

await db.transaction(async (tx) => {
  for (const row of legacy.entries) {
    const values = {
      id: String(row.id),
      userId: user.id,
      title: String(row.title),
      amount: Number(row.amount),
      kind: String(row.kind),
      cadence: String(row.cadence),
      category: String(row.category),
      date: String(row.date),
      repeat: String(row.repeat),
      occurrenceDay: row.occurrence_day == null ? null : Number(row.occurrence_day),
      endDate: row.end_date == null ? null : String(row.end_date),
      account: String(row.account),
      memo: row.memo == null ? null : String(row.memo),
      settled: Boolean(row.settled),
      paymentMethod: row.payment_method == null ? null : String(row.payment_method),
      aggregationStatus: row.aggregation_status == null ? null : String(row.aggregation_status),
      source: row.source == null ? null : String(row.source),
      sourceKey: row.source_key == null ? null : String(row.source_key),
      sourceFileName: row.source_file_name == null ? null : String(row.source_file_name),
      syncedAt: row.synced_at == null ? null : new Date(String(row.synced_at)),
      installment: parseOptionalJson(row.installment_json),
      loan: parseOptionalJson(row.loan_json),
      updatedAt: new Date(),
    };
    await tx
      .insert(ledgerEntries)
      .values(values)
      .onConflictDoUpdate({
        target: [ledgerEntries.userId, ledgerEntries.id],
        set: values,
      });
  }

  for (const setting of legacy.settings) {
    await tx
      .insert(ledgerSettings)
      .values({ userId: user.id, key: setting.key, value: setting.value })
      .onConflictDoUpdate({
        target: [ledgerSettings.userId, ledgerSettings.key],
        set: { value: setting.value, updatedAt: new Date() },
      });
  }

  for (const row of legacy.cardSyncs) {
    const values = {
      id: String(row.id),
      userId: user.id,
      source: String(row.source),
      syncedAt: new Date(String(row.synced_at)),
      fileName: String(row.file_name),
      statementName: String(row.statement_name),
      importedCount: Number(row.imported_count),
      skippedCount: Number(row.skipped_count),
      latestApprovedDate: row.latest_approved_date == null ? null : String(row.latest_approved_date),
      updatedAt: new Date(),
    };
    await tx
      .insert(cardSyncs)
      .values(values)
      .onConflictDoUpdate({ target: [cardSyncs.userId, cardSyncs.id], set: values });
  }

  for (const row of legacy.availableItems) {
    const values = {
      id: String(row.id),
      userId: user.id,
      date: row.date == null ? null : String(row.date),
      name: String(row.name),
      amount: Number(row.amount),
      kind: row.kind == null ? null : String(row.kind),
      paymentMethod: row.payment_method == null ? null : String(row.payment_method),
      memo: row.memo == null ? null : String(row.memo),
      position: Number(row.sort_order),
      updatedAt: new Date(),
    };
    await tx
      .insert(availableItems)
      .values(values)
      .onConflictDoUpdate({ target: [availableItems.userId, availableItems.id], set: values });
  }
});

console.log(
  JSON.stringify({
    source: path.basename(source),
    entries: legacy.entries.length,
    settings: legacy.settings.length,
    cardSyncs: legacy.cardSyncs.length,
    availableItems: legacy.availableItems.length,
    idempotent: true,
  }),
);

await getPool().end();
