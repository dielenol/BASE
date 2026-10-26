"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  CalendarDays,
  WandSparkles,
  Check,
  Library,
  Loader2,
  Package,
  Save,
  Sparkles,
  Swords,
} from "lucide-react";
import { GameLogo } from "@/components/game-workspace-visuals";
import { GameNotebookButton } from "@/components/game-notebook-button";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ClientRequestError,
  getClientRequestMessage,
  requestJson,
} from "@/lib/client-request";
import { calculateFgoPlan } from "@/modules/fgo/domain";
import {
  emptyFgoAccount,
  newOwnedServant,
  type FgoAccount,
  type FgoAccountData,
  type FgoCatalog,
  type FgoDetail,
  type FgoEntity,
  type FgoFarmData,
  type FgoMaterialNeed,
  type FgoRegion,
} from "@/modules/fgo/types";
import { newFgoSummonTarget, fgoDateKey } from "@/modules/fgo/summon-types";
import { fgoSummonPlanningSchema } from "@/modules/fgo/summon-schemas";
import { emptyFgoCalculatorDrafts } from "@/modules/fgo/calculator-drafts";
import { FgoCalculatorDraftProvider } from "./calculator-drafts";
import type { FgoScheduleEntry } from "@/modules/fgo/calendar-types";
import { FgoCalendarPanel } from "./calendar";
import { FgoSummonPlanner } from "./summon-planner";
import { FgoBattlePlanner } from "./battle-planner";
import { FgoEventPlanner } from "./event-planner";
import { FgoSummonProbability } from "./summon-probability";
import { clearFgoDraft, readFgoDraft, writeFgoDraft } from "./drafts";
import { FgoCatalogPanel } from "./catalog";
import { FgoDetailDialog } from "./detail";
import { FgoOwnedPanel } from "./owned";
import { FgoInventoryPanel, FgoPlanPanel } from "./planning";
import { FgoError, FgoSelect, fgoNumber, useFgoConfirm } from "./primitives";

export function FgoWorkspace({
  legacyRecordCount,
  userId,
}: {
  legacyRecordCount: number;
  userId: string;
}) {
  const [region, setRegion] = useState<FgoRegion>("KR");
  return (
    <RegionWorkspace
      key={`${userId}:${region}`}
      userId={userId}
      region={region}
      onRegionChange={setRegion}
      legacyRecordCount={legacyRecordCount}
    />
  );
}

