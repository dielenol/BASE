import path from "node:path";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";

import { configDefaults, defineConfig } from "vitest/config";

const learningRoot = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@learning": path.join(learningRoot, "src"),
      "@": path.resolve(learningRoot, "../src"),
      "server-only": path.resolve(learningRoot, "../tests/server-only.ts"),
    },
  },
  test: {
    // Bound simultaneous jsdom instances so interaction tests keep CPU time.
    maxWorkers: Math.min(4, availableParallelism()),
    environment: "jsdom",
    setupFiles: ["./tests/setup.ts"],
    include: [
      "tests/unit/**/*.test.ts",
      "tests/components/**/*.test.tsx",
      "learning-labs/**/*.test.ts",
    ],
    exclude: [
      ...configDefaults.exclude,
      "tests/e2e/**",
      "tests/integration/**",
      "learning-labs/**/*.test.mjs",
      "learning-labs/guided/web-language-tool/test/**",
    ],
  },
});
