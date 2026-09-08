import { describe, expect, it } from "vitest";

import { toSafeHintTextStream } from "@learning/lib/ai/hint-stream";

describe("hint stream safety", () => {
  it("marks a partial response when the model stream fails", async () => {
    const input = new ReadableStream<{ type: string; text?: string }>({
      start(controller) {
        controller.enqueue({ type: "text-delta", text: "첫 번째 힌트" });
        controller.enqueue({ type: "error" });
        controller.close();
      },
    });

    const reader = toSafeHintTextStream(input).getReader();
    let text = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      text += value;
    }
    expect(text).toContain("첫 번째 힌트");
    expect(text).toContain("일부 응답일 수 있습니다");
  });
});
