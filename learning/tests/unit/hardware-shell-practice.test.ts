// @vitest-environment node
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const learningRoot = fileURLToPath(new URL("../..", import.meta.url));
const shells = process.platform === "darwin" ? ["bash", "zsh"] : ["bash"];

function loadExercise(filename: string) {
  const source = readFileSync(path.join(learningRoot, "content/hardware", filename), "utf8");
  const block = [...source.matchAll(/^```bash\n([\s\S]*?)^```/gm)]
    .find((match) => match[1].startsWith("bash <<'BASH'"));
  if (!block) throw new Error("Published Bash load exercise is missing: " + filename);
  return block[1];
}

describe.each([
  { filename: "07-power-supply-electricity.mdx", children: 4, message: "부하 프로세스 정리 완료" },
  { filename: "08-cooling-thermals-acoustics.mdx", children: 2, message: "부하 종료" },
])("$filename", ({ filename, children, message }) => {
  describe.each(shells)("published hardware load cleanup from %s", (shell) => {
    it.each(["normal", "SIGINT", "SIGTERM"])("cleans up its children after %s without CPU load", (mode) => {
      const directory = mkdtempSync(path.join(tmpdir(), "hardware-shell-"));
      const bin = path.join(directory, "bin");
      const log = path.join(directory, "children.log");
      mkdirSync(bin);
      writeFileSync(log, "");
      // Signal only after every child has recorded its PID; a fixed delay loses that race on a busy machine.
      const childrenReady = `until [ "$(wc -l < "$HARDWARE_CHILD_LOG")" -ge ${children} ]; do /bin/sleep 0.01; done`;
      const stubs: Record<string, string> = {
        sysctl: "printf '2\\n'",
        nproc: "printf '2\\n'",
        uname: "printf 'Darwin\\n'",
        sudo: "if [ \"$1\" = -v ]; then exit 0; fi\nexec \"$@\"",
        powermetrics: `${childrenReady}\ncase "$HARDWARE_MODE" in SIGINT) kill -INT "$PPID" ;; SIGTERM) kill -TERM "$PPID" ;; esac\nprintf 'Combined Power: 1000 mW\\n'`,
        // The real yes workload is replaced by an idle, directly owned child.
        yes: "printf '%s\\n' \"$$\" >> \"$HARDWARE_CHILD_LOG\"\nexec /bin/sleep 30",
        sleep: `${childrenReady}\ncase "$HARDWARE_MODE" in SIGINT) kill -INT "$PPID" ;; SIGTERM) kill -TERM "$PPID" ;; esac`,
      };
      for (const [name, body] of Object.entries(stubs)) {
        writeFileSync(path.join(bin, name), "#!/bin/sh\n" + body + "\n", { mode: 0o755 });
      }
      try {
        const environment = { ...process.env };
        // Startup files could put the real yes/sudo/powermetrics ahead of the stubs.
        for (const name of ["BASH_ENV", "ENV"]) delete environment[name];
        const result = spawnSync(shell, shell === "zsh" ? ["-f", "-c", loadExercise(filename)] : ["-c", loadExercise(filename)], {
          cwd: directory,
          encoding: "utf8",
          timeout: 5_000,
          env: {
            ...environment,
            PATH: bin + path.delimiter + process.env.PATH,
            HARDWARE_CHILD_LOG: log,
            HARDWARE_MODE: mode,
          },
        });
        expect(result.error).toBeUndefined();
        expect(result.status, result.stderr).toBe(mode === "normal" ? 0 : mode === "SIGINT" ? 130 : 143);
        expect(result.stdout).toContain(message);
        const pids = readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map(Number);
        expect(pids).toHaveLength(children);
        for (const pid of pids) {
          expect(() => process.kill(pid, 0)).toThrow(/ESRCH/);
        }
      } finally {
        // Even a failing cleanup assertion must not leave this test's children.
        for (const pid of readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map(Number)) {
          try { process.kill(pid, "SIGTERM"); } catch { /* already reaped */ }
        }
        rmSync(directory, { recursive: true, force: true });
      }
    });
  });
});
