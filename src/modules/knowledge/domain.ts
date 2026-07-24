export const KNOWLEDGE_BODY_VERSION = 1 as const;
export const MAX_KNOWLEDGE_BODY_BYTES = 2 * 1024 * 1024;
export const MAX_KNOWLEDGE_BLOCKS = 5_000;
export const MAX_DOCUMENT_DEPTH = 8;

const SUPPORTED_BLOCK_TYPES = new Set([
  "paragraph",
  "heading",
  "bulletListItem",
  "numberedListItem",
  "checkListItem",
  "toggleListItem",
  "quote",
  "codeBlock",
  "divider",
  "table",
  "image",
  "file",
  "audio",
  "video",
]);

export type KnowledgeBlock = {
  id?: string;
  type: string;
  props?: Record<string, unknown>;
  content?: unknown;
  children?: KnowledgeBlock[];
};

export type KnowledgePageBodyV1 = {
  version: typeof KNOWLEDGE_BODY_VERSION;
  blocks: KnowledgeBlock[];
};

export type LegacyNotionBlock = {
  id?: string;
  type?: string;
  text?: string;
  checked?: boolean;
  url?: string;
  attachment?: { url?: string; name?: string; contentType?: string };
  children?: LegacyNotionBlock[];
};

export const EMPTY_KNOWLEDGE_BODY: KnowledgePageBodyV1 = {
  version: KNOWLEDGE_BODY_VERSION,
  blocks: [{ type: "paragraph", content: [] }],
};

export function normalizeKnowledgeBody(value: unknown): KnowledgePageBodyV1 {
  if (isRecord(value) && value.version === KNOWLEDGE_BODY_VERSION && Array.isArray(value.blocks)) {
    const body = cloneJson(value) as KnowledgePageBodyV1;
    validateKnowledgeBody(body);
    return body;
  }

  const legacyBlocks = isRecord(value) && Array.isArray(value.blocks) ? value.blocks : [];
  const blocks = legacyBlocks.flatMap((block) => convertLegacyBlock(block));
  const body: KnowledgePageBodyV1 = {
    version: KNOWLEDGE_BODY_VERSION,
    blocks: blocks.length > 0 ? blocks : cloneJson(EMPTY_KNOWLEDGE_BODY.blocks),
  };
  validateKnowledgeBody(body);
  return body;
}

export function validateKnowledgeBody(value: unknown): asserts value is KnowledgePageBodyV1 {
  if (!isRecord(value) || value.version !== KNOWLEDGE_BODY_VERSION || !Array.isArray(value.blocks)) {
    throw new Error("지원하지 않는 문서 본문 형식입니다.");
  }

  const bytes = new TextEncoder().encode(JSON.stringify(value)).byteLength;
  if (bytes > MAX_KNOWLEDGE_BODY_BYTES) {
    throw new Error("문서 본문은 2MB를 초과할 수 없습니다.");
  }

  let blockCount = 0;
  const visit = (blocks: unknown[], depth: number) => {
    if (depth > MAX_DOCUMENT_DEPTH) throw new Error("블록 중첩은 8단계를 초과할 수 없습니다.");
    for (const item of blocks) {
      if (!isRecord(item) || typeof item.type !== "string") {
        throw new Error("올바르지 않은 블록이 포함되어 있습니다.");
      }
      if (!SUPPORTED_BLOCK_TYPES.has(item.type)) {
        throw new Error(`지원하지 않는 블록입니다: ${item.type}`);
      }
      blockCount += 1;
      if (blockCount > MAX_KNOWLEDGE_BLOCKS) {
        throw new Error("문서에 포함할 수 있는 블록 수를 초과했습니다.");
      }
      if (item.children !== undefined) {
        if (!Array.isArray(item.children)) throw new Error("블록 하위 항목이 올바르지 않습니다.");
        visit(item.children, depth + 1);
      }
    }
  };
  visit(value.blocks, 1);
}

