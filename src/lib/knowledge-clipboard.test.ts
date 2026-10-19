/** @vitest-environment jsdom */

import { BlockNoteEditor } from "@blocknote/core";
import { BlockNoteViewRaw } from "@blocknote/react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { createElement } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { knowledgeEditorSchema } from "@/components/knowledge-custom-emoji";
import { pasteKnowledgeContent } from "@/lib/knowledge-clipboard";

type KnowledgeEditor = typeof knowledgeEditorSchema.BlockNoteEditor;

const assetId = "33333333-3333-4333-8333-333333333333";
const assetUrl = `/api/v1/knowledge/assets/${assetId}`;

beforeAll(() => {
  // ProseMirror creates synthetic clipboard events; JSDOM does not provide one.
  vi.stubGlobal("ClipboardEvent", class extends Event {});
});

afterEach(async () => {
  cleanup();
  // Let React exporter/mount callbacks finish before JSDOM tears down.
  await new Promise<void>((resolve) => setImmediate(resolve));
});

afterAll(() => vi.unstubAllGlobals());

function createEditor(initialContent?: (typeof knowledgeEditorSchema.PartialBlock)[]) {
  const editor = BlockNoteEditor.create({
    schema: knowledgeEditorSchema,
    pasteHandler: pasteKnowledgeContent,
    initialContent,
  });
  render(createElement(BlockNoteViewRaw<
    typeof knowledgeEditorSchema.blockSchema,
    typeof knowledgeEditorSchema.inlineContentSchema,
    typeof knowledgeEditorSchema.styleSchema
  >, { editor, theme: "light" }));
  return editor;
}

function paste(editor: KnowledgeEditor, formats: Record<string, string>) {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: {
      types: Object.keys(formats),
      getData: (type: string) => formats[type] ?? "",
    },
  });
  if (!editor.domElement) throw new Error("The test editor must be mounted before pasting");
  fireEvent(editor.domElement, event);
}

describe("knowledge clipboard policy", () => {
  it("preserves rich HTML and custom emoji when plain text also looks like Markdown", () => {
    const editor = createEditor();
    paste(editor, {
      "text/html": `<p><strong>Bold</strong> <em>Italic</em> <a href="https://example.com/reference">Reference</a> <span data-custom-emoji-name="party" data-custom-emoji-asset-id="${assetId}"><img src="${assetUrl}" alt=":party:"></span></p>`,
      "text/plain": `**Bold** *Italic* [Reference](https://example.com/reference) ![:party:](${assetUrl})`,
    });

    expect(editor.document[0]).toMatchObject({
      type: "paragraph",
      content: [
        { type: "text", text: "Bold", styles: { bold: true } },
        { type: "text", text: " ", styles: {} },
        { type: "text", text: "Italic", styles: { italic: true } },
        { type: "text", text: " ", styles: {} },
        { type: "link", href: "https://example.com/reference", content: [{ type: "text", text: "Reference", styles: {} }] },
        { type: "text", text: " ", styles: {} },
        { type: "customEmoji", props: { name: "party", assetId } },
      ],
    });
  });

  it("keeps nested HTML lists and table headers instead of the Markdown alternative", () => {
    const editor = createEditor();
    paste(editor, {
      "text/html": "<ul><li>Outer<ul><li>Inner</li></ul></li></ul><table><tr><th>Name</th><th>Value</th></tr><tr><td>A</td><td>2</td></tr></table>",
      "text/plain": "**Fallback**",
    });

    expect(editor.document[0]).toMatchObject({
      type: "bulletListItem",
      content: [{ type: "text", text: "Outer" }],
      children: [{ type: "bulletListItem", content: [{ type: "text", text: "Inner" }] }],
    });
    expect(editor.document[1]).toMatchObject({
      type: "table",
      content: {
        headerRows: 1,
        rows: [
          { cells: [{ content: [{ text: "Name" }] }, { content: [{ text: "Value" }] }] },
          { cells: [{ content: [{ text: "A" }] }, { content: [{ text: "2" }] }] },
        ],
      },
    });
  });

  it("keeps internal clipboard priority and asset references while assigning new block IDs", () => {
    const source = createEditor([{ id: "source-image", type: "image", props: { url: assetUrl } }]);
    const target = createEditor();
    paste(target, {
      "blocknote/html": source.blocksToFullHTML(source.document),
      "text/html": "<p>External fallback</p>",
      "text/plain": "**Markdown fallback**",
    });

    expect(target.document[0]).toMatchObject({ type: "image", props: { url: assetUrl } });
    expect(target.document[0].id).not.toBe("source-image");
  });

  it.each(["text/markdown", "text/plain"])("still parses Markdown when only %s is available", (format) => {
    const editor = createEditor();
    paste(editor, { [format]: "## Heading\n\n**Strong**" });

    expect(editor.document.slice(0, 2)).toMatchObject([
      { type: "heading", props: { level: 2 }, content: [{ text: "Heading" }] },
      { type: "paragraph", content: [{ text: "Strong", styles: { bold: true } }] },
    ]);
  });

  it("honors an explicit Markdown format ahead of HTML", () => {
    const editor = createEditor();
    paste(editor, {
      "text/markdown": "## Markdown heading",
      "text/html": "<p>HTML alternative</p>",
      "text/plain": "Plain alternative",
    });

    expect(editor.document[0]).toMatchObject({
      type: "heading",
      props: { level: 2 },
      content: [{ type: "text", text: "Markdown heading" }],
    });
  });

  it("keeps plain prose as text", () => {
    const editor = createEditor();
    paste(editor, { "text/plain": "평범한 텍스트" });

    expect(editor.document[0]).toMatchObject({
      type: "paragraph",
      content: [{ type: "text", text: "평범한 텍스트", styles: {} }],
    });
  });

  it("keeps the VS Code language path ahead of rich HTML", () => {
    const editor = createEditor();
    paste(editor, {
      "vscode-editor-data": JSON.stringify({ mode: "typescript" }),
      "text/html": "<p><strong>Rich fallback</strong></p>",
      "text/plain": "const answer = 42;",
    });

    expect(editor.document[0]).toMatchObject({
      type: "codeBlock",
      props: { language: "typescript" },
      content: [{ type: "text", text: "const answer = 42;", styles: {} }],
    });
  });

  it("pastes literal plain text inside a code block even when HTML and Markdown are present", () => {
    const editor = createEditor([{ id: "code", type: "codeBlock" }]);
    editor.setTextCursorPosition("code", "start");
    paste(editor, {
      "text/html": "<p><strong>Rich</strong></p>",
      "text/markdown": "**Markdown**",
      "text/plain": "**literal**",
    });

    expect(editor.document[0]).toMatchObject({
      type: "codeBlock",
      content: [{ type: "text", text: "**literal**", styles: {} }],
    });
  });
});
