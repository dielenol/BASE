import type { KnowledgeBlock, KnowledgePageBodyV1 } from "@/modules/knowledge/domain";

/** Conservative conversion: formatting is structural; URLs/HTML remain inert text. */
export function agentMarkdownBody(markdown: string): KnowledgePageBodyV1 {
  const blocks: KnowledgeBlock[] = [];
  let code: string[] | null = null;
  for (const line of markdown.replace(/\r\n?/g, "\n").split("\n")) {
    if (/^\s*```/.test(line)) {
      if (code) { blocks.push({ type: "codeBlock", content: code.join("\n") }); code = null; }
      else code = [];
      continue;
    }
    if (code) { code.push(line); continue; }
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    const bullet = /^\s*[-*+]\s+(.+)$/.exec(line);
    const numbered = /^\s*\d+\.\s+(.+)$/.exec(line);
    const quote = /^>\s?(.*)$/.exec(line);
    if (heading) blocks.push({ type: "heading", props: { level: heading[1].length }, content: heading[2] });
    else if (bullet) blocks.push({ type: "bulletListItem", content: bullet[1] });
    else if (numbered) blocks.push({ type: "numberedListItem", content: numbered[1] });
    else if (quote) blocks.push({ type: "quote", content: quote[1] });
    else blocks.push({ type: "paragraph", content: line });
  }
  if (code) blocks.push({ type: "codeBlock", content: code.join("\n") });
  return { version: 1, blocks: blocks.length ? blocks : [{ type: "paragraph", content: [] }] };
}