export function extractKnowledgePlainText(value: unknown) {
  const body = normalizeKnowledgeBody(value);
  const fragments: string[] = [];

  const visit = (item: unknown) => {
    if (typeof item === "string") {
      const text = item.trim();
      if (text) fragments.push(text);
      return;
    }
    if (Array.isArray(item)) {
      for (const child of item) visit(child);
      return;
    }
    if (!isRecord(item)) return;

    if (
      item.type === "customEmoji" &&
      isRecord(item.props) &&
      typeof item.props.name === "string" &&
      item.props.name.trim()
    ) {
      fragments.push(`:${item.props.name.trim()}:`);
    }
    if (typeof item.text === "string") visit(item.text);
    if (item.content !== undefined) visit(item.content);
    if (item.children !== undefined) visit(item.children);
    if (item.rows !== undefined) visit(item.rows);
    if (item.cells !== undefined) visit(item.cells);
  };

  visit(body.blocks);
  return fragments.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function extractKnowledgeAssetIds(value: unknown) {
  const ids = new Set<string>();
  const serialized = JSON.stringify(value);
  const pattern = /\/api\/v1\/knowledge\/assets\/([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})/gi;
  for (const match of serialized.matchAll(pattern)) ids.add(match[1].toLowerCase());

  const visit = (item: unknown) => {
    if (Array.isArray(item)) {
      for (const child of item) visit(child);
      return;
    }
    if (!isRecord(item)) return;
    if (
      item.type === "customEmoji" &&
      isRecord(item.props) &&
      typeof item.props.assetId === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        item.props.assetId,
      )
    ) {
      ids.add(item.props.assetId.toLowerCase());
    }
    for (const child of Object.values(item)) visit(child);
  };
  visit(value);
  return ids;
}

export function collectionToTableBody(
  schema: Record<string, unknown>,
  records: Array<{ title: string; values: Record<string, unknown> }>,
): KnowledgePageBodyV1 {
  const columns = [
    "제목",
    ...Object.keys(schema).filter(
      (key) => !key.startsWith("notion") && key !== "migratedDocumentId",
    ),
  ];
  const rows = [
    { cells: columns },
    ...records.map((record) => ({
      cells: [record.title, ...columns.slice(1).map((column) => formatCell(record.values[column]))],
    })),
  ];
  return {
    version: KNOWLEDGE_BODY_VERSION,
    blocks: [
      {
        type: "table",
        content: {
          type: "tableContent",
          headerRows: 1,
          rows,
        },
      },
    ],
  };
}

function convertLegacyBlock(value: unknown): KnowledgeBlock[] {
  if (!isRecord(value)) return [];
  const block = value as LegacyNotionBlock;
  const type = block.type ?? "paragraph";
  const children = Array.isArray(block.children)
    ? block.children.flatMap((child) => convertLegacyBlock(child))
    : [];
  const base = {
    ...(typeof block.id === "string" ? { id: block.id } : {}),
    ...(children.length > 0 ? { children } : {}),
  };
  const content = block.text ? block.text : [];

  if (["paragraph", "heading", "bulletListItem", "numberedListItem", "checkListItem", "toggleListItem", "quote", "codeBlock", "divider", "table"].includes(type)) {
    return [{ ...base, type, content }];
  }
  if (type === "heading_1" || type === "heading_2" || type === "heading_3") {
    return [{ ...base, type: "heading", props: { level: Number(type.at(-1)) }, content }];
  }
  if (type === "bulleted_list_item") return [{ ...base, type: "bulletListItem", content }];
  if (type === "numbered_list_item") return [{ ...base, type: "numberedListItem", content }];
  if (type === "to_do") {
    return [{ ...base, type: "checkListItem", props: { checked: Boolean(block.checked) }, content }];
  }
  if (type === "toggle") return [{ ...base, type: "toggleListItem", content }];
  if (type === "code") return [{ ...base, type: "codeBlock", content }];
  if (type === "divider") return [{ ...base, type: "divider" }];
  if (type === "image" || type === "file" || type === "video" || type === "audio" || type === "pdf") {
    const attachment = block.attachment;
    if (attachment?.url) {
      return [{
        ...base,
        type: type === "image" ? "image" : "file",
        props: { url: attachment.url, name: attachment.name ?? "첨부파일" },
      }];
    }
  }
  if (["bookmark", "embed", "link_preview"].includes(type) && block.url) {
    return [{ ...base, type: "paragraph", content: block.url }];
  }
  return [{ ...base, type: "paragraph", content: block.text ?? block.url ?? "" }];
}

function formatCell(value: unknown) {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
