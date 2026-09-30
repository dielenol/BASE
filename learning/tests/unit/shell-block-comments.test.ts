import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Interactive zsh, the macOS default, runs `#` as a command unless `interactivecomments` is set,
// so a pasted comment prints "command not found: #" or turns into stray arguments of the command.
const SHELL_FENCES = new Set(["bash", "sh", "zsh", "shell"]);

function markdownFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : markdownFiles(target);
    return /\.mdx?$/.test(entry.name) ? [target] : [];
  });
}

/** Line numbers of comments in shell fences; heredoc bodies are data for another program and stay untouched. */
function shellCommentLines(source: string) {
  const lines: number[] = [];
  let fence: string | null = null;
  let heredoc: string | null = null;
  source.split("\n").forEach((line, index) => {
    const marker = heredoc ? null : line.match(/^\s*```(\w*)/);
    if (marker) {
      fence = fence === null ? marker[1] : null;
      return;
    }
    if (fence === null || !SHELL_FENCES.has(fence)) return;
    if (heredoc) {
      if (line.trim() === heredoc) heredoc = null;
      return;
    }
    const unquoted = line.replace(/(["'])(?:(?!\1).)*\1/g, "");
    if (/^\s*#(?!!)/.test(line) || /\s#(\s|$)/.test(unquoted)) lines.push(index + 1);
    heredoc = unquoted.match(/(?<!<)<<(?!<)-?\s*(\w+)/)?.[1] ?? line.match(/(?<!<)<<(?!<)-?\s*['"](\w+)['"]/)?.[1] ?? null;
  });
  return lines;
}

describe("published shell blocks", () => {
  it("keep explanations outside the commands so they paste into zsh unchanged", () => {
    const roots = ["content", "learning-labs"].map((directory) => path.join(process.cwd(), directory));
    const offenders = roots.flatMap(markdownFiles).flatMap((file) => (
      shellCommentLines(readFileSync(file, "utf8")).map((line) => `${path.relative(process.cwd(), file)}:${line}`)
    ));
    expect(offenders).toEqual([]);
  });

  it("recognizes comments but not heredoc bodies, quoted hashes or parameter lengths", () => {
    const source = [
      "```bash",
      "# step",
      "echo \"#tag\" ${#name}",
      "sysctl -n hw.ncpu   # Linux",
      "cat > bench.c <<'EOF'",
      "#include <stdio.h>",
      "EOF",
      "```",
      "```powershell",
      "# PowerShell comments are fine",
      "```",
    ].join("\n");
    expect(shellCommentLines(source)).toEqual([2, 4]);
  });
});
