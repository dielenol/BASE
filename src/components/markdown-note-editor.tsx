"use client";

import { Bold, Eye, Heading2, List, Minus, Pencil, TextQuote } from "lucide-react";
import { Fragment, useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

type MarkdownNoteEditorProps = {
  id: string;
  name: string;
  defaultValue: string;
  maxLength: number;
};

export function MarkdownNoteEditor({
  id,
  name,
  defaultValue,
  maxLength,
}: MarkdownNoteEditorProps) {
  const [value, setValue] = useState(defaultValue);
  const [preview, setPreview] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  function updateValue(nextValue: string, selectionStart: number, selectionEnd: number) {
    if (nextValue.length > maxLength) return;
    setValue(nextValue);
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(selectionStart, selectionEnd);
    });
  }

  function wrapSelection(marker: string) {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const { selectionStart, selectionEnd } = textarea;
    const selected = value.slice(selectionStart, selectionEnd);
    const nextValue = `${value.slice(0, selectionStart)}${marker}${selected}${marker}${value.slice(selectionEnd)}`;
    const nextStart = selectionStart + marker.length;
    updateValue(nextValue, nextStart, nextStart + selected.length);
  }

  function prefixSelectedLines(prefix: string) {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const lineStart = value.lastIndexOf("\n", Math.max(0, textarea.selectionStart - 1)) + 1;
    const nextLineBreak = value.indexOf("\n", textarea.selectionEnd);
    const lineEnd = nextLineBreak === -1 ? value.length : nextLineBreak;
    const selectedLines = value.slice(lineStart, lineEnd).split("\n");
    const removePrefix = selectedLines.every((line) => line.startsWith(prefix));
    const transformed = selectedLines
      .map((line) => removePrefix ? line.slice(prefix.length) : `${prefix}${line}`)
      .join("\n");
    const nextValue = `${value.slice(0, lineStart)}${transformed}${value.slice(lineEnd)}`;
    updateValue(nextValue, lineStart, lineStart + transformed.length);
  }

  function insertDivider() {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const marker = `${textarea.selectionStart > 0 ? "\n\n" : ""}---\n\n`;
    const nextValue = `${value.slice(0, textarea.selectionStart)}${marker}${value.slice(textarea.selectionEnd)}`;
    const nextPosition = textarea.selectionStart + marker.length;
    updateValue(nextValue, nextPosition, nextPosition);
  }

  return (
    <div className="overflow-hidden rounded-lg border border-input bg-transparent dark:bg-input/30">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-2 py-1.5">
        <div className="flex items-center gap-0.5" role="toolbar" aria-label="메모 서식">
          <FormatButton label="굵게" onClick={() => wrapSelection("**")} disabled={preview}><Bold /></FormatButton>
          <FormatButton label="소제목" onClick={() => prefixSelectedLines("## ")} disabled={preview}><Heading2 /></FormatButton>
          <FormatButton label="목록" onClick={() => prefixSelectedLines("- ")} disabled={preview}><List /></FormatButton>
          <FormatButton label="인용" onClick={() => prefixSelectedLines("> ")} disabled={preview}><TextQuote /></FormatButton>
          <FormatButton label="구분선" onClick={insertDivider} disabled={preview}><Minus /></FormatButton>
        </div>
        <div className="flex items-center rounded-md bg-muted p-0.5" aria-label="메모 보기 모드">
          <Button type="button" size="xs" variant={preview ? "ghost" : "secondary"} onClick={() => setPreview(false)} aria-pressed={!preview}><Pencil />편집</Button>
          <Button type="button" size="xs" variant={preview ? "secondary" : "ghost"} onClick={() => setPreview(true)} aria-pressed={preview}><Eye />미리보기</Button>
        </div>
      </div>
      <Textarea
        ref={textareaRef}
        id={id}
        name={name}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        maxLength={maxLength}
        className={cn("min-h-36 resize-y rounded-none border-0 bg-transparent text-sm leading-6 shadow-none focus-visible:ring-0 dark:bg-transparent", preview && "hidden")}
      />
      {preview && <MarkdownPreview source={value} />}
      <p className="border-t px-2.5 py-1.5 text-[11px] text-muted-foreground">텍스트를 선택해 강조하거나, 소제목·목록·인용·구분선으로 내용을 나눌 수 있습니다.</p>
    </div>
  );
}

function FormatButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled: boolean; children: ReactNode }) {
  return <Button type="button" size="icon-xs" variant="ghost" aria-label={label} title={label} onClick={onClick} disabled={disabled}>{children}</Button>;
}

function MarkdownPreview({ source }: { source: string }) {
  const blocks = parseMarkdownBlocks(source);
  return (
    <div className="min-h-36 space-y-3 px-3 py-2.5 text-sm leading-6" role="region" aria-label="메모 미리보기">
      {blocks.length === 0 ? (
        <p className="text-muted-foreground">작성된 메모가 없습니다.</p>
      ) : blocks.map((block, index) => {
        const key = `${block.kind}-${index}`;
        if (block.kind === "heading") {
          const Heading = block.level === 1 ? "h2" : block.level === 2 ? "h3" : "h4";
          return <Heading key={key} className={block.level === 1 ? "text-lg font-semibold" : "font-semibold"}>{renderInlineMarkdown(block.text)}</Heading>;
        }
        if (block.kind === "unordered-list") {
          return <ul key={key} className="list-disc space-y-1 pl-5">{block.items.map((item, itemIndex) => <li key={itemIndex}>{renderInlineMarkdown(item)}</li>)}</ul>;
        }
        if (block.kind === "ordered-list") {
          return <ol key={key} className="list-decimal space-y-1 pl-5">{block.items.map((item, itemIndex) => <li key={itemIndex}>{renderInlineMarkdown(item)}</li>)}</ol>;
        }
        if (block.kind === "quote") {
          return <blockquote key={key} className="whitespace-pre-line border-l-2 border-primary/50 pl-3 text-muted-foreground">{renderInlineMarkdown(block.text)}</blockquote>;
        }
        if (block.kind === "divider") return <hr key={key} className="my-4" />;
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
  const parts = text.split(/(\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|_[^_\n]+_|~~[^~\n]+~~|`[^`\n]+`)/g);
  return parts.map((part, index) => {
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
