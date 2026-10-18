import { runAppServer } from "./app-server-runtime.js";
import { runSdk, type RuntimeInput } from "./sdk-runtime.js";

async function main() {
  let input = "";
  for await (const chunk of process.stdin) {
    input += String(chunk);
    if (Buffer.byteLength(input) > 256 * 1024) throw new Error("INPUT_TOO_LARGE");
  }
  const parsed = JSON.parse(input) as RuntimeInput;
  if (!parsed || typeof parsed !== "object" || typeof parsed.mcpUrl !== "string" || !Object.hasOwn(parsed, "context")) throw new Error("INVALID_INPUT");
  const stop = new AbortController();
  process.once("SIGTERM", () => stop.abort());
  process.once("SIGINT", () => stop.abort());
  const result = parsed.kind === "chat_turn" ? await runAppServer(parsed, stop.signal) : await runSdk(parsed, stop.signal);
  process.stdout.write(JSON.stringify(result));
}

main().catch(() => { process.exitCode = 1; });
