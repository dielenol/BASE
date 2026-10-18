import { spawn } from "node:child_process";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readAuthConfig } from "./config.js";
import { ensureAppCodexHome } from "./codex-home.js";
import { authEnvironment, CHATGPT_AUTH_CONFIG, resolveCodexCli } from "./codex-cli.js";
import { AppServerClient, parseAccountMode } from "./app-server-client.js";

async function main() {
  const [command, flag, ...rest] = process.argv.slice(2).filter((argument) => argument !== "--");
  if (!["login", "status", "logout"].includes(command ?? "") || rest.length || flag && !(command === "login" && flag === "--device-auth")) throw new Error("INVALID_AUTH_COMMAND");
  const auth = readAuthConfig({ ...process.env, LIFE_OS_AGENT_AUTH_MODE: "chatgpt" });
  const codexHome = await ensureAppCodexHome(auth.codexHome!);
  const home = await mkdtemp(join(tmpdir(), "life-os-agent-auth-"));
  try {
    await mkdir(join(home, "tmp"));
    const env = authEnvironment(home, codexHome);
    if (command === "status") {
      const client = new AppServerClient({ env, cwd: home, configArgs: CHATGPT_AUTH_CONFIG });
      try {
        await client.initialize();
        const mode = parseAccountMode(await client.call("account/read", { refreshToken: false }));
        console.log(mode === "chatgpt" ? "CHATGPT_AUTH_READY" : "CHATGPT_LOGIN_REQUIRED");
        if (mode !== "chatgpt") process.exitCode = 1;
      } finally { await client.close(); }
    } else {
      // These explicit user-invoked commands are the only interactive auth mutations.
      const child = spawn(resolveCodexCli(), [command!, ...(flag ? [flag] : []), ...CHATGPT_AUTH_CONFIG], { env, cwd: home, stdio: "inherit" });
      const stop = () => child.kill("SIGTERM");
      process.once("SIGTERM", stop); process.once("SIGINT", stop);
      try { process.exitCode = await new Promise<number>((resolve, reject) => { child.once("error", reject); child.once("exit", (code) => resolve(code ?? 1)); }); }
      finally { process.removeListener("SIGTERM", stop); process.removeListener("SIGINT", stop); }
    }
  } finally { await rm(home, { recursive: true, force: true }); }
}

main().catch(() => { console.error("AGENT_AUTH_COMMAND_FAILED"); process.exitCode = 1; });
