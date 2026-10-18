import { lstat, mkdir, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join, relative, resolve, sep } from "node:path";

function containsPath(parent: string, target: string): boolean {
  const path = relative(parent, target);
  return path === "" || path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

export function appCodexHome(value: string | undefined, userHome = homedir()): string {
  const target = value || join(userHome, ".local", "share", "life-os-agent", "codex");
  if (!isAbsolute(target)) throw new Error("INVALID_AGENT_CODEX_HOME");
  const normalized = resolve(target);
  const personal = resolve(userHome, ".codex");
  if (containsPath(normalized, personal) || containsPath(personal, normalized)) {
    throw new Error("PERSONAL_CODEX_HOME_FORBIDDEN");
  }
  return normalized;
}

export async function ensureAppCodexHome(target: string, userHome = homedir()): Promise<string> {
  appCodexHome(target, userHome);
  const personal = await realpath(join(userHome, ".codex")).catch(() => resolve(userHome, ".codex"));
  let existing = target;
  const suffix: string[] = [];
  for (;;) {
    try {
      const projected = resolve(await realpath(existing), ...suffix);
      if (containsPath(projected, personal) || containsPath(personal, projected)) throw new Error("PERSONAL_CODEX_HOME_FORBIDDEN");
      break;
    } catch (error) {
      if (!(error instanceof Error) || !("code" in error) || error.code !== "ENOENT") throw error;
      suffix.unshift(existing.slice(existing.lastIndexOf(sep) + 1));
      existing = resolve(existing, "..");
    }
  }
  await mkdir(target, { recursive: true, mode: 0o700 });
  const stat = await lstat(target);
  if (!stat.isDirectory() || stat.isSymbolicLink() || (stat.mode & 0o777) !== 0o700 ||
    typeof process.getuid === "function" && stat.uid !== process.getuid()) throw new Error("UNSAFE_AGENT_CODEX_HOME");
  const canonical = await realpath(target);
  // Resolve aliases without opening any authentication/configuration file.
  if (containsPath(canonical, personal) || containsPath(personal, canonical)) {
    throw new Error("PERSONAL_CODEX_HOME_FORBIDDEN");
  }
  return canonical;
}