function RegionWorkspace({
  userId,
  region,
  onRegionChange,
  legacyRecordCount,
}: {
  userId: string;
  region: FgoRegion;
  onRegionChange: (region: FgoRegion) => void;
  legacyRecordCount: number;
}) {
  const router = useRouter();
  const { ask, confirmation } = useFgoConfirm();
  const [catalog, setCatalog] = useState<FgoCatalog | null>(null);
  const [catalogError, setCatalogError] = useState("");
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [account, setAccount] = useState<FgoAccount>(() =>
    emptyFgoAccount(region),
  );
  const accountRef = useRef(account);
  function setCurrentAccount(next: FgoAccount) {
    accountRef.current = next;
    setAccount(next);
  }
  const [loaded, setLoaded] = useState(false);
  const [accountError, setAccountError] = useState("");
  const [accountAttempt, setAccountAttempt] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [restored, setRestored] = useState(false);
  const [storageError, setStorageError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [tab, setTab] = useState("catalog");
  const [visitedTools, setVisitedTools] = useState<string[]>([]);
  const [summonInputValid, setSummonInputValid] = useState(true);
  const [summonNotice, setSummonNotice] = useState("");
  const [selected, setSelected] = useState<FgoEntity | null>(null);
  const [details, setDetails] = useState<FgoDetail[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [detailAttempt, setDetailAttempt] = useState(0);
  const [farm, setFarm] = useState<FgoFarmData | null>(null);
  const [farmLoading, setFarmLoading] = useState(false);
  const [farmError, setFarmError] = useState("");
  const [farmNeed, setFarmNeed] = useState<FgoMaterialNeed | null>(null);
  const pending = dirty || !summonInputValid;
  const saveFlight = useRef(false);
  const farmFlight = useRef(false);
  const lifecycle = useRef<AbortController | null>(null);
  const ownedIds = [
    ...account.data.servants.map((entry) => `servant:${entry.id}`),
    ...account.data.equips.filter((entry) => entry.targetLevel !== undefined).map((entry) => `equip:${entry.id}`),
  ]
    .sort()
    .join(",");
  const needsCosts = tab === "plan" || tab === "inventory";

  useEffect(() => {
    const controller = new AbortController();
    lifecycle.current = controller;
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    requestJson<FgoCatalog>(`/api/v1/fgo/catalog?region=${region}`, {
      signal: controller.signal,
    })
      .then((value) => {
        if (!controller.signal.aborted) {
          setCatalog(value);
          setCatalogError("");
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setCatalogError(
            getClientRequestMessage(error, "도감을 불러오지 못했어요."),
          );
      });
    return () => controller.abort();
  }, [catalogAttempt, region]);
  useEffect(() => {
    const controller = new AbortController();
    async function loadAccount() {
      let draft: FgoAccount | null = null;
      try {
        draft = readFgoDraft(userId, region);
      } catch {
        setStorageError(
          "탭 임시 기록을 확인하지 못했어요. 브라우저 저장 공간이 제한되었거나 기록 형식이 올바르지 않습니다. 페이지를 떠나기 전에 변경 사항을 저장해 주세요.",
        );
      }
      if (draft) {
        setCurrentAccount(draft);
        setLoaded(true);
        setDirty(true);
        setRestored(true);
      }
      try {
        const value = await requestJson<FgoAccount>(
          `/api/v1/fgo/account?region=${region}`,
          { signal: controller.signal },
        );
        if (!controller.signal.aborted) {
          if (!draft) {
            setCurrentAccount(value);
            setLoaded(true);
            setDirty(false);
            setRestored(false);
            setSaveError("");
            setConflict(false);
          }
          setAccountError("");
        }
      } catch (error) {
        if (!controller.signal.aborted)
          setAccountError(
            getClientRequestMessage(
              error,
              "서버 보유 정보를 불러오지 못했어요. 임시 기록이 있다면 유지됩니다.",
            ),
          );
      }
    }
    void loadAccount();
    return () => controller.abort();
  }, [accountAttempt, region, userId]);
  useEffect(() => {
    if (!pending) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pending]);
  useEffect(() => {
    if (!needsCosts || !ownedIds) return;
    const controller = new AbortController();
    const ids = ownedIds.split(",").map((key) => key.split(":"));
    async function loadCosts() {
      setDetailLoading(true);
      setDetailError("");
      const fetched: FgoDetail[] = [];
      let failed = false;
      let cursor = 0;
      async function worker() {
        while (cursor < ids.length && !controller.signal.aborted) {
          const [kind, id] = ids[cursor++];
          try {
            const value = await requestJson<FgoDetail>(
              `/api/v1/fgo/detail?region=${region}&kind=${kind}&id=${id}`,
              { signal: controller.signal },
            );
            fetched.push(value);
          } catch {
            if (!controller.signal.aborted) failed = true;
          }
        }
      }
      await Promise.all(
        Array.from({ length: Math.min(3, ids.length) }, worker),
      );
      if (!controller.signal.aborted) {
        setDetails(fetched);
        setDetailLoading(false);
        if (failed)
          setDetailError(
            "일부 서번트·예장의 육성 비용을 불러오지 못했어요. 확인된 비용만 표시됩니다.",
          );
      }
    }
    void loadCosts();
    return () => controller.abort();
  }, [detailAttempt, needsCosts, ownedIds, region]);

  const plan = useMemo(
    () => calculateFgoPlan(account.data, details),
    [account.data, details],
  );
  function changeData(change: FgoAccountData | ((previous: FgoAccountData) => FgoAccountData)) {
    if (!loaded || saveFlight.current) return;
    const data = typeof change === "function" ? change(accountRef.current.data) : change;
    const next = { ...accountRef.current, data };
    // Multiple input setters in one event must all merge into the latest snapshot.
    setCurrentAccount(next);
    try {
      if (fgoSummonPlanningSchema.safeParse(data.summonPlanning).success) {
        writeFgoDraft(userId, next);
        setStorageError("");
      }
    } catch {
      setStorageError(
        "탭에 임시 기록을 보관하지 못했어요. 페이지를 떠나기 전에 변경 사항을 저장해 주세요.",
      );
    }
    setDirty(true);
    setSaved(false);
    setSaveError("");
  }
  function add(entity: FgoEntity) {
    if (entity.kind === "servant") {
      if (!account.data.servants.some((entry) => entry.id === entity.id))
        changeData({
          ...account.data,
          servants: [...account.data.servants, newOwnedServant(entity.id)],
        });
    } else if (!account.data.equips.some((entry) => entry.id === entity.id))
      changeData({
        ...account.data,
        equips: [
          ...account.data.equips,
          { id: entity.id, level: 1, copies: 1, limitBreak: false },
        ],
      });
  }
  async function save() {
    if (saveFlight.current || !dirty || !loaded || !summonInputValid || !fgoSummonPlanningSchema.safeParse(account.data.summonPlanning).success) return;
    saveFlight.current = true;
    setSaving(true);
    setSaveError("");
    const signal = lifecycle.current?.signal;
    try {
      const response = await requestJson<FgoAccount>(
        `/api/v1/fgo/account?region=${region}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            data: account.data,
            expectedUpdatedAt: account.updatedAt,
          }),
          signal,
        },
      );
      if (!signal?.aborted) {
        setCurrentAccount(response);
        setDirty(false);
        setSaved(true);
        setConflict(false);
        setRestored(false);
        clearDraft();
      }
    } catch (error) {
      if (!signal?.aborted) {
        setSaveError(
          getClientRequestMessage(
            error,
            "저장하지 못했어요. 변경 사항은 유지됩니다.",
          ),
        );
        setConflict(
          error instanceof ClientRequestError && error.status === 409,
        );
      }
    } finally {
      saveFlight.current = false;
      // Activity can preserve this state after effect cleanup aborts the request.
      setSaving(false);
    }
  }
  function addSummonTarget(entry: FgoScheduleEntry) {
    if (account.data.summonPlanning.targets.some((target) => target.sourceId === entry.id)) {
      setSummonNotice("이 일정은 이미 소환 목표에 연결되어 있어요. 기존 목표를 확인하세요.");
    } else {
      const target = { ...newFgoSummonTarget(crypto.randomUUID(), [fgoDateKey(), fgoDateKey(entry.startAt)].sort().at(-1)!, entry.title), sourceId: entry.id };
      changeData({ ...account.data, summonPlanning: { ...account.data.summonPlanning, targets: [...account.data.summonPlanning.targets, target] } });
      setSummonNotice(`${entry.confidence === "estimated" ? "예상 일정" : "일정"}에서 소환 목표를 추가했어요. 목표일과 배너 규칙을 확인하세요.`);
    }
    setTab("summon");
  }
  function clearDraft() {
    try {
      clearFgoDraft(userId, region);
      setStorageError("");
    } catch {
      setStorageError(
        "탭 임시 기록을 지우지 못했어요. 브라우저 저장 공간 설정을 확인해 주세요.",
      );
    }
  }
  function discardAndNavigate(action: () => void) {
    clearDraft();
    setDirty(false);
    setRestored(false);
    action();
  }
  function reloadAccount() {
    const reload = () => {
      clearDraft();
      setDirty(false);
      setRestored(false);
      setLoaded(false);
      setAccountError("");
      setAccountAttempt((value) => value + 1);
    };
    if (pending)
      ask(
        "저장하지 않은 변경을 버리고 서버의 최신 보유 정보를 불러올까요?",
        reload,
      );
    else reload();
  }
  async function loadFarm() {
    if (farmFlight.current) return;
    farmFlight.current = true;
    setFarmLoading(true);
    setFarmError("");
    const signal = lifecycle.current?.signal;
    try {
      const value = await requestJson<FgoFarmData>(
        `/api/v1/fgo/farming?region=${region}`,
        { signal },
      );
      if (!signal?.aborted) setFarm(value);
    } catch (error) {
      if (!signal?.aborted)
        setFarmError(
          getClientRequestMessage(error, "주회 통계를 불러오지 못했어요."),
        );
    } finally {
      farmFlight.current = false;
      setFarmLoading(false);
    }
  }
  const disabled = !loaded || saving;
  const summonValid = summonInputValid && fgoSummonPlanningSchema.safeParse(account.data.summonPlanning).success;
  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 pb-8" data-fgo-workspace>
      <header className="relative overflow-hidden rounded-2xl border border-blue-200/60 bg-gradient-to-br from-blue-50 via-background to-indigo-50 p-5 dark:border-blue-900/60 dark:from-blue-950/40 dark:to-indigo-950/20 sm:p-7">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-10 -right-10 size-48 rounded-full border-[24px] border-blue-200/20 dark:border-blue-500/5"
        />
        <div className="relative flex flex-wrap items-start justify-between gap-5">
          <div className="min-w-0">
            <GameLogo gameKey="fate-grand-order" className="mb-4 h-14 w-36" />
            <p className="mb-2 text-[10px] font-semibold tracking-[0.25em] text-blue-700 dark:text-blue-300">
              CHALDEA OBSERVATORY
            </p>
            <h1 className="break-words text-2xl font-bold tracking-tight sm:text-3xl">
              페이트 그랜드 오더
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              내 칼데아 · 영령을 기록하고, 다음 육성을 준비하세요.
            </p>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="w-28">
              <FgoSelect
                label="게임 서버"
                value={region}
                disabled={saving}
                onChange={(value) => {
                  if (pending)
                    ask("저장하지 않은 변경을 버리고 서버를 전환할까요?", () =>
                      discardAndNavigate(() =>
                        onRegionChange(value as FgoRegion),
                      ),
                    );
                  else onRegionChange(value as FgoRegion);
                }}
                options={[
                  { value: "KR", label: "한국 · KR" },
                  { value: "JP", label: "일본 · JP" },
                ]}
              />
            </div>
            <GameNotebookButton
              gameKey="fate-grand-order"
              disabled={pending || saving}
            />
          </div>
        </div>
        <div className="relative mt-6 grid grid-cols-3 gap-2 border-t border-blue-200/50 pt-4 dark:border-blue-800/30">
          {[
            { label: "보유 서번트", value: account.data.servants.length },
            { label: "보유 개념예장", value: account.data.equips.length },
            { label: "선택 서버", value: region },
          ].map((stat) => (
            <div key={stat.label} className="min-w-0">
              <p className="text-[11px] text-muted-foreground">{stat.label}</p>
              <p className="mt-1 text-xl font-semibold tabular-nums">
                {typeof stat.value === "number"
                  ? fgoNumber(stat.value)
                  : stat.value}
              </p>
            </div>
          ))}
        </div>
      </header>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3">
        <p
          role="status"
          className="flex min-w-0 items-center gap-2 text-xs leading-relaxed text-muted-foreground"
        >
          {saving ? (
            <Loader2 className="size-4 shrink-0 animate-spin" />
          ) : pending ? (
            <Sparkles className="size-4 shrink-0 text-amber-600" />
          ) : (
            <Check className="size-4 shrink-0" />
          )}
          {!loaded
            ? "보유 정보를 불러오는 중…"
            : saving
              ? "칼데아 기록을 저장하는 중…"
              : pending
                ? "저장하지 않은 변경이 있어요"
                : saved
                  ? "변경 사항을 저장했어요"
                  : "서버별 보유 정보가 따로 저장됩니다"}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {pending && (
            <Button variant="ghost" disabled={saving} onClick={reloadAccount}>
              변경 버리기
            </Button>
          )}
          <Button disabled={!dirty || disabled || !summonValid} onClick={() => void save()}>
            <Save />
            {saving ? "저장 중…" : "변경 저장"}
          </Button>
        </div>
      </div>
      {!summonValid && <p role="alert" className="text-sm text-destructive">소환 계획의 입력 오류를 수정하면 변경 사항을 저장할 수 있어요.</p>}
      {restored && (
        <p
          role="status"
          className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200"
        >
          이 탭에 남아 있던 미저장 변경을 복원했어요. 변경 저장을 누르면 서버에
          반영됩니다.
        </p>
      )}
      {storageError && (
        <p
          role="alert"
          className="rounded-xl border border-amber-300/50 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200"
        >
          {storageError}
        </p>
      )}
      {accountError && (
        <FgoError message={accountError} onRetry={reloadAccount} />
      )}
      {saveError && (
        <div className="space-y-2">
          <FgoError message={saveError} onRetry={() => void save()} />
          {conflict && (
            <Button
              variant="outline"
              size="content"
              disabled={saving}
              onClick={reloadAccount}
            >
              서버 최신 정보 다시 불러오기 (변경 버리기)
            </Button>
          )}
        </div>
      )}
      <FgoCalculatorDraftProvider disabled={disabled} drafts={account.data.calculators ?? emptyFgoCalculatorDrafts()} update={(tool, updater) => changeData((previous) => {
        const calculators = previous.calculators ?? emptyFgoCalculatorDrafts();
        return { ...previous, calculators: { ...calculators, [tool]: updater(calculators[tool]) } };
      })}>
      <Tabs value={tab} onValueChange={(value) => { setTab(value); if (["battle", "event", "probability"].includes(value)) setVisitedTools((current) => current.includes(value) ? current : [...current, value]); }} className="gap-5">
        <TabsList
          className="grid w-full grid-cols-2 gap-1 group-data-horizontal/tabs:h-auto sm:grid-cols-3 xl:grid-cols-5"
          aria-label="칼데아 메뉴"
        >
          <TabsTrigger className="min-h-11" value="catalog">
            <Library />
            도감
          </TabsTrigger>
          <TabsTrigger className="min-h-11" value="owned">
            <Swords />내 칼데아
          </TabsTrigger>
          <TabsTrigger className="min-h-11" value="plan">
            <BookOpen />
            육성 계획
          </TabsTrigger>
          <TabsTrigger className="min-h-11" value="inventory">
            <Package />
            재료·주회
          </TabsTrigger>
          <TabsTrigger className="min-h-11" value="calendar"><CalendarDays />일정</TabsTrigger>
          <TabsTrigger className="min-h-11" value="summon"><WandSparkles />소환 계획</TabsTrigger>
          <TabsTrigger className="min-h-11" value="battle"><Swords />전투·3턴</TabsTrigger>
          <TabsTrigger className="min-h-11" value="event"><Package />이벤트 파밍</TabsTrigger>
          <TabsTrigger className="min-h-11" value="probability"><Sparkles />소환 확률</TabsTrigger>
        </TabsList>
        <TabsContent value="catalog" forceMount className={tab === "catalog" ? undefined : "hidden"}>
          {catalog ? (
            <FgoCatalogPanel
              catalog={catalog}
              data={account.data}
              disabled={disabled}
              onAdd={add}
              onDetail={setSelected}
            />
          ) : catalogError ? (
            <FgoError
              message={catalogError}
              onRetry={() => {
                setCatalogError("");
                setCatalogAttempt((value) => value + 1);
              }}
            />
          ) : (
            <p
              role="status"
              className="py-20 text-center text-muted-foreground"
            >
              영령과 개념예장 도감을 불러오는 중…
            </p>
          )}
        </TabsContent>
        <TabsContent value="owned">
          {catalog && loaded ? (
            <FgoOwnedPanel
              catalog={catalog}
              data={account.data}
              disabled={disabled}
              onChange={changeData}
              onDetail={setSelected}
            />
          ) : (
            <p className="py-10 text-center text-muted-foreground">
              도감과 보유 정보가 준비되면 편집할 수 있어요.
            </p>
          )}
        </TabsContent>
        <TabsContent value="plan">
          {!loaded ? (
            <p
              role="status"
              className="py-10 text-center text-muted-foreground"
            >
              보유 정보를 불러온 뒤 육성 비용을 계산합니다.
            </p>
          ) : (
            <FgoPlanPanel
              plan={plan}
              loading={detailLoading && Boolean(ownedIds)}
              error={detailError}
              onRetry={() => setDetailAttempt((value) => value + 1)}
              onFarm={(need) => {
                setFarmNeed(need);
                setTab("inventory");
                if (!farm) void loadFarm();
              }}
            />
          )}
        </TabsContent>
        <TabsContent value="inventory">
          {catalog && loaded ? (
            <FgoInventoryPanel
              catalog={catalog}
              data={account.data}
              disabled={disabled}
              onChange={changeData}
              plan={plan}
              farm={farm}
              farmLoading={farmLoading}
              farmError={farmError}
              onLoadFarm={() => void loadFarm()}
              selectedNeed={farmNeed}
            />
          ) : (
            <p className="py-10 text-center text-muted-foreground">
              도감과 보유 정보가 준비되면 창고를 편집할 수 있어요.
            </p>
          )}
        </TabsContent>
        <TabsContent value="calendar" forceMount className={tab === "calendar" ? undefined : "hidden"}>
          <FgoCalendarPanel region={region} catalog={catalog} planning={account.data.summonPlanning} disabled={disabled} active={tab === "calendar"} onChange={(summonPlanning) => changeData({ ...account.data, summonPlanning })} onAddTarget={addSummonTarget} />
        </TabsContent>
        <TabsContent value="summon" forceMount className={tab === "summon" ? undefined : "hidden"}>
          {summonNotice && <p role="status" className="mb-4 rounded-lg bg-blue-50 p-3 text-sm text-blue-900 dark:bg-blue-950/40 dark:text-blue-200">{summonNotice}</p>}
          <FgoSummonPlanner key={accountAttempt} planning={account.data.summonPlanning} disabled={disabled} onChange={(summonPlanning) => changeData({ ...account.data, summonPlanning })} onInputValidityChange={setSummonInputValid} />
        </TabsContent>
        <TabsContent value="battle" forceMount className={tab === "battle" ? undefined : "hidden"}>
          <p className="mb-4 text-xs text-muted-foreground">계산 입력도 ‘변경 저장’으로 계정에 보관됩니다. 서버별로 구분되며 입력 오류가 있는 원문도 저장할 수 있습니다.</p>
          {catalog && loaded && visitedTools.includes("battle") && <fieldset disabled={disabled} className="min-w-0" key={accountAttempt}><FgoBattlePlanner region={region} catalog={catalog} /></fieldset>}
        </TabsContent>
        <TabsContent value="event" forceMount className={tab === "event" ? undefined : "hidden"}>
          <p className="mb-4 text-xs text-muted-foreground">계산 입력도 ‘변경 저장’으로 계정에 보관됩니다. 서버별로 구분되며 입력 오류가 있는 원문도 저장할 수 있습니다.</p>
          {catalog && loaded && visitedTools.includes("event") && <fieldset disabled={disabled} className="min-w-0" key={accountAttempt}><FgoEventPlanner region={region} catalog={catalog} /></fieldset>}
        </TabsContent>
        <TabsContent value="probability" forceMount className={tab === "probability" ? undefined : "hidden"}>
          <p className="mb-4 text-xs text-muted-foreground">계산 입력도 ‘변경 저장’으로 계정에 보관됩니다. 서버별로 구분되며 입력 오류가 있는 원문도 저장할 수 있습니다.</p>
          {catalog && loaded && visitedTools.includes("probability") && <fieldset disabled={disabled} className="min-w-0" key={accountAttempt}><FgoSummonProbability region={region} catalog={catalog} /></fieldset>}
        </TabsContent>
      </Tabs>
      </FgoCalculatorDraftProvider>
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-xs text-muted-foreground">
        <div className="space-y-1">
          <p>
            게임 데이터 ·{" "}
            <a
              href="https://api.atlasacademy.io/docs"
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-4"
            >
              Atlas Academy
            </a>{" "}
            / 드롭 통계 ·{" "}
            <a
              href="https://github.com/chaldea-center/chaldea-data/blob/main/dist/dropData.json"
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-4"
            >
              Chaldea community
            </a>
          </p>
          <p>
            도감 갱신{" "}
            {catalog
              ? new Date(catalog.fetchedAt).toLocaleString("ko-KR")
              : "확인 중"}{" "}
            · 보유 기록{" "}
            {account.updatedAt
              ? new Date(account.updatedAt).toLocaleString("ko-KR")
              : "아직 저장 전"}
          </p>
          <Link
            href="/games"
            className="inline-block underline underline-offset-4"
            onClick={(event) => {
              if (pending) {
                event.preventDefault();
                ask(
                  "저장하지 않은 변경을 버리고 게임 목록으로 이동할까요?",
                  () => discardAndNavigate(() => router.push("/games")),
                );
              }
            }}
          >
            게임 목록으로
          </Link>
        </div>
        <Link
          href="/games/workspaces/fate-grand-order?view=records"
          className="underline underline-offset-4"
          onClick={(event) => {
            if (pending) {
              event.preventDefault();
              ask("저장하지 않은 변경을 버리고 이전 기록으로 이동할까요?", () =>
                discardAndNavigate(() =>
                  router.push(
                    "/games/workspaces/fate-grand-order?view=records",
                  ),
                ),
              );
            }
          }}
        >
          이전 관리 기록 ({legacyRecordCount})
        </Link>
      </footer>
      {confirmation}
      {selected && (
        <FgoDetailDialog
          key={`${region}-${selected.kind}-${selected.id}`}
          entity={selected}
          region={region}
          owned={(selected.kind === "servant"
            ? account.data.servants
            : account.data.equips
          ).some((entry) => entry.id === selected.id)}
          disabled={disabled}
          onAdd={() => add(selected)}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}
