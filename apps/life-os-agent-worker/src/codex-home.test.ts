import { access, chmod, lstat, mkdir, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { appCodexHome, ensureAppCodexHome } from "./codex-home.js";
import { readAuthConfig } from "./config.js";

const roots: string[] = [];
async function root() { const value = await mkdtemp(join(tmpdir(), "agent-auth-test-")); roots.push(value); return value; }
afterEach(async () => { await Promise.all(roots.splice(0).map((path) => rm(path, { recursive: true, force: true }))); });

describe("dedicated app authentication directory", () => {
  it("defaults to ChatGPT without selecting an API key from the parent environment", () => {
    const config = readAuthConfig({ OPENAI_API_KEY: "must-not-select", CODEX_API_KEY: "must-not-select" });
    expect(config.authMode).toBe("chatgpt");
    expect(config.apiKey).toBeUndefined();
    expect(config.codexHome).toContain("/.local/share/life-os-agent/codex");
    expect(() => readAuthConfig({ LIFE_OS_AGENT_AUTH_MODE: "api-key" })).toThrow("MODEL_AUTH_REQUIRED");
    const apiConfig = readAuthConfig({ LIFE_OS_AGENT_AUTH_MODE: "api-key", OPENAI_API_KEY: "selected-key" });
    expect(apiConfig.apiKey).toBe("selected-key");
    expect(apiConfig.codexHome).toBe(join(config.codexHome, "api-key"));
  });
  it("creates a private owner-only directory and refuses permissive or symbolic destinations", async () => {
    const home = await root();
    const target = join(home, "dedicated");
    await expect(ensureAppCodexHome(target, home)).resolves.toContain("dedicated");
    expect((await lstat(target)).mode & 0o777).toBe(0o700);
    await chmod(target, 0o755);
    await expect(ensureAppCodexHome(target, home)).rejects.toThrow("UNSAFE_AGENT_CODEX_HOME");
    const alias = join(home, "alias");
    await symlink(target, alias);
    await expect(ensureAppCodexHome(alias, home)).rejects.toThrow("UNSAFE_AGENT_CODEX_HOME");
  });
  it("rejects the personal Codex home, its descendants and ancestor directories", async () => {
    const home = await root();
    await mkdir(join(home, ".codex"), { mode: 0o700 });
    for (const target of [join(home, ".codex"), join(home, ".codex", "agent"), home, "relative/path"]) expect(() => appCodexHome(target, home)).toThrow();
    const alias = join(home, "personal-alias");
    await symlink(join(home, ".codex"), alias);
    await expect(ensureAppCodexHome(alias, home)).rejects.toThrow();
    await expect(ensureAppCodexHome(join(alias, "new-directory"), home)).rejects.toThrow("PERSONAL_CODEX_HOME_FORBIDDEN");
    await expect(access(join(home, ".codex", "new-directory"))).rejects.toThrow();
  });
});
