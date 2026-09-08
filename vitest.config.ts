import { fileURLToPath } from "node:url";
import { availableParallelism } from "node:os";

import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@learning": fileURLToPath(new URL("./learning/src", import.meta.url)),
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/server-only.ts", import.meta.url)),
    },
  },
  test: {
    // Many simultaneous jsdom instances can exhaust the 5s interaction budget
    // on developer machines; do not oversubscribe smaller CI runners either.
    maxWorkers: Math.min(4, availableParallelism()),
    environment: "node",
    include: ["src/**/*.test.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary"],
      include: [
        "src/lib/client-request.ts",
        "src/lib/crypto.ts",
        "src/lib/knowledge-drafts.ts",
        "src/lib/latest-save-queue.ts",
        "src/lib/offline-queue.ts",
        "src/lib/server-performance.ts",
        "src/lib/time-zone.ts",
        "src/lib/validation.ts",
        "src/modules/auth/policy.ts",
        "src/modules/calendar/layout.ts",
        "src/modules/calendar/health.ts",
        "src/modules/calendar/normalization.ts",
        "src/modules/calendar/policy.ts",
        "src/modules/knowledge/domain.ts",
        "src/modules/knowledge/schemas.ts",
        "src/modules/ledger/cashflow.ts",
        "src/modules/ledger/domain.ts",
        "src/modules/ledger/imports.ts",
        "src/modules/reviews/domain.ts",
        "src/modules/reviews/schemas.ts",
        "src/modules/settings/schemas.ts",
        "src/modules/tasks/domain.ts",
        "src/modules/tasks/read-preparation.ts",
        "src/modules/tasks/recurrence-schedule.ts",
        "src/modules/tasks/schemas.ts",
        "src/modules/tasks/today.ts",
      ],
      thresholds: { lines: 75, functions: 75, statements: 75, branches: 65 },
    },
  },
});
