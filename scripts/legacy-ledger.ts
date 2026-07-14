import Database from "better-sqlite3";

export type LegacyLedgerData = {
  settings: Array<{ key: string; value: unknown }>;
  entries: Array<Record<string, unknown>>;
  cardSyncs: Array<Record<string, unknown>>;
  availableItems: Array<Record<string, unknown>>;
};

export function readLegacyLedger(source: string): LegacyLedgerData {
  const sqlite = new Database(source, { readonly: true, fileMustExist: true });
  try {
    const settings = sqlite
      .prepare("SELECT key, value FROM ledger_settings ORDER BY key")
      .all()
      .map((row) => {
        const value = (row as { value: string }).value;
        return { key: (row as { key: string }).key, value: parseSetting(value) };
      });
    return {
      settings,
      entries: sqlite
        .prepare(
          `SELECT id, title, amount, kind, cadence, category, date, repeat,
                  occurrence_day, end_date, account, memo, settled,
                  payment_method, aggregation_status, source, source_key,
                  source_file_name, synced_at, installment_json, loan_json
             FROM ledger_entries
            ORDER BY id`,
        )
        .all() as Array<Record<string, unknown>>,
      cardSyncs: sqlite
        .prepare(
          `SELECT id, source, synced_at, file_name, statement_name,
                  imported_count, skipped_count, latest_approved_date
             FROM card_syncs
            ORDER BY id`,
        )
        .all() as Array<Record<string, unknown>>,
      availableItems: sqlite
        .prepare(
          `SELECT id, date, name, amount, kind, payment_method, memo, sort_order
             FROM available_items
            ORDER BY sort_order, id`,
        )
        .all() as Array<Record<string, unknown>>,
    };
  } finally {
    sqlite.close();
  }
}

export function readCliOption(name: string, fallback?: string) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

function parseSetting(value: string) {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    const number = Number(value);
    return Number.isFinite(number) ? number : value;
  }
}

export function parseOptionalJson(value: unknown) {
  if (typeof value !== "string" || value.length === 0) return null;
  try {
    return JSON.parse(value) as Record<string, unknown>;
  } catch {
    throw new Error("Legacy ledger contains invalid JSON metadata.");
  }
}
