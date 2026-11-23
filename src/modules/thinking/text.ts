import type { KnowledgeBlock, KnowledgePageBodyV1 } from "@/modules/knowledge/domain";

/** The text shown in the preview is exactly the text supplied to the AI. */
export function thinkingDocumentText(body: KnowledgePageBodyV1): string {
  return body.blocks.map(blockText).join("\n");
}

function blockText(block: KnowledgeBlock): string {
  let content: string;
  if (isRecord(block.content) && Array.isArray(block.content.rows)) {
    content = block.content.rows.map((row: unknown) =>
      isRecord(row) && Array.isArray(row.cells) ? row.cells.map(inlineText).join("\t") : "").join("\n");
  } else {
    content = inlineText(block.content);
  }
  const attachment = ["image", "file", "audio", "video"].includes(block.type)
    ? [block.props?.name, block.props?.caption].filter((value): value is string => typeof value === "string" && value.length > 0).join("\n")
    : "";
  const text = content && attachment ? `${content}\n${attachment}` : content || attachment;
  return [text, ...(block.children ?? []).map(blockText)].join("\n");
}

function inlineText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(inlineText).join("");
  if (!isRecord(value)) return "";
  if (value.type === "customEmoji" && isRecord(value.props) && typeof value.props.name === "string") return `:${value.props.name}:`;
  if (typeof value.text === "string") return value.text;
  return inlineText(value.content);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
