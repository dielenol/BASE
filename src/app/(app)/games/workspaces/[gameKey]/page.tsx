import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { GameWorkspace } from "@/components/game-workspace";
import { requirePageUser } from "@/modules/auth/page";
import { getGameProfile } from "@/modules/game-hub/catalog";
import { MONSTER_HUNTER_CONTROLS, MONSTER_HUNTER_REFERENCES } from "@/modules/game-hub/monster-hunter";
import { getGameRecord, listGameRecordSummaries } from "@/modules/game-hub/repository";

export async function generateMetadata({ params }: { params: Promise<{ gameKey: string }> }): Promise<Metadata> {
  const { gameKey } = await params;
  return { title: getGameProfile(gameKey)?.name ?? "게임 공간" };
}

export default async function GameWorkspacePage({ params, searchParams }: { params: Promise<{ gameKey: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePageUser();
  const { gameKey } = await params;
  const profile = getGameProfile(gameKey);
  if (!profile) notFound();
  const records = await listGameRecordSummaries(user.id, profile.key);
  const query = await searchParams;
  const requested = typeof query.recordId === "string" ? query.recordId : undefined;
  const selectedId = requested ? records.find((record) => record.id === requested)?.id : records[0]?.id;
  const initialDetail = selectedId ? await getGameRecord(user.id, profile.key, selectedId) : undefined;
  return <GameWorkspace key={profile.key} profile={profile} initialRecords={records} initialDetail={initialDetail} references={profile.key === "monster-hunter" ? MONSTER_HUNTER_REFERENCES : []} controls={profile.key === "monster-hunter" ? MONSTER_HUNTER_CONTROLS : []} />;
}
