import { notFound, redirect } from "next/navigation";

import { requirePageUser } from "@/modules/auth/page";
import { getKnowledgeGame } from "@/modules/knowledge/repository";

export default async function LegacyKnowledgeGamePage({ params }: PageProps<"/knowledge/games/[gameId]">) {
  const user = await requirePageUser();
  const { gameId } = await params;
  const game = await getKnowledgeGame(user.id, gameId);
  if (!game) notFound();
  redirect(`/games/${game.id}`);
}
