import { CheckSquare2, ExternalLink, FileDown, Square } from "lucide-react";
import Image from "next/image";

type KnowledgeBlock = {
  id?: string;
  type?: string;
  text?: string;
  checked?: boolean;
  url?: string;
  attachment?: { url?: string; name?: string; contentType?: string };
  children?: KnowledgeBlock[];
};

export function KnowledgeDocumentBody({ body }: { body: Record<string, unknown> }) {
  const blocks = Array.isArray(body.blocks) ? (body.blocks as KnowledgeBlock[]) : [];
  if (blocks.length === 0) {
    return <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">표시할 본문 블록이 없습니다.</p>;
  }
  return <div className="space-y-3">{blocks.map((block, index) => <KnowledgeBlockView key={block.id ?? index} block={block} />)}</div>;
}

function KnowledgeBlockView({ block }: { block: KnowledgeBlock }) {
  const type = block.type ?? "paragraph";
  const text = block.text?.trim();
  let content: React.ReactNode;
  if (type === "divider") content = <hr className="my-6" />;
  else if (type === "heading_1") content = <h2 className="pt-5 text-2xl font-semibold tracking-tight">{text}</h2>;
  else if (type === "heading_2") content = <h3 className="pt-4 text-xl font-semibold tracking-tight">{text}</h3>;
  else if (type === "heading_3") content = <h4 className="pt-3 text-lg font-semibold">{text}</h4>;
  else if (type === "bulleted_list_item") content = <p className="flex gap-2 leading-7"><span aria-hidden>•</span><span>{text}</span></p>;
  else if (type === "numbered_list_item") content = <p className="flex gap-2 leading-7"><span aria-hidden>–</span><span>{text}</span></p>;
  else if (type === "to_do") content = <p className="flex items-start gap-2 leading-7">{block.checked ? <CheckSquare2 className="mt-1 size-4 text-emerald-600" /> : <Square className="mt-1 size-4 text-muted-foreground" />}<span className={block.checked ? "text-muted-foreground line-through" : ""}>{text}</span></p>;
  else if (type === "quote") content = <blockquote className="border-l-2 pl-4 italic text-muted-foreground">{text}</blockquote>;
  else if (type === "code") content = <pre className="overflow-x-auto rounded-xl bg-muted p-4 text-xs"><code>{text}</code></pre>;
  else if (block.url) content = <a className="inline-flex items-center gap-1 text-sm text-violet-700 underline underline-offset-4 dark:text-violet-300" href={block.url} target="_blank" rel="noreferrer">{text || block.url}<ExternalLink className="size-3.5" /></a>;
  else content = text ? <p className="whitespace-pre-wrap leading-7">{text}</p> : null;

  const attachment = block.attachment?.url ? (
    type === "image" ? (
      <a href={block.attachment.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl border bg-muted/30">
        <Image src={block.attachment.url} alt={block.attachment.name || "가져온 이미지"} width={1_200} height={800} unoptimized className="h-auto max-h-[720px] w-full object-contain" />
      </a>
    ) : (
      <a href={block.attachment.url} className="flex items-center gap-2 rounded-lg border p-3 text-sm" target="_blank" rel="noreferrer"><FileDown className="size-4" />{block.attachment.name || "첨부파일"}</a>
    )
  ) : null;

  return <div>{content}{attachment}{block.children && block.children.length > 0 && <div className="mt-2 space-y-2 border-l pl-5">{block.children.map((child, index) => <KnowledgeBlockView key={child.id ?? index} block={child} />)}</div>}</div>;
}
