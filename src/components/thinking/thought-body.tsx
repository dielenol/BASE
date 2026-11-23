"use client";

import { ko } from "@blocknote/core/locales";
import { useCreateBlockNote } from "@blocknote/react";
import { BlockNoteView } from "@blocknote/shadcn";
import { useTheme } from "next-themes";

import { knowledgeEditorSchema } from "@/components/knowledge-custom-emoji";
import type { KnowledgePageBodyV1 } from "@/modules/knowledge/domain";

export function ThoughtBody({ body }: { body: KnowledgePageBodyV1 }) {
  const { resolvedTheme } = useTheme();
  const editor = useCreateBlockNote({
    schema: knowledgeEditorSchema,
    dictionary: ko,
    initialContent: body.blocks as (typeof knowledgeEditorSchema.PartialBlock)[],
    defaultStyles: false,
    domAttributes: { editor: { "aria-label": "생각 원문" } },
    links: { HTMLAttributes: { rel: "noopener noreferrer" } },
  });
  return (
    <div className="knowledge-editor min-w-0 overflow-x-auto [&_.bn-editor]:min-h-0! [&_.bn-editor]:cursor-auto! [&_.bn-editor]:text-[0.95rem] [&_.bn-inline-content]:wrap-anywhere">
      <BlockNoteView
        editor={editor}
        theme={resolvedTheme === "dark" ? "dark" : "light"}
        editable={false}
        emojiPicker={false}
        formattingToolbar={false}
        sideMenu={false}
        slashMenu={false}
        linkToolbar={false}
        tableHandles={false}
        filePanel={false}
      />
    </div>
  );
}
