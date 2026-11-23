import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";

import { FgoWorkspace } from "@/components/fgo/workspace";
import { GameWorkspace } from "@/components/game-workspace";
import { ArknightsHubLoader, LimbusWorkspaceLoader, WuwaWorkspaceLoader } from "@/components/game-workspace-loader";
import { LazyLoadBoundary } from "@/components/ui/lazy-load-boundary";
import type { GameRecord } from "@/modules/game-hub/types";
import { getLimbusWorkspace } from "@/modules/limbus/repository";
import { limbusWeekKey } from "@/modules/limbus/planning";
import { requirePageUser } from "@/modules/auth/page";
import { getArknightsAccount } from "@/modules/arknights/repository";
import { getGameProfile } from "@/modules/game-hub/catalog";
import { MONSTER_HUNTER_CONTROLS, MONSTER_HUNTER_REFERENCES } from "@/modules/game-hub/monster-hunter";
import { getGameRecord, listGameRecords, listGameRecordSummaries } from "@/modules/game-hub/repository";

export async function generateMetadata({ params }: { params: Promise<{ gameKey: string }> }): Promise<Metadata> {
  const { gameKey } = await params;
  return { title: getGameProfile(gameKey)?.name ?? "게임 공간" };
}

export default async function GameWorkspacePage({ params, searchParams }: { params: Promise<{ gameKey: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePageUser();
  const { gameKey } = await params;
  const profile = getGameProfile(gameKey);
  if (!profile) notFound();
  const query = await searchParams;
  if (profile.key === "wuthering-waves" && query.view !== "records" && !query.recordId) {
    let initialRecords: GameRecord[] = [];
    let initialError: string | undefined;
    try { initialRecords = await listGameRecords(user.id, profile.key); }
    catch { initialError = "저장한 빌드를 불러오지 못했습니다. 도감과 계산 도구를 이용할 수 있으며, 새 입력은 이 탭에 임시 보관합니다. 연결이 복구되면 직접 불러오거나 저장하세요."; }
    return (
      <LazyLoadBoundary label={profile.name}>
        <WuwaWorkspaceLoader userId={user.id} initialRecords={initialRecords} initialError={initialError} initialTab={typeof query.tab === "string" ? query.tab : undefined} />
      </LazyLoadBoundary>
    );
  }
  const records = await listGameRecordSummaries(user.id, profile.key);
  if (profile.key === "limbus-company" && query.view !== "records" && !query.recordId) {
    const initial = await getLimbusWorkspace(user.id);
    return (
      <LazyLoadBoundary label={profile.name}>
        <LimbusWorkspaceLoader userId={user.id} initial={initial} legacyRecords={records} initialTab={typeof query.tab === "string" ? query.tab : undefined} currentWeek={limbusWeekKey()} />
      </LazyLoadBoundary>
    );
  }
  if (profile.key === "fate-grand-order" && query.view !== "records" && !query.recordId) {
    return <FgoWorkspace userId={user.id} legacyRecordCount={records.length} />;
  }
  const requested = typeof query.recordId === "string" ? query.recordId : undefined;
  const selectedId = requested ? records.find((record) => record.id === requested)?.id : records[0]?.id;
  const initialDetail = selectedId ? await getGameRecord(user.id, profile.key, selectedId) : undefined;
  if (profile.key === "arknights" && query.view !== "records") {
    const [account, legacyRecords] = await Promise.all([getArknightsAccount(user.id), listGameRecords(user.id, profile.key)]);
    return (
      <LazyLoadBoundary label={profile.name}>
        <ArknightsHubLoader
          userId={user.id}
          initialAccount={account}
          legacyRecords={legacyRecords}
          initialTab={requested ? "notes" : "today"}
          notes={<GameWorkspace key="arknights-notes" profile={profile} initialRecords={records} initialDetail={initialDetail} references={[]} controls={[]} embedded />}
        />
      </LazyLoadBoundary>
    );
  }
  return <>{profile.key === "limbus-company" && <Link href="/games/workspaces/limbus-company" className="mb-4 inline-flex min-h-11 items-center text-sm underline underline-offset-4">림버스 관리실로 돌아가기</Link>}{profile.key === "fate-grand-order" && <Link href="/games/workspaces/fate-grand-order" className="mb-4 inline-flex min-h-11 items-center text-sm underline underline-offset-4">내 칼데아로 돌아가기</Link>}<GameWorkspace key={profile.key} profile={profile} initialRecords={records} initialDetail={initialDetail} references={profile.key === "monster-hunter" ? MONSTER_HUNTER_REFERENCES : []} controls={profile.key === "monster-hunter" ? MONSTER_HUNTER_CONTROLS : []} /></>;
}
