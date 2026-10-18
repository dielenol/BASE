import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AuthConfig } from "./config.js";
import { ensureAppCodexHome } from "./codex-home.js";
import { authEnvironment, CHATGPT_AUTH_CONFIG } from "./codex-cli.js";
import { AppServerClient, parseAccountMode, type RpcOptions } from "./app-server-client.js";

/** Read only the app-owned account through CLI RPC; never inspect credential file contents. */
export async function isAuthReady(config: AuthConfig, options: Partial<Pick<RpcOptions, "command" | "args" | "timeoutMs">> = {}): Promise<boolean> {
  await ensureAppCodexHome(config.codexHome);
  if (config.authMode === "api-key" && !config.apiKey) return false;
  const home = await mkdtemp(join(tmpdir(), "life-os-agent-status-"));
  try {
    await mkdir(join(home, "tmp"));
    const client = new AppServerClient({ ...options, cwd: home, env: authEnvironment(home, config.codexHome), configArgs: config.authMode === "chatgpt" ? CHATGPT_AUTH_CONFIG : ["-c", 'cli_auth_credentials_store="file"'] });
    try {
      await client.initialize();
      const mode = parseAccountMode(await client.call("account/read", { refreshToken: false }));
      return config.authMode === "chatgpt" ? mode === "chatgpt" : mode === "none" || mode === "apiKey";
    } finally { await client.close(); }
  } finally { await rm(home, { recursive: true, force: true }); }
}
