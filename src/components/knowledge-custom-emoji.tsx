"use client";

import {
  BlockNoteSchema,
  defaultInlineContentSpecs,
} from "@blocknote/core";
import {
  createReactInlineContentSpec,
  type DefaultReactGridSuggestionItem,
} from "@blocknote/react";

export type KnowledgeCustomEmoji = {
  id: string;
  name: string;
  assetId: string;
};

const CustomEmoji = createReactInlineContentSpec(
  {
    type: "customEmoji",
    propSchema: {
      name: { default: "" },
      assetId: { default: "" },
    },
    content: "none",
  } as const,
  {
    render: ({ inlineContent }) => (
      <CustomEmojiImage
        name={inlineContent.props.name}
        assetId={inlineContent.props.assetId}
      />
    ),
    toExternalHTML: ({ inlineContent }) => (
      <CustomEmojiImage
        name={inlineContent.props.name}
        assetId={inlineContent.props.assetId}
      />
    ),
    parse: (element) => {
      const name = element.getAttribute("data-custom-emoji-name");
      const assetId = element.getAttribute("data-custom-emoji-asset-id");
      return name && assetId ? { name, assetId } : undefined;
    },
  },
);

export const knowledgeEditorSchema = BlockNoteSchema.create({
  inlineContentSpecs: {
    ...defaultInlineContentSpecs,
    customEmoji: CustomEmoji,
  },
});

export function getCustomEmojiPickerItems(
  editor: typeof knowledgeEditorSchema.BlockNoteEditor,
  emojis: KnowledgeCustomEmoji[],
  query: string,
): DefaultReactGridSuggestionItem[] {
  const normalizedQuery = query.trim().toLocaleLowerCase("ko-KR");
  return emojis
    .filter((emoji) => emoji.name.includes(normalizedQuery))
    .map((emoji) => ({
      id: emoji.name,
      icon: (
        <CustomEmojiImage
          name={emoji.name}
          assetId={emoji.assetId}
          className="size-5"
        />
      ),
      onItemClick: () => {
        editor.insertInlineContent([
          {
            type: "customEmoji",
            props: {
              name: emoji.name,
              assetId: emoji.assetId,
            },
          },
        ]);
      },
    }));
}

function CustomEmojiImage({
  name,
  assetId,
  className = "size-[1.25em]",
}: {
  name: string;
  assetId: string;
  className?: string;
}) {
  return (
    <span
      data-custom-emoji-name={name}
      data-custom-emoji-asset-id={assetId}
      title={`:${name}:`}
      className="mx-[0.05em] inline-flex align-[-0.2em]"
      contentEditable={false}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- private authenticated asset route */}
      <img
        src={`/api/v1/knowledge/assets/${assetId}`}
        alt={`:${name}:`}
        className={`inline-block shrink-0 object-contain ${className}`}
        draggable={false}
      />
    </span>
  );
}
