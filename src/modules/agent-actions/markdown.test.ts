import { describe, expect, it } from "vitest";
import { extractKnowledgePlainText, validateKnowledgeBody } from "@/modules/knowledge/domain";
import { agentMarkdownBody } from "./markdown";

describe("approved draft markdown conversion", () => {
  it("preserves paragraphs, headings, lists, quotes and code in the document representation", () => {
    const body = agentMarkdownBody("# 결정\n본문\n- 이유\n1. 단계\n> 인용\n```ts\nconst value = 1;\n```");
    expect(() => validateKnowledgeBody(body)).not.toThrow();
    expect(body.blocks.map(({ type }) => type)).toEqual(["heading", "paragraph", "bulletListItem", "numberedListItem", "quote", "codeBlock"]);
    expect(extractKnowledgePlainText(body)).toContain("const value = 1;");
  });
  it("keeps untrusted HTML and links inert while retaining source references verbatim", () => {
    const text = '<script>alert(1)</script> [source](/knowledge/pages/known) [bad](javascript:alert(1))';
    const body = agentMarkdownBody(text);
    expect(body.blocks).toEqual([{ type: "paragraph", content: text }]);
    expect(extractKnowledgePlainText(body)).toBe(text);
  });
  it("retains an unfinished code fence and normalizes line endings", () => {
    const body = agentMarkdownBody("```\r\ncontent\r\n");
    expect(body.blocks).toEqual([{ type: "codeBlock", content: "content\n" }]);
  });
});
