// @vitest-environment node
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { onboardingLessons } from "@learning/lib/onboarding/guide";

function step(lessonId: string, stepId: string) {
  return onboardingLessons.find((lesson) => lesson.id === lessonId)!.steps.find(
    (item) => item.id === stepId,
  )!;
}

function fixture() {
  // Spaces exercise the quoted cwd variables in the published commands.
  const directory = realpathSync(mkdtempSync(path.join(tmpdir(), "week0 project ")));
  const project = path.join(directory, "life-os");
  const legacy = path.join(project, "learning");
  const sandbox = path.join(directory, "already-stuck");
  const bin = path.join(directory, "bin");
  const log = path.join(directory, "calls.log");
  for (const target of [project, legacy, sandbox, bin, path.join(legacy, "learning"), path.join(legacy, "content")]) {
    mkdirSync(target, { recursive: true });
  }
  writeFileSync(path.join(project, "pnpm-workspace.yaml"), "packages:\n  - learning\n");
  for (const [target, name] of [[project, "life-os"], [legacy, "@life-os/learning"]]) {
    writeFileSync(path.join(target, "package.json"), JSON.stringify({ name }));
    writeFileSync(path.join(target, "docker-compose.yml"), "services:\n  postgres:\n");
    writeFileSync(path.join(target, ".env.example"), "");
  }
  writeFileSync(log, "");
  for (const tool of ["pnpm", "docker"]) {
    writeFileSync(path.join(bin, tool), `#!/bin/sh
printf '%s|%s|%s\\n' "$PWD" "\${0##*/}" "$*" >> "$WEEK0_CALL_LOG"
if [ "$WEEK0_FAIL" = "\${0##*/}:$*" ]; then
  exit 23
fi
`, { mode: 0o755 });
  }
  // macOS mktemp -d can ignore TMPDIR. Keep its real temp creation inside our cleanup scope.
  writeFileSync(path.join(bin, "mktemp"), `#!/bin/sh
exec /usr/bin/mktemp -d "$WEEK0_TEMP_DIR/practice.XXXXXX"
`, { mode: 0o755 });
  return { directory, project, legacy, sandbox, bin, log };
}

type Fixture = ReturnType<typeof fixture>;

/**
 * Startup files and inherited git variables could reroute the stubbed tools or the practice repository,
 * and git localizes its output (Korean on a Korean macOS) while the assertions read the C-locale wording.
 */
