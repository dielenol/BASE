import { rm } from "node:fs/promises";
import { createPracticeWorkspace } from "./setup.mjs";
import { runBrowserCheck } from "./browser-check.mjs";

for (const reference of [false, true]) {
  const workspace = await createPracticeWorkspace({ reference });
  try {
    await runBrowserCheck(workspace, "base", { expectStarterBug: !reference });
  } finally {
    // Only the private folder created above is removed, never a learner's saved work.
    await rm(workspace, { recursive: true, force: true });
  }
}
