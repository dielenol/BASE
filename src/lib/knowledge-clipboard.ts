import type {
  BlockNoteEditorOptions,
  BlockSchema,
  InlineContentSchema,
  StyleSchema,
} from "@blocknote/core";

type PasteContext = Parameters<NonNullable<
  BlockNoteEditorOptions<BlockSchema, InlineContentSchema, StyleSchema>["pasteHandler"]
>>[0];

export function pasteKnowledgeContent({
  defaultPasteHandler,
}: Pick<PasteContext, "defaultPasteHandler">) {
  // HTML retains custom emoji metadata that the Markdown fallback cannot express.
  return defaultPasteHandler({ prioritizeMarkdownOverHTML: false });
}