function isolatedEnvironment() {
  const environment = { ...process.env };
  for (const name of ["BASH_ENV", "ENV", "GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "LC_ALL", "LANGUAGE"]) delete environment[name];
  return { ...environment, LC_MESSAGES: "C" };
}

function run(shell: string, command: string, input: Fixture, cwd = input.project, fail = "") {
  return spawnSync(shell, shell === "zsh" ? ["-f", "-c", command] : ["-c", command], {
    cwd,
    encoding: "utf8",
    timeout: 15_000,
    env: {
      ...isolatedEnvironment(),
      PATH: `${input.bin}${path.delimiter}${process.env.PATH}`,
      TMPDIR: input.directory,
      WEEK0_TEMP_DIR: input.directory,
      WEEK0_CALL_LOG: input.log,
      WEEK0_FAIL: fail,
      // Isolate the exercise from developer signing/hooks/init configuration.
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_CONFIG_NOSYSTEM: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
}

// bash is also the Linux/WSL path; zsh is the documented macOS terminal.
for (const shell of ["bash", "zsh"]) {
  // Linux CI may lack zsh: report that scope as skipped instead of running it in bash.
  const unavailable = spawnSync(shell, ["--version"]).status !== 0;
  describe.skipIf(unavailable)(`published Week 0 commands in ${shell}`, () => {
    it("creates a real conflict, resolves it and returns to the original project before Docker", () => {
      const input = fixture();
      try {
        const result = run(shell, [
          step("git", "sandbox").command,
          step("git", "commit").command,
          step("git", "branch").command,
          step("git", "conflict").command,
          "git ls-files -u",
          step("git", "resolve").command,
          "printf 'FINAL_PARENTS=%s\\n' \"$(git show -s --format=%P HEAD)\"",
          "printf 'FINAL_CONTENT=%s\\n' \"$(cat note.txt)\"",
          "printf 'FINAL_STATUS=%s\\n' \"$(git status --porcelain)\"",
          step("git", "return-project").command,
          "printf 'RETURNED=%s\\n' \"$PWD\"",
          step("database", "postgres").command,
        ].join("\n"), input);
        expect(result.error).toBeUndefined();
        expect(result.status, result.stderr).toBe(0);
        expect(result.stdout).toContain("CONFLICT (content)");
        expect(result.stdout).toContain("<<<<<<< HEAD");
        expect(result.stdout).toContain("title=main");
        expect(result.stdout).toContain("title=branch");
        expect(result.stdout).toMatch(/100644 [a-f0-9]+ 1\tnote.txt/);
        expect(result.stdout).toMatch(/FINAL_PARENTS=[a-f0-9]+ [a-f0-9]+\n/);
        expect(result.stdout).toContain("FINAL_CONTENT=title=resolved\n");
        expect(result.stdout).toContain("FINAL_STATUS=\n");
        expect(result.stdout).toContain(`RETURNED=${input.project}\n`);
        expect(readFileSync(input.log, "utf8")).toBe(
          `${input.project}|docker|compose up -d --wait postgres\n${input.project}|docker|compose ps\n`,
        );
        expect(readFileSync(path.join(input.project, "package.json"), "utf8"))
          .toBe(JSON.stringify({ name: "life-os" }));
      } finally {
        rmSync(input.directory, { recursive: true, force: true });
      }
    });

    const guardedSteps = [
      step("environment", "install"),
      step("database", "postgres"),
      step("database", "migrate"),
      step("database", "rollback"),
      ...onboardingLessons.find((lesson) => lesson.id === "quality")!.steps,
    ];

    it.each(guardedSteps)("blocks $id in an unrelated temp directory and a legacy learning directory", (item) => {
      const input = fixture();
      try {
        for (const cwd of [input.sandbox, input.legacy]) {
          const result = run(shell, item.command!, input, cwd);
          expect(result.status).not.toBe(0);
          expect(result.stderr).toContain("Life OS 루트가 아닙니다");
          expect(readFileSync(input.log, "utf8")).toBe("");
        }
      } finally {
        rmSync(input.directory, { recursive: true, force: true });
      }
    });

    it.each(guardedSteps)("allows $id at the verified project root without shell variables", (item) => {
      const input = fixture();
      try {
        const result = run(shell, item.command!, input);
        expect(result.status, result.stderr).toBe(0);
        const calls = readFileSync(input.log, "utf8").trim().split("\n");
        expect(calls.length).toBeGreaterThan(0);
        expect(calls.every((call) => call.startsWith(`${input.project}|`))).toBe(true);
      } finally {
        rmSync(input.directory, { recursive: true, force: true });
      }
    });

    it.each([
      ["postgres", "docker:compose up -d --wait postgres"],
      ["migrate", "pnpm:db:migrate"],
    ])("stops the %s block when its prerequisite fails and leaves the terminal usable", (id, failure) => {
      const input = fixture();
      try {
        const result = run(shell, `${step("database", id).command}\nprintf 'BLOCK_STATUS=%s\\n' "$?"\nprintf 'TERMINAL_OPEN\\n'`, input, input.project, failure);
        expect(result.status, result.stderr).toBe(0);
        expect(result.stdout).toContain("BLOCK_STATUS=23\n");
        expect(result.stdout).toContain("TERMINAL_OPEN\n");
        expect(readFileSync(input.log, "utf8").trim().split("\n")).toHaveLength(1);
      } finally {
        rmSync(input.directory, { recursive: true, force: true });
      }
    });

    it("recovers from an already-stuck terminal with no saved variable by opening the project folder", () => {
      const input = fixture();
      try {
        const stuck = run(shell, step("git", "return-project").command!, input, input.sandbox);
        expect(stuck.status).not.toBe(0);
        expect(stuck.stderr).toContain("저장한 프로젝트 경로가 없습니다");
        expect(readFileSync(input.log, "utf8")).toBe("");
        // A fresh editor terminal starts in the chosen repository, as recovery instructs.
        const recovered = run(shell, `${step("environment", "folder").command}\n${step("database", "postgres").command}`, input);
        expect(recovered.status, recovered.stderr).toBe(0);
        expect(readFileSync(input.log, "utf8")).toContain(`${input.project}|docker|compose up`);
      } finally {
        rmSync(input.directory, { recursive: true, force: true });
      }
    });

    it("refuses to create a Git sandbox before confirming the project root", () => {
      const input = fixture();
      try {
        const result = run(shell, `${step("git", "sandbox").command}\nprintf 'CWD=%s\\n' "$PWD"`, input, input.sandbox);
        expect(result.status).toBe(0);
        expect(result.stderr).toContain("Life OS 루트가 아닙니다");
        expect(result.stdout).toContain(`CWD=${input.sandbox}\n`);
        expect(result.stdout).not.toContain("Initialized empty Git repository");
      } finally {
        rmSync(input.directory, { recursive: true, force: true });
      }
    });

    it("checks the initial folder before Node.js is installed", () => {
      const input = fixture();
      try {
        writeFileSync(path.join(input.bin, "node"), "#!/bin/sh\nexit 127\n", { mode: 0o755 });
        const result = run(shell, step("environment", "folder").command!, input);
        expect(result.status, result.stderr).toBe(0);
        expect(result.stdout).toContain(input.project);
        expect(result.stdout).toContain("pnpm-workspace.yaml");
      } finally {
        rmSync(input.directory, { recursive: true, force: true });
      }
    });

    it("does not initialize Git in the project when creating its temp folder fails", () => {
      const input = fixture();
      try {
        writeFileSync(path.join(input.bin, "mktemp"), "#!/bin/sh\nexit 24\n", { mode: 0o755 });
        const result = run(shell, `${step("git", "sandbox").command}\nprintf 'BLOCK_STATUS=%s\\n' "$?"\nprintf 'CWD=%s\\n' "$PWD"`, input);
        expect(result.status, result.stderr).toBe(0);
        expect(result.stdout).toContain("BLOCK_STATUS=24\n");
        expect(result.stdout).toContain(`CWD=${input.project}\n`);
        expect(existsSync(path.join(input.project, ".git"))).toBe(false);
      } finally {
        rmSync(input.directory, { recursive: true, force: true });
      }
    });
  });
}
