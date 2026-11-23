import { describe, expect, it } from "vitest";

import { thinkingDocumentText } from "@/modules/thinking/text";

describe("thinking context text", () => {
  it("preserves adjacent styled text, nested paragraphs and table cells for exact excerpts", () => {
    expect(thinkingDocumentText({
      version: 1,
      blocks: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "앞  ", styles: { bold: true } },
            { type: "link", href: "https://example.test", content: [{ type: "text", text: "링크" }] },
            { type: "customEmoji", props: { name: "memo" } },
          ],
          children: [{ type: "paragraph", content: " 다음 줄 " }],
        },
        {
          type: "table",
          content: { rows: [{ cells: [[{ type: "text", text: "첫째" }], { content: [{ type: "text", text: "둘째" }] }] }] },
        },
        { type: "file", props: { name: "원본.pdf", caption: "첨부 문서", url: "/api/v1/knowledge/assets/id" } },
        { type: "paragraph", content: "" },
      ],
    })).toBe("앞  링크:memo:\n 다음 줄 \n첫째\t둘째\n원본.pdf\n첨부 문서\n");
  });
});
