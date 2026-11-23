/** Decode only after all bytes arrive: a chunk boundary can split Korean UTF-8. */
export async function readRuntimeInput(stream: AsyncIterable<Uint8Array | string>): Promise<string> {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of stream) {
    const buffer = Buffer.from(chunk);
    bytes += buffer.byteLength;
    if (bytes > 256 * 1024) throw new Error("INPUT_TOO_LARGE");
    chunks.push(buffer);
  }
  return Buffer.concat(chunks, bytes).toString("utf8");
}
