import { execFileSync } from "node:child_process";

// Each check starts and closes its own loopback server/browser. Serialize them
// to avoid exhausting shared browser workers and affecting timing measurements.
const checks = [
  "learning-labs/week-01/browser-check.mjs",
  "learning-labs/week-11/browser-check.mjs",
  "learning-labs/week-12/xss-check.mjs",
  "learning-labs/week-14/browser-check.mjs",
  "learning-labs/week-16/checks.mjs",
  "learning-labs/guided/frontend-platform/browser-check.mjs",
  "learning-labs/guided/frontend-codebase-interview/verify-browser.mjs",
  "learning-labs/guided/applied-ai/browser-check.mjs",
];
for (const check of checks) {
  console.log(`학습 브라우저 검사: ${check}`);
  execFileSync(process.execPath, ["--import", "tsx", check], {
    stdio: "inherit",
    timeout: 90_000,
  });
}
