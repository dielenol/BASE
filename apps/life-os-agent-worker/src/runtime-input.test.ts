import { describe, expect, it } from "vitest";
import { readRuntimeInput } from "./runtime-input.js";

async function* chunks(values: Uint8Array[]) { yield* values; }

describe("runtime source input", () => {
  it("preserves the exact Korean source when a UTF-8 character crosses stdin chunks", async () => {
    const source = { context: { scope: "thinking", sources: [{ text: "가나다📝".repeat(4000) }] } };
    const input = JSON.stringify(source);
    const bytes = Buffer.from(input);
    const split = bytes.indexOf(Buffer.from("가")) + 1;
    const result = await readRuntimeInput(chunks([bytes.subarray(0, split), bytes.subarray(split, 65536), bytes.subarray(65536)]));
    expect(JSON.parse(result)).toEqual(source);
    expect(result).toBe(input);
  });

  it("bounds raw bytes before decoding the stream", async () => {
    await expect(readRuntimeInput(chunks([Buffer.alloc(256 * 1024), Buffer.from("가")]))).rejects.toThrow("INPUT_TOO_LARGE");
  });
});
