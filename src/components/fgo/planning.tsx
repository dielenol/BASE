"use client";

import { useState } from "react";
import { ArrowUpRight, MapPin, Package, Route } from "lucide-react";
import { Button } from "@/components/ui/button";
import type {
  FgoAccountData,
  FgoCatalog,
  FgoFarmData,
  FgoMaterialNeed,
  FgoPlan,
} from "@/modules/fgo/types";
import { recommendFgoQuests } from "@/modules/fgo/domain";
import { FGO_TRAINING_SOURCE } from "@/modules/fgo/training";
import {
  FgoEmpty,
  FgoError,
  FgoImage,
  FgoNumber,
  FgoSearch,
  fgoNumber,
} from "./primitives";

export function FgoPlanPanel({
  plan,
  loading,
  error,
  onRetry,
  onFarm,
}: {
  plan: FgoPlan;
  loading: boolean;
  error: string;
  onRetry: () => void;
  onFarm: (need: FgoMaterialNeed) => void;
}) {
  const missing = plan.materials.filter((need) => need.missing > 0);
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold">육성 계획</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          서번트·개념예장의 현재 → 목표 비용을 합산합니다.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">부족한 재료 종류</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums">
            {fgoNumber(missing.length)}
            <span className="ml-1 text-sm font-normal text-muted-foreground">
              종
            </span>
          </p>
        </div>
        <div className="min-w-0 rounded-2xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">확인된 부족 QP</p>
          <p className="mt-2 break-all text-xl font-semibold tabular-nums">
            {fgoNumber(plan.missingQp)}
          </p>
          <p className="mt-1 break-words text-xs text-muted-foreground">
            필요 {fgoNumber(plan.qp)} / 보유 {fgoNumber(plan.ownedQp)}
          </p>
          {(plan.estimatedQp ?? 0) > 0 && <p className="mt-2 break-words text-xs text-muted-foreground">별도 예장 QP 추정 {fgoNumber(plan.estimatedQp!)} · 위 합계에 미포함</p>}
        </div>
      </div>
      <p className="rounded-xl bg-muted/50 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
        계산 범위: 영기재림 · 스킬 3개 · 어펜드 5개 · 레벨 EXP · 성배·코인 · 개념예장 EXP.
        서번트 종화 합성 QP는 지정한 장수·클래스 보정으로 계산하고, 예장 QP는 직접 입력한 단가의 추정치로 별도 표시합니다.
        미확인 비용은 0으로 확정하지 않습니다. 보구 강화·대성공·강화 할인은 제외합니다.
      </p>
      {loading && (
        <p role="status" className="text-sm text-muted-foreground">
          서번트별 육성 비용을 확인하는 중…
        </p>
      )}
      {error && <FgoError message={error} onRetry={onRetry} />}
      {plan.incompleteIds.length > 0 && (
        <FgoError
          message={`${plan.incompleteIds.length}건의 비용을 모두 확인하지 못했어요. 합계는 확인된 비용만 포함하며 실제 필요량은 더 많을 수 있어요.`}
          onRetry={onRetry}
        />
      )}
      {(plan.training?.length ?? 0) > 0 && <section className="space-y-3" aria-label="레벨·예장 강화 결과">
        <h3 className="font-semibold">레벨·예장 강화 결과</h3>
        {plan.training!.map((entry) => <article key={`${entry.kind}:${entry.id}`} className="min-w-0 space-y-2 rounded-xl border bg-card p-4">
          <h4 className="break-words text-sm font-medium">{entry.name} · Lv.{entry.from} → {entry.to}</h4>
          {entry.error ? <p role="alert" className="text-sm text-destructive">{entry.error}</p> : <>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
              <div><dt className="text-xs text-muted-foreground">필요 EXP</dt><dd className="mt-1 break-all tabular-nums">{entry.exp === null ? "미확인" : fgoNumber(entry.exp)}</dd></div>
              <div><dt className="text-xs text-muted-foreground">{entry.kind === "servant" ? "필요 종화" : "필요 예장 재료"}</dt><dd className="mt-1 break-all tabular-nums">{entry.cards === null ? "미확인" : `${fgoNumber(entry.cards)}장`}</dd></div>
              <div><dt className="text-xs text-muted-foreground">{entry.estimated ? "예장 QP 추정" : "종화 합성 QP"}</dt><dd className="mt-1 break-all tabular-nums">{entry.levelingQp === null ? "미확인 · 단가 입력 필요" : fgoNumber(entry.levelingQp)}</dd></div>
              {entry.kind === "servant" && <>
                <div><dt className="text-xs text-muted-foreground">추가 성배</dt><dd className="mt-1 tabular-nums">{entry.grails === null ? "미확인" : `${entry.grails}개`}</dd></div>
                <div><dt className="text-xs text-muted-foreground">성배전림 QP</dt><dd className="mt-1 break-all tabular-nums">{entry.grailQp === null ? "미확인" : fgoNumber(entry.grailQp)}</dd></div>
                <div><dt className="text-xs text-muted-foreground">성배전림 코인</dt><dd className="mt-1 tabular-nums">{entry.coins === null ? "미확인" : `${entry.coins}개`}</dd></div>
              </>}
            </dl>
          </>}
        </article>)}
        <a href={FGO_TRAINING_SOURCE} target="_blank" rel="noreferrer" className="text-xs text-muted-foreground underline underline-offset-4">종화·성배 계산 기준: Chaldea · EXP/성배 비용: 선택 서버 Atlas 데이터</a>
      </section>}
      {!loading && !error && plan.materials.length === 0 && !(plan.training?.length) && plan.qp === 0 && (
        <FgoEmpty
          title="아직 계산할 육성 목표가 없어요"
          description="내 칼데아에서 현재보다 높은 목표를 지정해 주세요. 비용 데이터가 부족하면 다시 불러올 수 있어요."
        />
      )}
      <div className="space-y-2">
        {plan.materials.map((need) => (
          <article
            key={need.item.id}
            className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3"
          >
            <FgoImage
              src={need.item.icon}
              alt={need.item.name}
              className="size-11 shrink-0 rounded-lg"
            />
            <div className="min-w-0 flex-1">
              <h3 className="break-words text-sm font-medium">
                {need.item.name}
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                필요 {fgoNumber(need.required)} · 보유 {fgoNumber(need.owned)}
              </p>
            </div>
            <div className="text-right">
              <p
                className={`text-sm font-semibold ${need.missing ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}`}
              >
                {need.missing
                  ? `${fgoNumber(need.missing)}개 부족`
                  : "보유량 충분"}
              </p>
              {need.missing > 0 && (
                <Button variant="link" size="sm" onClick={() => onFarm(need)}>
                  <Route className="size-3" />
                  주회 찾기
                </Button>
              )}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

export function FgoInventoryPanel({
  catalog,
  data,
  disabled,
  onChange,
  plan,
  farm,
  farmLoading,
  farmError,
  onLoadFarm,
  selectedNeed,
}: {
  catalog: FgoCatalog;
  data: FgoAccountData;
  disabled: boolean;
  onChange: (data: FgoAccountData) => void;
  plan: FgoPlan;
  farm: FgoFarmData | null;
  farmLoading: boolean;
  farmError: string;
  onLoadFarm: () => void;
  selectedNeed: FgoMaterialNeed | null;
}) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [chosenId, setChosenId] = useState<number | null>(null);
  const items = new Map(catalog.items.map((item) => [item.id, item]));
  for (const need of plan.materials) items.set(need.item.id, need.item);
  const results = [...items.values()].filter(
    (item) => !search || item.name.toLowerCase().includes(search.toLowerCase()),
  );
  const pageCount = Math.max(1, Math.ceil(results.length / 24));
  const currentPage = Math.min(page, pageCount - 1);
  const selectedId = chosenId ?? selectedNeed?.item.id;
  const need =
    selectedId !== undefined && selectedId !== null
      ? (plan.materials.find(
          (entry) => entry.item.id === selectedId && entry.missing > 0,
        ) ?? null)
      : (plan.materials.find((entry) => entry.missing > 0) ?? null);
  const recommendations = need && farm ? recommendFgoQuests(need, farm) : [];
  return (
    <div className="space-y-7">
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Package className="size-5" />
          <h2 className="text-lg font-semibold">재료 창고</h2>
        </div>
        <div className="max-w-sm rounded-xl border bg-card p-4">
          <FgoNumber
            label="보유 QP"
            value={data.qp}
            disabled={disabled}
            onChange={(qp) => onChange({ ...data, qp })}
          />
        </div>
        <FgoSearch
          placeholder="재료 이름 검색"
          value={search}
          onChange={(value) => {
            setSearch(value);
            setPage(0);
          }}
        />
        <div className="grid grid-cols-1 gap-2 min-[540px]:grid-cols-2 xl:grid-cols-3">
          {results
            .slice(currentPage * 24, currentPage * 24 + 24)
            .map((item) => (
              <div
                key={item.id}
                className="flex min-w-0 items-center gap-3 rounded-xl border bg-card p-3"
              >
                <FgoImage
                  src={item.icon}
                  alt={item.name}
                  className="size-10 shrink-0 rounded-lg"
                />
                <div className="min-w-0 flex-1">
                  <FgoNumber
                    label={item.name}
                    value={data.inventory[String(item.id)] ?? 0}
                    disabled={disabled}
                    onChange={(amount) =>
                      onChange({
                        ...data,
                        inventory: {
                          ...data.inventory,
                          [String(item.id)]: amount,
                        },
                      })
                    }
                  />
                </div>
              </div>
            ))}
        </div>
        {!results.length && (
          <p className="py-5 text-center text-sm text-muted-foreground">
            일치하는 재료가 없어요.
          </p>
        )}
        <div className="flex items-center justify-center gap-3">
          <Button
            variant="outline"
            disabled={currentPage === 0}
            onClick={() => setPage(currentPage - 1)}
          >
            이전
          </Button>
          <span className="text-sm">
            {currentPage + 1} / {pageCount}
          </span>
          <Button
            variant="outline"
            disabled={currentPage + 1 >= pageCount}
            onClick={() => setPage(currentPage + 1)}
          >
            다음
          </Button>
        </div>
      </section>
      <section className="space-y-4 border-t pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <MapPin className="size-5" />
              추천 주회
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              드롭 실측 통계로 필요한 AP를 비교합니다.
            </p>
          </div>
          <Button variant="outline" disabled={farmLoading} onClick={onLoadFarm}>
            {farmLoading
              ? "통계 불러오는 중…"
              : farm
                ? "주회 통계 새로고침"
                : "주회 통계 불러오기"}
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">
          {plan.materials
            .filter((entry) => entry.missing > 0)
            .map((entry) => (
              <Button
                size="content"
                key={entry.item.id}
                variant={
                  need?.item.id === entry.item.id ? "secondary" : "outline"
                }
                onClick={() => setChosenId(entry.item.id)}
              >
                {entry.item.name} · {fgoNumber(entry.missing)}
              </Button>
            ))}
        </div>
        {farmError && <FgoError message={farmError} onRetry={onLoadFarm} />}
        {farm && (
          <p className="rounded-xl bg-muted/50 p-3 text-xs leading-relaxed text-muted-foreground">
            {farm.notice}
            <br />
            기준 서버 {farm.sourceRegion} ·{" "}
            {new Date(farm.fetchedAt).toLocaleDateString("ko-KR")} 갱신.
            기대값은 평균이며 실제 획득량을 보장하지 않습니다.
          </p>
        )}
        {!need && (
          <FgoEmpty
            title={
              plan.materials.some((entry) => entry.missing > 0)
                ? "선택한 재료의 보유량이 충분해요"
                : "부족한 재료가 없어요"
            }
            description="육성 목표와 보유 재료를 입력하면 주회 장소를 비교할 수 있어요."
          />
        )}
        {need && farm && recommendations.length === 0 && (
          <FgoEmpty
            title={`${need.item.name}의 주회 통계가 없어요`}
            description="서번트 코인·이벤트 전용 재료 등은 일반 주회로 얻을 수 없거나 통계가 부족할 수 있어요."
          />
        )}
        <div className="space-y-2">
          {recommendations
            .slice(0, 5)
            .map(({ quest, expectedRuns, expectedAp, rate }) => (
              <article key={quest.id} className="rounded-xl border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="break-words font-medium">{quest.name}</h3>
                    <p className="mt-1 break-words text-xs text-muted-foreground">
                      {quest.location}
                    </p>
                  </div>
                  <p className="text-sm font-semibold tabular-nums">
                    약 {fgoNumber(Math.ceil(expectedAp))} AP
                  </p>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                  약 {fgoNumber(Math.ceil(expectedRuns))}회 · 1회 {quest.ap} AP
                  · 평균 드롭 {rate.toFixed(2)}개 · 표본 {fgoNumber(quest.runs)}
                  회
                </p>
                <Button asChild size="sm" variant="link" className="mt-2 px-0">
                  <a
                    href={quest.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    통계 출처
                    <ArrowUpRight className="size-3" />
                  </a>
                </Button>
              </article>
            ))}
        </div>
      </section>
    </div>
  );
}
