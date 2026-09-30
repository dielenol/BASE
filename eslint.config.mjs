import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["learning/learning-labs/coding/**/solution.ts"],
    rules: { "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_" }] },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".next-e2e/**",
    "apps/*/dist/**",
    "packages/*/dist/**",
    "learning/**/dist/**",
    "learning/**/.terraform/**",
    "learning/**/artifacts/**",
    // A learner's Week 1 practice copy is theirs to edit freely.
    "learning/learning-labs/week-01-practice.*/**",
    "out/**",
    "build/**",
    "data/**",
    "reports/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
