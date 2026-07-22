export function knowledgeDocumentHref(document: { id: string; gameId: string | null }) {
  return document.gameId
    ? `/games/${document.gameId}/pages/${document.id}`
    : `/knowledge/pages/${document.id}`;
}
