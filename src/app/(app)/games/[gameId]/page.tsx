import { notFound, redirect } from "next/navigation";

import { requirePageUser } from "@/modules/auth/page";
import { getGameHomeDocument } from "@/modules/knowledge/repository";

export default async function GameHomePage({ params }: PageProps<"/games/[gameId]">) {
  const user = await requirePageUser();
  const { gameId } = await params;
  const home = await getGameHomeDocument(user.id, gameId);
  if (!home) notFound();
  redirect(`/games/${gameId}/pages/${home.id}`);
}
