import { describe, expect, it } from "vitest";

import {
  collectionToTableBody,
  extractKnowledgeAssetIds,
  extractKnowledgePlainText,
  normalizeKnowledgeBody,
  validateKnowledgeBody,
} from "@/modules/knowledge/domain";

describe("knowledge page body", () => {
  it("normalizes legacy blocks and keeps supported nested content", () => {
    const body = normalizeKnowledgeBody({
      blocks: [
        { id: "h", type: "heading_2", text: "서버 메모" },
        {
          id: "todo",
          type: "to_do",
          text: "백업 확인",
          checked: true,
          children: [{ id: "code", type: "code", text: "find /srv" }],
        },
      ],
    });

    expect(body).toMatchObject({
      version: 1,
      blocks: [
        { type: "heading", props: { level: 2 }, content: "서버 메모" },
        {
          type: "checkListItem",
          props: { checked: true },
          children: [{ type: "codeBlock", content: "find /srv" }],
        },
      ],
    });
    expect(extractKnowledgePlainText(body)).toContain("백업 확인");
    expect(extractKnowledgePlainText(body)).toContain("find /srv");
  });

  it("extracts text from links and table cells", () => {
    const body = collectionToTableBody(
      { 등급: "select", 수량: "number" },
      [{ title: "전설의 검", values: { 등급: "S", 수량: 2 } }],
    );
    body.blocks.push({
      type: "paragraph",
      content: [{ type: "link", href: "https://example.com", content: [{ type: "text", text: "공략 링크", styles: {} }] }],
    });
    expect(extractKnowledgePlainText(body)).toContain("전설의 검");
    expect(extractKnowledgePlainText(body)).toContain("공략 링크");
  });

  it("finds private knowledge asset ids in block URLs", () => {
    const first = "11111111-1111-4111-8111-111111111111";
    const second = "22222222-2222-4222-8222-222222222222";
    const customEmoji = "33333333-3333-4333-8333-333333333333";
    expect(extractKnowledgeAssetIds({
      blocks: [
        { type: "image", props: { url: `/api/v1/knowledge/assets/${first}` } },
        { type: "file", props: { url: `/api/v1/knowledge/assets/${second}` } },
        { type: "paragraph", content: `/api/v1/knowledge/assets/${first}` },
        {
          type: "paragraph",
          content: [{ type: "customEmoji", props: { name: "party", assetId: customEmoji } }],
        },
      ],
    })).toEqual(new Set([first, second, customEmoji]));
  });

  it("indexes custom emoji shortcodes as searchable document text", () => {
    expect(extractKnowledgePlainText({
      version: 1,
      blocks: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "축하", styles: {} },
            {
              type: "customEmoji",
              props: {
                name: "party_parrot",
                assetId: "33333333-3333-4333-8333-333333333333",
              },
            },
          ],
        },
      ],
    })).toBe("축하\n:party_parrot:");
  });

  it("rejects unsupported blocks and excessive nesting", () => {
    expect(() => validateKnowledgeBody({ version: 1, blocks: [{ type: "dangerous" }] })).toThrow(
      "지원하지 않는 블록",
    );

    let nested = { type: "paragraph", content: [] } as Record<string, unknown>;
    for (let index = 0; index < 9; index += 1) {
      nested = { type: "toggleListItem", content: [], children: [nested] };
    }
    expect(() => validateKnowledgeBody({ version: 1, blocks: [nested] })).toThrow("8단계");
  });
});
