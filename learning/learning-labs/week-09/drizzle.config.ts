import { defineConfig } from "drizzle-kit";
import {
  defaultWorkshopUrl,
  workshopDatabaseUrl,
} from "../week-07/database-url";
export default defineConfig({
  dialect: "postgresql",
  schema: "./learning-labs/week-09/schema.ts",
  out: "./learning-labs/week-09/migrations",
  dbCredentials: {
    url: workshopDatabaseUrl(
      process.env.WORKSHOP_DATABASE_URL ?? `${defaultWorkshopUrl}_migrations`,
    ),
  },
  strict: true,
  verbose: true,
});
