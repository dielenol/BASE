import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/modules/agent-auth/http", () => ({ requireAgentBrowser: async () => ({ id: "owner" }) }));
vi.mock("@/modules/agent-runs/repository", () => ({ getAgentRun: mocks.get }));
vi.mock("@/modules/auth/session", () => ({ AuthenticationError: class extends Error {} }));
vi.mock("node:timers/promises", () => ({ setTimeout: (milliseconds: number, _value: unknown, options: { signal: AbortSignal }) => new Promise<void>((resolve, reject) => {
  const abort = () => { clearTimeout(timer); reject(new Error("aborted")); };
  const timer = setTimeout(() => { options.signal.removeEventListener("abort", abort); resolve(); }, milliseconds);
  options.signal.addEventListener("abort", abort, { once: true });
}) }));
import { GET } from "@/app/api/v1/agent/runs/[id]/stream/route";
const queued = { id: randomUUID(), status: "queued", generation: 1 };
beforeEach(() => { vi.useFakeTimers(); mocks.get.mockReset().mockResolvedValue(queued); });
afterEach(() => { vi.useRealTimers(); });
async function stream() {
  const stop = new AbortController();
  const response = await GET(new Request("https://life-os.test/api", { signal: stop.signal }), { params: Promise.resolve({ id: queued.id }) });
  return { reader: response.body!.getReader(), stop };
}
const decode = (result: ReadableStreamReadResult<Uint8Array>) => new TextDecoder().decode(result.value);
describe("bounded agent event stream", () => {
  it("reads no faster than two seconds, slows unchanged state to five seconds, and rolls over by 25 seconds", async () => {
    const { reader } = await stream(); expect(decode(await reader.read())).toContain("event: run");
    await vi.advanceTimersByTimeAsync(1_999); expect(mocks.get).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1); expect(mocks.get).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(4_999); expect(mocks.get).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1); expect(mocks.get).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(18_000);
    expect(decode(await reader.read())).toContain("event: rollover"); expect((await reader.read()).done).toBe(true);
    const reads = mocks.get.mock.calls.length; await vi.advanceTimersByTimeAsync(10_000); expect(mocks.get).toHaveBeenCalledTimes(reads); expect(vi.getTimerCount()).toBe(0);
  });
  it("stops on request abort and never queries again", async () => {
    const { reader, stop } = await stream(); await reader.read(); stop.abort(); await vi.advanceTimersByTimeAsync(0);
    expect((await reader.read()).done).toBe(true); await vi.advanceTimersByTimeAsync(60_000); expect(mocks.get).toHaveBeenCalledOnce(); expect(vi.getTimerCount()).toBe(0);
  });
  it("closes by the deadline even if a subsequent database read stalls", async () => {
    mocks.get.mockResolvedValueOnce(queued).mockImplementation(() => new Promise(() => {}));
    const { reader } = await stream(); await reader.read(); await vi.advanceTimersByTimeAsync(25_000);
    expect(mocks.get).toHaveBeenCalledTimes(2); expect(decode(await reader.read())).toContain("event: rollover"); expect((await reader.read()).done).toBe(true); expect(vi.getTimerCount()).toBe(0);
  });
  it("honors abort while a database read is stalled and releases the stream timer", async () => {
    mocks.get.mockResolvedValueOnce(queued).mockImplementation(() => new Promise(() => {}));
    const { reader, stop } = await stream(); await reader.read(); await vi.advanceTimersByTimeAsync(2_000);
    expect(mocks.get).toHaveBeenCalledTimes(2); stop.abort(); await vi.advanceTimersByTimeAsync(0);
    expect((await reader.read()).done).toBe(true); expect(vi.getTimerCount()).toBe(0);
  });
  it("sends only the terminal event and releases resources immediately", async () => {
    mocks.get.mockResolvedValue({ ...queued, status: "succeeded" }); const { reader } = await stream();
    expect(decode(await reader.read())).toContain('"status":"succeeded"'); expect((await reader.read()).done).toBe(true); expect(mocks.get).toHaveBeenCalledOnce(); expect(vi.getTimerCount()).toBe(0);
  });
});
