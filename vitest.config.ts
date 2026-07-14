import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/server-only.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary"],
      include: ["src/modules/**/domain.ts", "src/modules/calendar/normalization.ts", "src/modules/calendar/policy.ts"],
      thresholds: { lines: 75, functions: 75, statements: 75, branches: 65 },
    },
  },
});
