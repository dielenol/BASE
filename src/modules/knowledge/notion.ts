import "server-only";

import { Client, isFullBlock, isFullPage } from "@notionhq/client";

import { requireEnv } from "@/lib/env";

const NOTION_VERSION = "2026-03-11";

type NormalizedBlock = {
  id: string;
  type: string;
  text?: string;
  checked?: boolean;
  url?: string;
  attachment?: { url: string; name: string; contentType?: string };
  children?: NormalizedBlock[];
};

type CollectionPreview = {
  sourceId: string;
  name: string;
  schema: Record<string, string>;
  records: Array<{ sourceId: string; title: string; values: Record<string, unknown> }>;
};

export type NotionPreview = {
  sourcePageId: string;
  sourceUrl: string;
  title: string;
  sourceUpdatedAt?: string;
  blocks: NormalizedBlock[];
  plainText: string;
  collections: CollectionPreview[];
  attachments: Array<{ url: string; name: string; contentType?: string }>;
  counts: { blocks: number; collections: number; records: number; attachments: number };
  notionVersion: string;
};

export function parseNotionPageId(urlValue: string) {
  const url = new URL(urlValue);
  if (!/(^|\.)notion\.(so|site)$/.test(url.hostname) && url.hostname !== "app.notion.com") {
    throw new Error("Notion page URL is required.");
  }
  const matches = url.pathname.match(/[a-f0-9]{32}/gi);
  if (!matches?.length) throw new Error("Unable to find a Notion page ID in the URL.");
  const raw = matches.at(-1)!;
  return `${raw.slice(0, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}-${raw.slice(16, 20)}-${raw.slice(20)}`;
}

export async function previewNotionPage(sourceUrl: string): Promise<NotionPreview> {
  const pageId = parseNotionPageId(sourceUrl);
  const notion = new Client({ auth: requireEnv("NOTION_TOKEN"), notionVersion: NOTION_VERSION });
  const page = await notion.pages.retrieve({ page_id: pageId });
  if (!isFullPage(page)) throw new Error("Notion returned a partial page.");

  const collections: CollectionPreview[] = [];
  const blocks = await readBlocks(notion, pageId, collections, 0);
  const attachments = collectAttachments(blocks);
  const plainText = collectText(blocks).join("\n").trim();

  return {
    sourcePageId: page.id,
    sourceUrl,
    title: getPageTitle(page.properties) || "Notion 문서",
    sourceUpdatedAt: page.last_edited_time,
    blocks,
    plainText,
    collections,
    attachments,
    counts: {
      blocks: countBlocks(blocks),
      collections: collections.length,
      records: collections.reduce((sum, collection) => sum + collection.records.length, 0),
      attachments: attachments.length,
    },
    notionVersion: NOTION_VERSION,
  };
}

async function readBlocks(
  notion: Client,
  blockId: string,
  collections: CollectionPreview[],
  depth: number,
): Promise<NormalizedBlock[]> {
  if (depth > 8) return [];
  const blocks = [];
  let cursor: string | undefined;
  do {
    const page = await notion.blocks.children.list({
      block_id: blockId,
      page_size: 100,
      ...(cursor ? { start_cursor: cursor } : {}),
    });
    blocks.push(...page.results);
    cursor = page.has_more ? (page.next_cursor ?? undefined) : undefined;
  } while (cursor);

  const normalized: NormalizedBlock[] = [];
  for (const block of blocks) {
    if (!isFullBlock(block)) continue;
    if (block.type === "child_database") {
      collections.push(...(await readDatabase(notion, block.id, block.child_database.title)));
      normalized.push({ id: block.id, type: block.type, text: block.child_database.title });
      continue;
    }

    const value = normalizeBlock(block as unknown as Record<string, unknown>);
    if (block.has_children) {
      value.children = await readBlocks(notion, block.id, collections, depth + 1);
    }
    normalized.push(value);
  }
  return normalized;
}

