import { Fragment } from "react";

import { cn } from "@/lib/utils";

type MarkdownContentProps = {
  source: string;
  compact?: boolean;
  expanded?: boolean;
  label?: string;
};

export function MarkdownContent({ source, compact = false, expanded = false, label = "메모 미리보기" }: MarkdownContentProps) {
  const blocks = parseMarkdownBlocks(source);
  return (
    <div
      className={cn(
        compact
          ? cn("space-y-1 text-xs leading-5 text-muted-foreground", !expanded && "max-h-[3.75rem] overflow-hidden")
          : "min-h-36 space-y-3 px-3 py-2.5 text-sm leading-6",
      )}
      role={compact ? "note" : "region"}
      aria-label={label}
    >
      {blocks.length === 0 ? (
        <p className="text-muted-foreground">작성된 메모가 없습니다.</p>
      ) : blocks.map((block, index) => {
        const key = `${block.kind}-${index}`;
        if (block.kind === "heading") {
          if (compact) return <p key={key} className="font-semibold text-foreground/80">{renderInlineMarkdown(block.text)}</p>;
          const Heading = block.level === 1 ? "h2" : block.level === 2 ? "h3" : "h4";
          return <Heading key={key} className={block.level === 1 ? "text-lg font-semibold" : "font-semibold"}>{renderInlineMarkdown(block.text)}</Heading>;
        }
        if (block.kind === "unordered-list") {
          return <ul key={key} className={cn("list-disc", compact ? "space-y-0 pl-4" : "space-y-1 pl-5")}>{block.items.map((item, itemIndex) => <li key={itemIndex}>{renderInlineMarkdown(item)}</li>)}</ul>;
        }
        if (block.kind === "ordered-list") {
          return <ol key={key} className={cn("list-decimal", compact ? "space-y-0 pl-4" : "space-y-1 pl-5")}>{block.items.map((item, itemIndex) => <li key={itemIndex}>{renderInlineMarkdown(item)}</li>)}</ol>;
        }
        if (block.kind === "quote") {
          return <blockquote key={key} className="whitespace-pre-line border-l-2 border-primary/50 pl-3 text-muted-foreground">{renderInlineMarkdown(block.text)}</blockquote>;
        }
        if (block.kind === "divider") return <hr key={key} className={compact ? "my-1" : "my-4"} />;
        return <p key={key} className="whitespace-pre-line">{renderInlineMarkdown(block.text)}</p>;
      })}
    </div>
  );
}

type MarkdownBlock =
  | { kind: "heading"; level: number; text: string }
  | { kind: "unordered-list"; items: string[] }
  | { kind: "ordered-list"; items: string[] }
  | { kind: "quote"; text: string }
  | { kind: "divider" }
  | { kind: "paragraph"; text: string };

function parseMarkdownBlocks(source: string): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  const lines = source.replaceAll("\r\n", "\n").split("\n");
  let paragraph: string[] = [];

  function flushParagraph() {
    if (paragraph.length === 0) return;
    blocks.push({ kind: "paragraph", text: paragraph.join("\n") });
    paragraph = [];
  }

  for (let index = 0; index < lines.length;) {
    const line = lines[index];
    if (!line.trim()) {
      flushParagraph();
      index += 1;
      continue;
    }
    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      flushParagraph();
      blocks.push({ kind: "heading", level: heading[1].length, text: heading[2] });
      index += 1;
      continue;
    }
    if (/^\s*(---|___|\*\*\*)\s*$/.test(line)) {
      flushParagraph();
      blocks.push({ kind: "divider" });
      index += 1;
      continue;
    }
    if (/^\s*[-*+]\s+/.test(line)) {
      flushParagraph();
      const items: string[] = [];
      while (index < lines.length && /^\s*[-*+]\s+/.test(lines[index])) {
        items.push(lines[index].replace(/^\s*[-*+]\s+/, ""));
        index += 1;
      }
      blocks.push({ kind: "unordered-list", items });
      continue;
    }
    if (/^\s*\d+\.\s+/.test(line)) {
      flushParagraph();
      const items: string[] = [];
      while (index < lines.length && /^\s*\d+\.\s+/.test(lines[index])) {
        items.push(lines[index].replace(/^\s*\d+\.\s+/, ""));
        index += 1;
      }
      blocks.push({ kind: "ordered-list", items });
      continue;
    }
    if (/^\s*>\s?/.test(line)) {
      flushParagraph();
      const quote: string[] = [];
      while (index < lines.length && /^\s*>\s?/.test(lines[index])) {
        quote.push(lines[index].replace(/^\s*>\s?/, ""));
        index += 1;
      }
      blocks.push({ kind: "quote", text: quote.join("\n") });
      continue;
    }
    paragraph.push(line);
    index += 1;
  }
  flushParagraph();
  return blocks;
}

function renderInlineMarkdown(text: string) {
  const parts = text.split(/(\[[^\]\n]+\]\([^\s)]+\)|\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|_[^_\n]+_|~~[^~\n]+~~|`[^`\n]+`)/g);
  return parts.map((part, index) => {
    const link = /^\[([^\]\n]+)\]\(([^\s)]+)\)$/.exec(part);
    if (link && isSafeMarkdownHref(link[2])) {
      return <a key={index} href={link[2]} className="font-medium text-primary underline underline-offset-4" rel="noreferrer">{link[1]}</a>;
    }
    if ((part.startsWith("**") && part.endsWith("**")) || (part.startsWith("__") && part.endsWith("__"))) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    if ((part.startsWith("*") && part.endsWith("*")) || (part.startsWith("_") && part.endsWith("_"))) {
      return <em key={index}>{part.slice(1, -1)}</em>;
    }
    if (part.startsWith("~~") && part.endsWith("~~")) return <del key={index}>{part.slice(2, -2)}</del>;
    if (part.startsWith("`") && part.endsWith("`")) return <code key={index} className="rounded bg-muted px-1 py-0.5 text-xs">{part.slice(1, -1)}</code>;
    return <Fragment key={index}>{part}</Fragment>;
  });
}

export function isSafeMarkdownHref(href: string) {
  if (/[\\\u0000-\u0020]/.test(href)) return false;
  if (href.startsWith("/") && !href.startsWith("//")) return true;
  try { return ["https:", "http:"].includes(new URL(href).protocol); }
  catch { return false; }
}
