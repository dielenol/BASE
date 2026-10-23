"use client";

import { useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Plus, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type {
  FgoAccountData,
  FgoCatalog,
  FgoEntity,
  FgoKind,
} from "@/modules/fgo/types";
import {
  FgoEmpty,
  FgoImage,
  FgoSearch,
  FgoSelect,
  fgoNumber,
} from "./primitives";

export function FgoCatalogPanel({
  catalog,
  data,
  disabled,
  onAdd,
  onDetail,
}: {
  catalog: FgoCatalog;
  data: FgoAccountData;
  disabled: boolean;
  onAdd: (entity: FgoEntity) => void;
  onDetail: (entity: FgoEntity) => void;
}) {
  const [kind, setKind] = useState<FgoKind>("servant");
  const [search, setSearch] = useState("");
  const [rarity, setRarity] = useState("all");
  const [className, setClassName] = useState("all");
  const [page, setPage] = useState(0);
  const entries = kind === "servant" ? catalog.servants : catalog.equips;
  const classes = useMemo(
    () => [...new Set(catalog.servants.map((item) => item.className))].sort(),
    [catalog.servants],
  );
  const results = entries.filter(
    (entity) =>
      (!search ||
        entity.name.toLowerCase().includes(search.toLowerCase()) ||
        String(entity.collectionNo) === search) &&
      (rarity === "all" || entity.rarity === Number(rarity)) &&
      (kind === "equip" ||
        className === "all" ||
        entity.className === className),
  );
  const pageCount = Math.max(1, Math.ceil(results.length / 24));
  const currentPage = Math.min(page, pageCount - 1);
  const owned = new Set(
    (kind === "servant" ? data.servants : data.equips).map((item) => item.id),
  );
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">영령과 개념예장</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            일러스트와 상세 정보를 살펴보고 칼데아에 등록하세요.
          </p>
        </div>
        <Tabs
          value={kind}
          onValueChange={(value) => {
            setKind(value as FgoKind);
            setPage(0);
          }}
        >
          <TabsList aria-label="도감 종류">
            <TabsTrigger value="servant">서번트</TabsTrigger>
            <TabsTrigger value="equip">개념예장</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_120px_150px]">
        <FgoSearch
          placeholder="이름 또는 도감 번호 검색"
          value={search}
          onChange={(value) => {
            setSearch(value);
            setPage(0);
          }}
        />
        <FgoSelect
          label="레어도"
          value={rarity}
          onChange={(value) => {
            setRarity(value);
            setPage(0);
          }}
          options={[
            { value: "all", label: "모든 레어도" },
            ...[5, 4, 3, 2, 1, 0].map((value) => ({
              value: String(value),
              label: `★ ${value}`,
            })),
          ]}
        />
        {kind === "servant" && (
          <FgoSelect
            label="클래스"
            value={className}
            onChange={(value) => {
              setClassName(value);
              setPage(0);
            }}
            options={[
              { value: "all", label: "모든 클래스" },
              ...classes.map((value) => ({ value, label: value })),
            ]}
          />
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {fgoNumber(results.length)}개 · 일러스트를 누르면 전체 보기
      </p>
      {results.length === 0 ? (
        <FgoEmpty
          title="검색 결과가 없어요"
          description="이름이나 필터를 바꿔 다시 찾아보세요."
        />
      ) : (
        <div className="grid grid-cols-2 gap-3 min-[540px]:grid-cols-3 min-[900px]:grid-cols-4 xl:grid-cols-6">
          {results
            .slice(currentPage * 24, currentPage * 24 + 24)
            .map((entity) => (
              <article
                key={entity.id}
                className="group min-w-0 overflow-hidden rounded-xl border bg-card transition-shadow hover:shadow-md"
              >
                <Button
                  size="content"
                  variant="ghost"
                  className="block w-full rounded-none p-0 text-left"
                  onClick={() => onDetail(entity)}
                  aria-label={`${entity.name} 상세 보기`}
                >
                  <FgoImage
                    retry={false}
                    key={entity.face}
                    src={entity.face}
                    alt={`${entity.name} 썸네일`}
                    className="aspect-[3/3.6] w-full"
                  />
                  <div className="min-w-0 space-y-1 p-3">
                    <div className="flex items-center justify-between gap-1 text-[10px] text-muted-foreground">
                      <span>No. {entity.collectionNo}</span>
                      <span className="text-amber-600 dark:text-amber-400">
                        {entity.rarity > 0 ? "★".repeat(entity.rarity) : "☆"}
                      </span>
                    </div>
                    <h3 className="line-clamp-2 min-h-10 break-words text-sm font-semibold leading-5">
                      {entity.name}
                    </h3>
                    <p className="truncate text-xs text-muted-foreground">
                      {kind === "equip" ? "개념예장" : entity.className}
                    </p>
                  </div>
                </Button>
                <div className="px-3 pb-3">
                  <Button
                    variant={owned.has(entity.id) ? "secondary" : "outline"}
                    size="content"
                    disabled={disabled || owned.has(entity.id)}
                    className="w-full text-xs"
                    onClick={() => onAdd(entity)}
                  >
                    {owned.has(entity.id) ? (
                      <Check className="size-3" />
                    ) : (
                      <Plus className="size-3" />
                    )}
                    {owned.has(entity.id) ? "보유 중" : "칼데아에 등록"}
                  </Button>
                </div>
              </article>
            ))}
        </div>
      )}
      <div className="flex items-center justify-center gap-3">
        <Button
          variant="outline"
          size="icon"
          aria-label="이전 페이지"
          disabled={currentPage === 0}
          onClick={() => setPage(currentPage - 1)}
        >
          <ChevronLeft />
        </Button>
        <span className="text-sm tabular-nums">
          {currentPage + 1} / {pageCount}
        </span>
        <Button
          variant="outline"
          size="icon"
          aria-label="다음 페이지"
          disabled={currentPage + 1 >= pageCount}
          onClick={() => setPage(currentPage + 1)}
        >
          <ChevronRight />
        </Button>
      </div>
      <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
        <Sparkles className="mt-0.5 size-3.5 shrink-0" />
        Atlas Academy 공개 데이터를 사용합니다. 서버에 따라 이름과 공개 범위가
        다를 수 있어요.
      </p>
    </div>
  );
}
