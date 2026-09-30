"use client";

import { FilePlus2, Loader2, Search, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { KnowledgeIcon } from "@/components/knowledge-icon";
import { Button } from "@/components/ui/button";
import { FilterPanel } from "@/components/ui/filter-panel";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";

/** Header actions for the hub: the trash toggle and page creation live with the page title. */
export function KnowledgeHubActions({ trash }: { trash: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function createPage() {
    startTransition(async () => {
      try {
        const result = await requestJson<{ document: { id: string } }>(
          "/api/v1/knowledge/documents",
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ title: "제목 없음" }),
          },
          "페이지를 만들지 못했습니다.",
        );
        router.push(`/knowledge/pages/${result.document.id}`);
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "페이지를 만들지 못했습니다."));
      }
    });
  }

  return (
    <>
      <Button variant={trash ? "secondary" : "outline"} asChild>
        <Link href={trash ? "/knowledge" : "/knowledge?trash=1"}><Trash2 />{trash ? "문서로 돌아가기" : "휴지통"}</Link>
      </Button>
      {!trash && (
        <Button onClick={createPage} disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : <FilePlus2 />} 새 페이지
        </Button>
      )}
    </>
  );
}

export function KnowledgeHubToolbar({
  games,
  initialQuery,
  initialGameId,
  initialScope,
  trash,
}: {
  games: Array<{
    id: string;
    name: string;
    icon: string | null;
    iconAssetId: string | null;
  }>;
  initialQuery?: string;
  initialGameId?: string;
  initialScope: "all" | "general" | "games";
  trash: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery ?? "");
  const [gameId, setGameId] = useState(initialGameId ?? "all");
  const [scope, setScope] = useState(initialScope);

  function search(event: React.FormEvent) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (gameId !== "all") params.set("gameId", gameId);
    if (scope !== "all") params.set("scope", scope);
    if (trash) params.set("trash", "1");
    router.push(`/knowledge${params.size ? `?${params}` : ""}`);
  }

  return (
    // Label-free search row, so it keeps a grid track per control on the shared panel surface.
    <FilterPanel onSubmit={search} className="grid items-stretch gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_180px_150px_auto] sm:p-3">
      <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="제목과 본문 검색" aria-label="지식 검색" />
      <SearchableSelect
        value={gameId}
        onValueChange={(value) => { setGameId(value); if (value !== "all") setScope("all"); }}
        ariaLabel="게임 필터"
        searchPlaceholder="게임 검색"
        emptyMessage="검색된 게임이 없습니다."
        options={[
          { value: "all", label: "모든 게임" },
          ...games.map((game) => ({
            value: game.id,
            label: game.name,
            icon: <KnowledgeIcon assetId={game.iconAssetId} text={game.icon} fallback="🎮" className="size-4 rounded-sm" />,
          })),
        ]}
      />
      <Select value={scope} onValueChange={(value) => setScope((value ?? "all") as typeof scope)} disabled={gameId !== "all"}>
        <SelectTrigger aria-label="문서 범위" className="w-full"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">전체 문서</SelectItem>
          <SelectItem value="general">일반 문서</SelectItem>
          <SelectItem value="games">게임 문서</SelectItem>
        </SelectContent>
      </Select>
      <Button type="submit"><Search />검색</Button>
    </FilterPanel>
  );
}
