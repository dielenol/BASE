import { statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const PLATFORMS: Record<string, { name: string; triple: string }> = {
  "darwin-arm64": { name: "@openai/codex-darwin-arm64", triple: "aarch64-apple-darwin" },
  "darwin-x64": { name: "@openai/codex-darwin-x64", triple: "x86_64-apple-darwin" },
  "linux-arm64": { name: "@openai/codex-linux-arm64", triple: "aarch64-unknown-linux-musl" },
  "linux-x64": { name: "@openai/codex-linux-x64", triple: "x86_64-unknown-linux-musl" },
  "win32-arm64": { name: "@openai/codex-win32-arm64", triple: "aarch64-pc-windows-msvc" },
  "win32-x64": { name: "@openai/codex-win32-x64", triple: "x86_64-pc-windows-msvc" },
};

/** Resolve exactly the CLI installed beneath the pinned SDK, never a global PATH executable. */
export function resolveCodexCli(): string {
  const platform = PLATFORMS[`${process.platform}-${process.arch}`];
  if (!platform) throw new Error("UNSUPPORTED_CODEX_PLATFORM");
  // The SDK only exports an ESM import entry, so resolve it through the importing runtime.
  const sdkEntry = import.meta.resolve("@openai/codex-sdk");
  const sdkRequire = createRequire(sdkEntry);
  const cliPackage = sdkRequire.resolve("@openai/codex/package.json");
  const cliRequire = createRequire(cliPackage);
  const nativePackage = cliRequire.resolve(`${platform.name}/package.json`);
  const root = join(dirname(nativePackage), "vendor", platform.triple);
  const binary = process.platform === "win32" ? "codex.exe" : "codex";
  for (const target of [join(root, "bin", binary), join(root, "codex", binary)]) {
    try { if (statSync(target).isFile()) return target; } catch { /* Try the pinned package's legacy layout. */ }
  }
  throw new Error("CODEX_BINARY_NOT_FOUND");
}

export const CHATGPT_AUTH_CONFIG = ["-c", 'forced_login_method="chatgpt"', "-c", 'cli_auth_credentials_store="file"'];

export function authEnvironment(home: string, codexHome: string): NodeJS.ProcessEnv {
  return { PATH: "/usr/local/bin:/usr/bin:/bin", HOME: home, CODEX_HOME: codexHome, TMPDIR: join(home, "tmp"), LANG: "C.UTF-8", NODE_ENV: "production" };
}
