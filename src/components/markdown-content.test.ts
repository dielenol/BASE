import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { isSafeMarkdownHref, MarkdownContent } from "@/components/markdown-content";

describe("task note links", () => {
  it("renders lesson and web links while preserving formatting", () => {
    const html = renderToStaticMarkup(createElement(MarkdownContent, { source: "**학습** [수업 열기](/learning/learn/web-request-response) [자료](https://example.com)" }));
    expect(html).toContain('<strong>학습</strong>');
    expect(html).toContain('href="/learning/learn/web-request-response"');
    expect(html).toContain('href="https://example.com"');
  });
  it.each(["javascript:alert(1)", "data:text/html,hi", "//evil.test", "/\\evil.test", "https:\n//evil.test"])("rejects unsafe link %s", (url) => {
    expect(isSafeMarkdownHref(url)).toBe(false);
  });
  it("leaves unsafe markdown as escaped text", () => {
    const html = renderToStaticMarkup(createElement(MarkdownContent, { source: "[<script>](javascript:evil)" }));
    expect(html).not.toContain("<a ");
    expect(html).toContain("&lt;script&gt;");
  });
});
