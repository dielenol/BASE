const RICH_TEXT_HTML_PATTERN = /<(?:h[1-6]|p|div|br|strong|b|em|i|s|del|ul|ol|li|blockquote|pre|code|hr)\b/i;

export function hasRichTextHtml(html: string) {
  return RICH_TEXT_HTML_PATTERN.test(html);
}

export function htmlToMarkdown(html: string) {
  const document = new DOMParser().parseFromString(html, "text/html");
  return convertChildren(document.body)
    .replaceAll("\u00a0", " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function convertChildren(element: Element) {
  return [...element.childNodes].map(convertNode).join("");
}

function convertNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return (node.textContent ?? "").replace(/\s+/g, " ");
  }
  if (!(node instanceof Element)) return "";

  const tagName = node.tagName.toLowerCase();
  if (tagName === "br") return "\n";
  if (tagName === "hr") return "\n\n---\n\n";
  if (tagName === "img") return node.getAttribute("alt") ?? "";
  if (tagName === "pre") {
    const code = (node.textContent ?? "").replace(/^\n|\n$/g, "");
    return `\n\n\`\`\`\n${code}\n\`\`\`\n\n`;
  }
  if (tagName === "ul" || tagName === "ol") {
    return `\n\n${convertList(node, tagName === "ol")}\n\n`;
  }

  const content = convertChildren(node);
  if (/^h[1-6]$/.test(tagName)) {
    const level = Math.min(Number(tagName.slice(1)), 3);
    return `\n\n${"#".repeat(level)} ${content.trim()}\n\n`;
  }
  if (["p", "div", "section", "article"].includes(tagName)) {
    return content.trim() ? `\n\n${content.trim()}\n\n` : "";
  }
  if (tagName === "blockquote") {
    const quote = content.trim().split("\n").map((line) => `> ${line}`).join("\n");
    return `\n\n${quote}\n\n`;
  }
  if (tagName === "strong" || tagName === "b") return wrapInline(content, "**");
  if (tagName === "em" || tagName === "i") return wrapInline(content, "*");
  if (tagName === "del" || tagName === "s") return wrapInline(content, "~~");
  if (tagName === "code") return wrapInline(content, "`");
  if (tagName === "span") return applyInlineStyles(content, node.getAttribute("style") ?? "");
  return content;
}

function convertList(list: Element, ordered: boolean) {
  return [...list.children]
    .filter((child) => child.tagName.toLowerCase() === "li")
    .map((item, index) => {
      const content = convertChildren(item)
        .trim()
        .replace(/\n{2,}/g, "\n")
        .replace(/\n/g, "\n  ");
      return `${ordered ? `${index + 1}.` : "-"} ${content}`;
    })
    .join("\n");
}

function applyInlineStyles(content: string, style: string) {
  let result = content;
  const normalizedStyle = style.toLowerCase();
  if (/font-weight\s*:\s*(?:bold|[6-9]00)/.test(normalizedStyle)) result = wrapInline(result, "**");
  if (/font-style\s*:\s*italic/.test(normalizedStyle)) result = wrapInline(result, "*");
  if (/text-decoration[^;]*line-through/.test(normalizedStyle)) result = wrapInline(result, "~~");
  return result;
}

function wrapInline(content: string, marker: string) {
  const leadingWhitespace = content.match(/^\s*/)?.[0] ?? "";
  const trailingWhitespace = content.match(/\s*$/)?.[0] ?? "";
  const text = content.trim();
  return text ? `${leadingWhitespace}${marker}${text}${marker}${trailingWhitespace}` : content;
}
