import type { RuntimeProgress } from "./progress.js";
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
  let latest: RuntimeProgress | undefined;
  let lastSent = 0;
  let timer: NodeJS.Timeout | undefined;
  const flush = () => {
    if (timer) { clearTimeout(timer); timer = undefined; }
    if (latest) { process.stdout.write(JSON.stringify({ type: "progress", progress: latest }) + "\n"); latest = undefined; lastSent = Date.now(); }
  };
  const progress = (progress: RuntimeProgress) => {
    latest = progress;
    if (progress.phase === "finalizing" || Date.now() - lastSent >= 750) flush();
    else timer ??= setTimeout(flush, 750 - (Date.now() - lastSent));
  };
  try {
    const result = parsed.kind === "chat_turn" ? await runAppServer(parsed, stop.signal, {}, progress) : await runSdk(parsed, stop.signal, progress);
    flush();
    process.stdout.write(JSON.stringify({ type: "result", output: result }) + "\n");
  } finally { flush(); }
}

main().catch(() => { process.exitCode = 1; });
