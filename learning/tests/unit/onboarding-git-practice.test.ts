// @vitest-environment node
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";

import { onboardingLessons } from "@learning/lib/onboarding/guide";

it("the published Git exercise creates a real conflict and resolves it in an isolated repository", () => {
  const steps = onboardingLessons.find((lesson) => lesson.id === "git")!.steps;
  const run = (command: string, cwd: string) =>
    execFileSync("bash", ["-c", command], {
      cwd,
      encoding: "utf8",
      timeout: 15_000,
      stdio: ["ignore", "pipe", "pipe"],
    });
  const setup = run(steps[0]!.command!, tmpdir());
  const directory = setup.trim().split("\n").at(-1)!;
  // Only the newly created temp directory can become the cleanup target.
  expect(
    realpathSync(directory).startsWith(`${realpathSync(tmpdir())}${path.sep}`),
  ).toBe(true);
  expect(realpathSync(directory)).not.toBe(realpathSync(tmpdir()));
  try {
    run(steps[1]!.command!, directory);
    expect(readFileSync(path.join(directory, "note.txt"), "utf8")).toBe(
      "title=first\n",
    );
    run(steps[2]!.command!, directory);
    run(steps[3]!.command!, directory);
    const conflict = readFileSync(path.join(directory, "note.txt"), "utf8");
    expect(conflict).toContain("<<<<<<< HEAD");
    expect(conflict).toContain("title=main");
    expect(conflict).toContain("title=branch");
    expect(run("git ls-files -u", directory).trim()).not.toBe("");
    run(steps[4]!.command!, directory);
    expect(readFileSync(path.join(directory, "note.txt"), "utf8")).toBe(
      "title=resolved\n",
    );
    expect(run("git status --porcelain", directory)).toBe("");
    expect(
      run("git show -s --format=%P HEAD", directory).trim().split(" "),
    ).toHaveLength(2);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
