type HintStreamPart = { type: string; text?: string };

export function toSafeHintTextStream(
  stream: ReadableStream<HintStreamPart>,
): ReadableStream<string> {
  return stream.pipeThrough(
    new TransformStream<HintStreamPart, string>({
      transform(part, controller) {
        if (part.type === "text-delta" && typeof part.text === "string") {
          controller.enqueue(part.text);
        } else if (part.type === "error") {
          controller.enqueue(
            "\n\n[힌트 생성 중 오류가 발생했습니다. 지금까지의 내용은 일부 응답일 수 있습니다.]",
          );
        } else if (part.type === "abort") {
          controller.enqueue("\n\n[힌트 생성이 중단되었습니다.]");
        }
      },
    }),
  );
}