async function readDatabase(notion: Client, databaseId: string, fallbackName: string) {
  const database = await notion.databases.retrieve({ database_id: databaseId });
  const references = "data_sources" in database ? database.data_sources : [];
  const previews: CollectionPreview[] = [];
  for (const reference of references) {
    const source = await notion.dataSources.retrieve({ data_source_id: reference.id });
    if (!("properties" in source)) continue;
    const schema = Object.fromEntries(
      Object.entries(source.properties).map(([name, property]) => [name, property.type]),
    );
    const records = [];
    let cursor: string | undefined;
    do {
      const page = await notion.dataSources.query({
        data_source_id: reference.id,
        page_size: 100,
        ...(cursor ? { start_cursor: cursor } : {}),
      });
      for (const result of page.results) {
        if (!isFullPage(result)) continue;
        const values = Object.fromEntries(
          Object.entries(result.properties).map(([name, property]) => [name, normalizeProperty(property)]),
        );
        records.push({
          sourceId: result.id,
          title: getPageTitle(result.properties) || "제목 없음",
          values,
        });
      }
      cursor = page.has_more ? (page.next_cursor ?? undefined) : undefined;
    } while (cursor);
    previews.push({
      sourceId: reference.id,
      name: reference.name || fallbackName,
      schema,
      records,
    });
  }
  return previews;
}

function normalizeBlock(block: Record<string, unknown>): NormalizedBlock {
  const id = String(block.id);
  const type = String(block.type);
  const payload = block[type] as Record<string, unknown> | undefined;
  const value: NormalizedBlock = { id, type };
  const richText = payload?.rich_text;
  if (Array.isArray(richText)) value.text = richTextPlain(richText);
  if (type === "to_do" && payload) value.checked = Boolean(payload.checked);
  if (["bookmark", "embed", "link_preview"].includes(type) && typeof payload?.url === "string") {
    value.url = payload.url;
  }
  if (["image", "file", "video", "audio", "pdf"].includes(type) && payload) {
    const file = getNotionFile(payload);
    if (file) value.attachment = file;
  }
  if (type === "table_row" && Array.isArray(payload?.cells)) {
    value.text = payload.cells.map((cell) => (Array.isArray(cell) ? richTextPlain(cell) : "")).join(" | ");
  }
  return value;
}

function getNotionFile(payload: Record<string, unknown>) {
  const type = payload.type;
  if (type !== "file") return null;
  const file = payload.file as { url?: unknown } | undefined;
  if (typeof file?.url !== "string") return null;
  const caption = Array.isArray(payload.caption) ? richTextPlain(payload.caption) : "";
  return {
    url: file.url,
    name: caption || new URL(file.url).pathname.split("/").at(-1) || "attachment",
  };
}

function normalizeProperty(property: unknown): unknown {
  if (!property || typeof property !== "object") return null;
  const value = property as Record<string, unknown>;
  const type = String(value.type ?? "unknown");
  const payload = value[type];
  if (type === "title" || type === "rich_text") return Array.isArray(payload) ? richTextPlain(payload) : "";
  if (type === "number" || type === "checkbox" || type === "url" || type === "email" || type === "phone_number") return payload ?? null;
  if (type === "select" || type === "status") return (payload as { name?: unknown } | null)?.name ?? null;
  if (type === "multi_select" && Array.isArray(payload)) return payload.map((item) => (item as { name?: unknown }).name).filter(Boolean);
  if (type === "date") return payload;
  if (type === "relation" && Array.isArray(payload)) return payload.map((item) => (item as { id?: unknown }).id).filter(Boolean);
  if (type === "files" && Array.isArray(payload)) {
    return payload.map((item) => {
      const file = item as Record<string, unknown>;
      return { name: file.name, type: file.type };
    });
  }
  if (["formula", "rollup", "created_time", "last_edited_time", "created_by", "last_edited_by"].includes(type)) return payload ?? null;
  return payload ?? null;
}

function getPageTitle(properties: Record<string, unknown>) {
  for (const property of Object.values(properties)) {
    if (property && typeof property === "object" && (property as { type?: string }).type === "title") {
      const title = (property as { title?: unknown }).title;
      if (Array.isArray(title)) return richTextPlain(title);
    }
  }
  return "";
}

function richTextPlain(items: unknown[]) {
  return items
    .map((item) =>
      item && typeof item === "object" && typeof (item as { plain_text?: unknown }).plain_text === "string"
        ? (item as { plain_text: string }).plain_text
        : "",
    )
    .join("");
}

function collectText(blocks: NormalizedBlock[]): string[] {
  return blocks.flatMap((block) => [block.text ?? "", ...collectText(block.children ?? [])]).filter(Boolean);
}

function collectAttachments(blocks: NormalizedBlock[]): NonNullable<NormalizedBlock["attachment"]>[] {
  return blocks.flatMap((block) => [
    ...(block.attachment ? [block.attachment] : []),
    ...collectAttachments(block.children ?? []),
  ]);
}

function countBlocks(blocks: NormalizedBlock[]): number {
  return blocks.reduce((sum, block) => sum + 1 + countBlocks(block.children ?? []), 0);
}
