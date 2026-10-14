"use client";

import { Bold, Eye, Heading2, List, Minus, Pencil, TextQuote } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";

import { MarkdownContent } from "@/components/markdown-content";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { hasRichTextHtml, htmlToMarkdown } from "@/lib/html-to-markdown";
import { cn } from "@/lib/utils";

type MarkdownNoteEditorProps = {
  id: string;
  name: string;
  defaultValue: string;
  maxLength: number;
  value?: string;
  onValueChange?: (value: string) => void;
};

export function MarkdownNoteEditor({
  id,
  name,
  defaultValue,
  maxLength,
  value: controlledValue,
  onValueChange,
}: MarkdownNoteEditorProps) {
  const [localValue, setLocalValue] = useState(defaultValue);
  const value = controlledValue ?? localValue;
  function setValue(nextValue: string) {
    setLocalValue(nextValue);
    onValueChange?.(nextValue);
  }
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

  function pasteRichText(event: React.ClipboardEvent<HTMLTextAreaElement>) {
    const html = event.clipboardData.getData("text/html");
    if (!html || !hasRichTextHtml(html)) return;
    const markdown = htmlToMarkdown(html);
    if (!markdown) return;

    event.preventDefault();
    const textarea = event.currentTarget;
    const before = value.slice(0, textarea.selectionStart);
    const after = value.slice(textarea.selectionEnd);
    const isBlockContent = markdown.includes("\n") || /^(?:#{1,3}\s|[-*]\s|\d+\.\s|>\s|```)/.test(markdown);
    const prefix = isBlockContent && before && !before.endsWith("\n") ? "\n\n" : "";
    const suffix = isBlockContent && after && !after.startsWith("\n") ? "\n\n" : "";
    const insertion = `${prefix}${markdown}${suffix}`;
    const nextValue = `${before}${insertion}${after}`;
    const nextPosition = before.length + insertion.length;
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
        onPaste={pasteRichText}
        maxLength={maxLength}
        className={cn("min-h-36 resize-y rounded-none border-0 bg-transparent text-sm leading-6 shadow-none focus-visible:ring-0 dark:bg-transparent", preview && "hidden")}
      />
      {preview && <MarkdownContent source={value} />}
      <p className="border-t px-2.5 py-1.5 text-[11px] text-muted-foreground">텍스트를 선택해 서식을 넣거나, 서식 있는 내용을 붙여넣으면 마크다운으로 변환됩니다.</p>
    </div>
  );
}

function FormatButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled: boolean; children: ReactNode }) {
  return <Button type="button" size="icon-xs" variant="ghost" aria-label={label} title={label} onClick={onClick} disabled={disabled}>{children}</Button>;
}
