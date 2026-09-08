import { getDb as getLifeDatabase } from "@/db/client";

export class DatabaseConfigurationError extends Error {
  constructor() {
    super("DATABASE_URL이 설정되지 않았습니다.");
    this.name = "DatabaseConfigurationError";
  }
}

/** Learning uses the same schema and pool as every other Life OS module. */
export function getDb() {
  if (!process.env.DATABASE_URL) throw new DatabaseConfigurationError();
  return getLifeDatabase();
}

/** Compatibility only: the Life OS process owns the shared pool lifecycle. */
export function closeDb(): Promise<void> {
  return Promise.resolve();
}
