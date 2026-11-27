"use client";

import { CalendarDays, ChevronDown, CreditCard, Landmark, Loader2, Pencil, Plus, Trash2, TrendingUp, WalletCards } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition, type MouseEventHandler, type ReactNode } from "react";
import { toast } from "sonner";

import { CreditCardSelect } from "@/components/credit-card-select";
import { IntentPrefetchLink } from "@/components/intent-prefetch-link";
import { LedgerLoanDateNote } from "@/components/ledger-loan-date-note";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { PageHeader } from "@/components/page-header";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { HelpHint } from "@/components/ui/help-hint";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { TooltipProvider } from "@/components/ui/tooltip";
import { pageGuides } from "@/content/page-guides";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import {
  LEDGER_CASHFLOW_KINDS,
  applyCashflowExclusionChange,
  buildCardStatements,
  buildCashflowCalendarDays,
  buildCashflowProjection,
  buildCashflowTableLines,
  getCardPaymentGroupInclusion,
  getCashflowExclusionChange,
  isCashflowExclusionRetained,
  isPlannedCashflowRow,
  type AvailableItem,
  type CashflowCardPaymentGroupLine,
  type CashflowTableLine,
  type CashflowTableRowLine,
  type LedgerCashflowKind,
  normalizeAvailableItems,
  normalizeCashflowExclusions,
} from "@/modules/ledger/cashflow";
import {
  CATEGORIES,
  getAccountingMonthKey,
  getEntryAggregationStatus,
  type LedgerEntry,
  type Category,
  DEFAULT_CARD_PAYMENT_DAY,
  formatCurrency,
  PAYMENT_METHOD_LABELS,
  type LedgerState,
} from "@/modules/ledger/domain";

type LedgerCashflowPlannerProps = {
  state: LedgerState;
  initialItems: AvailableItem[];
  today: string;
  defaultEndDate: string;
};

type AvailableResponse = { items: Parameters<typeof normalizeAvailableItems>[0]; entry?: LedgerEntry };
type ResolutionInput = { action: "cancel" } | { action: "link"; entryId: string } | { action: "convert"; category: Category; account: string; date: string; amount: number };
type ExclusionChange = { add: string[]; remove: string[] };
type PendingExclusionChange = { id: number; change: ExclusionChange | null };

const EXCLUSION_SAVE_ERROR = "제외 설정을 저장하지 못했습니다.";
/** A long horizon has a statement per card and month; the rest stays behind "더 보기". */
const VISIBLE_STATEMENT_LIMIT = 6;

/** One switch per kind of ledger occurrence; every occurrence belongs to exactly one of them. */
const LEDGER_KIND_OPTIONS: Record<LedgerCashflowKind, { label: string; help: string }> = {
  fixed: {
    label: "고정 수입·지출",
    help: "고정 항목에 등록한 반복 수입·지출입니다. 급여, 월세, 구독료 같은 것입니다. 카드로 내는 고정비도 여기에 속하며 카드 결제일에 보유현금에서 빠집니다.",
  },
  loan: {
    label: "대출 납입",
    help: "대출에 등록한 정기 납입과 중도상환, 그리고 분류가 대출인 거래입니다.",
  },
  card: {
    label: "카드 사용분",
    help: "원장에 있는 일반 카드 지출입니다. 동기화한 승인 내역, 직접 입력한 카드 거래, 할부 회차가 해당합니다. 쓴 날 가용현금이 줄고 카드 결제일에 보유현금이 줄어듭니다. 결제분 단위로 고르려면 아래 '카드 결제분'을 쓰세요.",
  },
  "one-off": {
    label: "그 밖의 1회 거래",
    help: "반복되지 않는 현금·계좌 거래 중 날짜가 시작일이거나 그 뒤인 것입니다. 미리 적어 둔 다음 주 경조사비 같은 것입니다. 시작일보다 앞선 현금·계좌 거래는 기초 현금에 이미 들어 있다고 보고 계산하지 않습니다.",
  },
};

const CASHFLOW_WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

export function LedgerCashflowPlanner({
  state,
  initialItems,
  today,
  defaultEndDate,
}: LedgerCashflowPlannerProps) {
  const [items, setItems] = useState(initialItems);
  const [createdEntries, setCreatedEntries] = useState<LedgerEntry[]>([]);
  const [addingItem, setAddingItem] = useState(false);
  const [resolutionTarget, setResolutionTarget] = useState<AvailableItem | null>(null);
  const router = useRouter();
  const currentState = useMemo(() => ({ ...state, entries: [...state.entries, ...createdEntries.filter((entry) => !state.entries.some((saved) => saved.id === entry.id))] }), [state, createdEntries]);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(defaultEndDate < today ? today : defaultEndDate);
  const [openingBalance, setOpeningBalance] = useState(state.cashReserve);
  const savedOpeningBalanceRef = useRef(state.cashReserve);
  const [savingOpeningBalance, setSavingOpeningBalance] = useState(false);
  // A what-if filter of this screen only; per-item and per-statement exclusions are what is saved.
  const [includedKinds, setIncludedKinds] = useState<readonly LedgerCashflowKind[]>(LEDGER_CASHFLOW_KINDS);
  const [showAllStatements, setShowAllStatements] = useState(false);
  // The list the server last confirmed, plus the changes still being saved. A failed change is
  // simply dropped, so the screen can never keep a state the server did not accept.
  const [confirmedExclusions, setConfirmedExclusions] = useState(() => state.cashflowExclusions ?? []);
  const [pendingExclusionChanges, setPendingExclusionChanges] = useState<PendingExclusionChange[]>([]);
  const exclusions = useMemo(
    () => pendingExclusionChanges.reduce<string[]>(
      (current, { change }) => change ? applyCashflowExclusionChange(current, change, today) : [],
      confirmedExclusions,
    ),
    [confirmedExclusions, pendingExclusionChanges, today],
  );
  // Saves run one at a time so the server applies rapid toggles in the order they were made.
  const exclusionSaves = useRef({ queue: Promise.resolve(), nextId: 0, waiting: 0, saved: false });
  const [expandedGroups, setExpandedGroups] = useState<ReadonlySet<string>>(() => new Set());
  const [resetExclusionsOpen, setResetExclusionsOpen] = useState(false);
  const resetExclusionsTriggerRef = useRef<HTMLButtonElement | null>(null);
  const tableRegionRef = useRef<HTMLDivElement | null>(null);
  const [editingItem, setEditingItem] = useState<AvailableItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AvailableItem | null>(null);
  const deleteTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [pending, startTransition] = useTransition();

  const projection = useMemo(
    () => buildCashflowProjection({
      state: currentState,
      items,
      startDate,
      endDate,
      openingBalance,
      includedLedgerKinds: includedKinds,
      excludedSourceIds: exclusions,
    }),
    [endDate, exclusions, includedKinds, items, openingBalance, startDate, currentState],
  );
  const {
    rows,
    excludedRows,
    pendingCardPayments,
    excludedPendingCardPayments,
    summary,
    startDate: normalizedStart,
    endDate: normalizedEnd,
    openingCardOutstanding,
  } = projection;
  const tableLines = useMemo(() => buildCashflowTableLines(rows, excludedRows), [excludedRows, rows]);
  // Charges paid after the end date have no row in the range, yet they lower available cash.
  const pendingLines = useMemo(
    () => buildCashflowTableLines(pendingCardPayments, excludedPendingCardPayments),
    [excludedPendingCardPayments, pendingCardPayments],
  );
  // What is saved must not depend on the kind switches, which only filter this view. So the
  // statement list and the count of exclusions read every kind: switching a statement off
  // always takes out the whole statement, including charges of a kind that is hidden now.
  const everyKind = includedKinds.length === LEDGER_CASHFLOW_KINDS.length;
  const wholeProjection = useMemo(
    () => everyKind ? projection : buildCashflowProjection({
      state: currentState, items, startDate, endDate, openingBalance, excludedSourceIds: exclusions,
    }),
    [currentState, endDate, everyKind, exclusions, items, openingBalance, projection, startDate],
  );
  // Listed up front so a whole month's card bill can be taken out without looking for its row.
  // A statement made of manual plans only has nothing to exclude, so it is not listed.
  const cardStatements = useMemo(
    () => [
      ...buildCardStatements(wholeProjection.rows, wholeProjection.excludedRows).map((statement) => ({ statement, afterHorizon: false })),
      ...buildCardStatements(wholeProjection.pendingCardPayments, wholeProjection.excludedPendingCardPayments).map((statement) => ({ statement, afterHorizon: true })),
    ].flatMap((item) => {
      const inclusion = getCardPaymentGroupInclusion(item.statement);
      return inclusion === null ? [] : [{ ...item, inclusion }];
    }),
    [wholeProjection],
  );
  const excludedInRange = useMemo(
    () => new Set([...wholeProjection.excludedRows, ...wholeProjection.excludedPendingCardPayments].map((row) => row.sourceId)).size,
    [wholeProjection],
  );
  const calendarDays = useMemo(
    () => buildCashflowCalendarDays(
      rows,
      normalizedStart,
      normalizedEnd,
      openingBalance,
      openingCardOutstanding,
      today,
    ),
    [normalizedEnd, normalizedStart, openingBalance, openingCardOutstanding, rows, today],
  );

  function persist(url: string, method: string, body: unknown, successMessage: string, onSuccess?: () => void) {
    startTransition(async () => {
      try {
        const payload = await requestJson<AvailableResponse>(url, {
          method, headers: { "content-type": "application/json" }, body: JSON.stringify(body),
        }, "가용현금 항목을 저장하지 못했습니다.");
        if (!payload.items) throw new Error("Missing available cash items");
        setItems(normalizeAvailableItems(payload.items, today));
        if (payload.entry) setCreatedEntries((current) => [...current.filter((entry) => entry.id !== payload.entry!.id), payload.entry!]);
        setEditingItem(null);
        setAddingItem(false);
        onSuccess?.();
        toast.success(successMessage);
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "가용현금 항목을 저장하지 못했습니다."));
      }
    });
  }

  function saveItem(item: AvailableItem) {
    const exists = items.some((current) => current.id === item.id);
    persist(exists ? `/api/v1/ledger/available/${encodeURIComponent(item.id)}` : "/api/v1/ledger/available", exists ? "PUT" : "POST", item, exists ? "예정 항목을 수정했습니다." : "예정 항목을 추가했습니다.");
  }

  function resolveItem(item: AvailableItem, input: ResolutionInput) {
    persist(`/api/v1/ledger/available/${encodeURIComponent(item.id)}`, "PATCH", input, input.action === "cancel" ? "계획을 취소했습니다." : "실제 거래로 반영했습니다. 예정 금액은 중복 집계하지 않습니다.", () => { setResolutionTarget(null); setDeleteTarget(null); });
  }

  /** `null` clears every saved exclusion. The projection updates at once and is saved in order. */
  function changeExclusions(requested: ExclusionChange | null) {
    const shown = new Set(exclusions);
    const change = requested && {
      add: requested.add.filter((key) => !shown.has(key)),
      remove: requested.remove.filter((key) => shown.has(key)),
    };
    if (change?.add.some((key) => !isCashflowExclusionRetained(key, today))) {
      // The server drops such keys again, so the checkbox would silently not move.
      toast.error("1년 넘게 지난 항목은 계산 제외를 저장할 수 없습니다.");
      return;
    }
    if (change ? change.add.length + change.remove.length === 0 : exclusions.length === 0) return;

    const saves = exclusionSaves.current;
    const id = saves.nextId += 1;
    saves.waiting += 1;
    setPendingExclusionChanges((current) => [...current, { id, change }]);
    saves.queue = saves.queue.then(async () => {
      try {
        const payload = await requestJson<{ exclusions?: unknown } | null>(
          "/api/v1/ledger/cashflow-exclusions",
          change
            ? { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(change) }
            : { method: "DELETE" },
          EXCLUSION_SAVE_ERROR,
        );
        // The server's list is the truth; it also carries changes made in another tab.
        setConfirmedExclusions((current) => Array.isArray(payload?.exclusions)
          ? normalizeCashflowExclusions(payload.exclusions)
          : change ? applyCashflowExclusionChange(current, change, today) : []);
        saves.saved = true;
      } catch (error) {
        toast.error(getClientRequestMessage(error, EXCLUSION_SAVE_ERROR));
      } finally {
        setPendingExclusionChanges((current) => current.filter((pendingChange) => pendingChange.id !== id));
        saves.waiting -= 1;
        if (saves.waiting === 0 && saves.saved) {
          saves.saved = false;
          // Other screens and a later Back navigation must not reuse the previous projection.
          router.refresh();
        }
      }
    });
  }

  /** `afterHorizon` lines are paid after the end date, so they carry no balance of the range. */
  function renderLines(lines: CashflowTableLine[], afterHorizon: boolean) {
    const renderRow = (rowLine: CashflowTableRowLine, nested = false) => {
      const { row } = rowLine;
      const findItem = () => items.find((candidate) => candidate.id === row.sourceId);
      return (
        <CashflowTableRow
          key={rowLine.key}
          line={rowLine}
          nested={nested}
          afterHorizon={afterHorizon}
          pending={pending}
          onIncludedChange={(included) => changeExclusions(getCashflowExclusionChange([row], included))}
          onResolve={() => { const item = findItem(); if (item) setResolutionTarget(item); }}
          onEdit={() => { const item = findItem(); if (item) setEditingItem(item); }}
          onDelete={(event) => removeItem(row.sourceId, event.currentTarget)}
        />
      );
    };
    return lines.flatMap((line) => {
      if (line.type === "row") return [renderRow(line)];
      const expanded = expandedGroups.has(line.key);
      return [
        <CashflowCardPaymentGroupRow
          key={line.key}
          line={line}
          expanded={expanded}
          afterHorizon={afterHorizon}
          onExpandedChange={(next) => setGroupExpanded(line.key, next)}
          onIncludedChange={(included) => changeExclusions(getCashflowExclusionChange(line.children.map((child) => child.row), included))}
        />,
        ...(expanded ? line.children.map((child) => renderRow(child, true)) : []),
      ];
    });
  }

  function setGroupExpanded(key: string, expanded: boolean) {
    setExpandedGroups((current) => {
      const next = new Set(current);
      if (expanded) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  async function persistOpeningBalance() {
    const nextBalance = Math.max(0, Math.round(openingBalance));
    setOpeningBalance(nextBalance);
    if (nextBalance === savedOpeningBalanceRef.current || savingOpeningBalance) return;

    setSavingOpeningBalance(true);
    try {
      const payload = await requestJson<{ cashReserve?: number }>(
        "/api/v1/ledger/settings",
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ cashReserve: nextBalance }),
        },
        "기초 현금을 저장하지 못했습니다.",
      );
      if (typeof payload.cashReserve !== "number") throw new Error("Missing cash reserve");
      savedOpeningBalanceRef.current = payload.cashReserve;
      setOpeningBalance(payload.cashReserve);
      toast.success("기초 현금을 저장했습니다.");
    } catch (error) {
      toast.error(getClientRequestMessage(error, "기초 현금을 저장하지 못했습니다."));
    } finally {
      setSavingOpeningBalance(false);
    }
  }

  function removeItem(itemId: string, trigger: HTMLButtonElement) {
    const item = items.find((candidate) => candidate.id === itemId);
    if (item) {
      deleteTriggerRef.current = trigger;
      setDeleteTarget(item);
    }
  }

  function closeDeleteConfirmation() {
    setDeleteTarget(null);
    requestAnimationFrame(() => deleteTriggerRef.current?.focus());
  }

  function confirmRemoveItem() {
    if (!deleteTarget) return;
    resolveItem(deleteTarget, { action: "cancel" });
  }

  return (
    <TooltipProvider>
      <PageHeader
        eyebrow="가계 · 현금흐름"
        title="가용현금"
        description="현금성 항목은 발생일에, 카드 항목은 결제일에 반영해 날짜별 보유현금과 가용현금을 계산합니다."
        guide={pageGuides.ledgerCashflow}
        actions={<><Button variant="outline" asChild><IntentPrefetchLink href="/ledger/cashflow/scenarios">시나리오 비교</IntentPrefetchLink></Button><Button disabled={pending} onClick={() => setAddingItem(true)}><Plus />예정 항목</Button></>}
      />
      <Card className="mb-4">
        <CardContent className="space-y-5 pt-0">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field
              label="시작일"
              id="cashflow-start"
              help="계산을 시작하는 날입니다. 이날보다 앞선 현금·계좌 거래는 기초 현금에 이미 들어 있다고 보고, 아직 결제되지 않은 카드 사용분만 미결제 카드로 가져옵니다. 이날 날짜의 거래는 계산에 넣습니다."
            >
              <DatePicker id="cashflow-start" value={startDate} onValueChange={setStartDate} required />
            </Field>
            <Field
              label="종료일"
              id="cashflow-end"
              help="이날까지의 잔액 흐름을 계산합니다. 기본값은 이번 회계월 말(13일)입니다. 이날 뒤에 결제되는 카드 사용분은 표 아래 '기간 이후 카드 결제'에 따로 나옵니다."
            >
              <DatePicker id="cashflow-end" value={endDate} onValueChange={setEndDate} required />
            </Field>
            <Field
              label="기초 현금"
              id="cashflow-opening"
              help="시작일에 가지고 있는 현금·통장 잔액입니다. 직접 입력하며 입력한 값은 저장됩니다. 통장 동기화 잔액을 자동으로 가져오지는 않습니다."
            >
              <Input id="cashflow-opening" type="number" min="0" step="1" value={openingBalance} disabled={savingOpeningBalance} onChange={(event) => setOpeningBalance(Number(event.target.value))} onBlur={() => void persistOpeningBalance()} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
            </Field>
          </div>

          <div role="group" aria-labelledby="cashflow-ledger-kinds" data-cashflow-ledger-kinds>
            <div className="flex items-center gap-0.5">
              <p id="cashflow-ledger-kinds" className="text-sm font-medium">계산에 넣을 원장 항목</p>
              <HelpHint label="계산에 넣을 원장 항목">
                원장에서 자동으로 읽어 오는 항목을 종류별로 넣거나 뺍니다. 직접 추가한 예정 항목은 항상 계산에 들어갑니다. 여기서 끈 종류는 이 화면에서만 빠지고 저장되지 않습니다.
              </HelpHint>
            </div>
            <div className="mt-1 grid gap-x-6 sm:grid-cols-2 xl:grid-cols-4">
              {LEDGER_CASHFLOW_KINDS.map((kind) => (
                <div key={kind} className="flex items-center gap-0.5">
                  <label className="flex min-h-10 items-center gap-2 text-sm sm:min-h-8">
                    <Checkbox
                      checked={includedKinds.includes(kind)}
                      onCheckedChange={(value) => setIncludedKinds((current) =>
                        LEDGER_CASHFLOW_KINDS.filter((item) => item === kind ? value === true : current.includes(item)))}
                    />
                    {LEDGER_KIND_OPTIONS[kind].label}
                  </label>
                  <HelpHint label={LEDGER_KIND_OPTIONS[kind].label}>{LEDGER_KIND_OPTIONS[kind].help}</HelpHint>
                </div>
              ))}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">이 선택은 지금 화면의 계산에만 적용되고 저장되지 않습니다.</p>
          </div>

          {cardStatements.length > 0 && (
            <div role="group" aria-labelledby="cashflow-card-statements" data-cashflow-card-statements>
              <div className="flex items-center gap-0.5">
                <p id="cashflow-card-statements" className="text-sm font-medium">카드 결제분</p>
                <HelpHint label="카드 결제분">
                  카드 한 장이 한 번의 결제일에 청구하는 사용분 묶음입니다. 마감이 13일이고 결제일이 25일인 카드라면 전월 14일~당월 13일 사용분이 25일에 빠집니다. 체크를 끄면 지금 그 결제분에 들어 있는 사용분이 모두 계산에서 빠집니다. 그 뒤에 동기화로 새로 들어온 사용분은 다시 끄기 전까지 계산에 들어갑니다. 건별로 고르려면 아래 계산표에서 결제분을 펼치세요.
                </HelpHint>
              </div>
              <ul id="cashflow-card-statement-list" className="mt-1 grid gap-x-6 lg:grid-cols-2">
                {(showAllStatements ? cardStatements : cardStatements.slice(0, VISIBLE_STATEMENT_LIMIT)).map(({ statement, afterHorizon, inclusion }) => (
                  <li key={statement.key} data-cashflow-statement={statement.key} className="min-w-0">
                    <label className="flex min-h-10 items-center gap-2 py-1 text-sm sm:min-h-8">
                      <Checkbox
                        checked={inclusion}
                        onCheckedChange={(value) => changeExclusions(getCashflowExclusionChange(statement.children.map((child) => child.row), value === true))}
                      />
                      <span className="min-w-0 break-keep [overflow-wrap:anywhere]">
                        <span className="font-medium">{getStatementTitle(statement)}</span>
                        <span className="text-muted-foreground"> · {formatShortDate(statement.date)} 결제 · {describeStatementUsage(statement)} · {describeStatementTotal(statement)}</span>
                        {afterHorizon && <>{" "}<Badge variant="outline" className="align-middle">기간 이후</Badge></>}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              {cardStatements.length > VISIBLE_STATEMENT_LIMIT && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="-ml-2.5"
                  aria-expanded={showAllStatements}
                  aria-controls="cashflow-card-statement-list"
                  onClick={() => setShowAllStatements((shown) => !shown)}
                >
                  {showAllStatements ? "결제분 접기" : `결제분 ${cardStatements.length - VISIBLE_STATEMENT_LIMIT}개 더 보기`}
                </Button>
              )}
              <p className="mt-1 text-xs text-muted-foreground">결제분을 끄면 저장되어 다음 방문과 오늘 화면에도 그대로 적용됩니다. 원장의 집계는 바뀌지 않습니다.</p>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryMetric icon={Landmark} label="최종 보유현금" value={summary.finalCashBalance} />
        <SummaryMetric icon={WalletCards} label="최종 가용현금" value={summary.finalAvailableBalance} detail={`미결제 카드 ${formatCurrency(summary.finalCardOutstanding)}`} />
        <SummaryMetric icon={TrendingUp} label="최저 보유현금" value={summary.minimumCashBalance} detail={summary.minimumCashDate ?? "기간 시작"} />
        <SummaryMetric icon={CreditCard} label="카드 결제 예정" value={summary.cardPayment} />
      </div>

      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>잔액 달력</CardTitle>
            <CardDescription>
              보유현금은 카드 결제일에 감소하고, 가용현금은 카드 사용일부터 미리 확보할 금액을 반영합니다. · 최대 366일
              <span className="sm:hidden"> · 좌우로 밀어 전체 요일 확인</span>
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div
              data-cashflow-calendar-scroll
              role="region"
              aria-label="날짜별 보유현금과 가용현금 달력"
              tabIndex={0}
              className="overflow-x-auto pb-2"
            >
              <div className="min-w-[49rem]">
                <div className="mb-2 grid grid-cols-7 text-center text-xs font-medium text-muted-foreground">
                  {CASHFLOW_WEEKDAYS.map((day) => <span key={day}>{day}</span>)}
                </div>
                <div className="grid grid-cols-7 gap-1.5">
                  {calendarDays.map((day) => day.isPadding ? (
                    <div key={day.key} className="min-h-20" />
                  ) : (
                    // Filled tiles instead of bordered boxes inside the card; only today gets an ink edge.
                    <div
                      key={day.key}
                      data-cashflow-calendar-cell
                      aria-current={day.isToday ? "date" : undefined}
                      className={`min-h-20 rounded-lg bg-muted/50 p-2.5 ${day.isToday ? "ring-1 ring-foreground ring-inset" : ""}`}
                    >
                      <div className="flex justify-between text-xs">
                        <span className="font-medium">{day.day}</span>
                        {day.rowCount > 0 && <Badge variant="outline" className="h-5 px-1.5 text-[10px]">{day.rowCount}</Badge>}
                      </div>
                      <div className="mt-3 space-y-1">
                        <p
                          data-cashflow-calendar-balance
                          aria-label={`${day.key} 보유현금 ${formatCurrency(day.cashBalance)}`}
                          className={`flex items-baseline justify-between gap-1 whitespace-nowrap text-sm font-medium tabular-nums ${day.cashBalance < 0 ? "text-destructive" : "text-foreground"}`}
                        >
                          <span className="text-[10px] font-normal text-muted-foreground">보유</span>
                          <span>{formatCurrency(day.cashBalance)}</span>
                        </p>
                        <p
                          aria-label={`${day.key} 가용현금 ${formatCurrency(day.availableBalance)}`}
                          className={`flex items-baseline justify-between gap-1 whitespace-nowrap text-xs tabular-nums ${day.availableBalance < 0 ? "text-destructive" : "text-muted-foreground"}`}
                        >
                          <span className="text-[10px]">가용</span>
                          <span>{formatCurrency(day.availableBalance)}</span>
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>계산표</CardTitle>
            <CardDescription>
              {rows.length}개 현금 흐름 · 현금성 지출 {formatCurrency(summary.cashExpense)} · 카드 사용 {formatCurrency(summary.cardExpense)} · 원장에서 온 항목은 체크를 끄면 이 계산에서만 빠집니다.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {exclusions.length > 0 && (
              <div data-cashflow-exclusion-summary className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg bg-muted/50 px-3 py-2 text-sm">
                <p className="min-w-0 leading-6">
                  {excludedInRange > 0
                    ? <>이 기간의 원장 항목 <span className="font-medium tabular-nums">{excludedInRange}건</span>을 계산에서 제외했습니다.</>
                    : "이 기간에는 제외한 원장 항목이 없습니다."}
                  {exclusions.length !== excludedInRange && <span className="tabular-nums"> 저장된 제외는 모두 {exclusions.length}건입니다.</span>}
                  <span className="text-muted-foreground"> 원장의 집계와 통계는 그대로입니다.</span>
                </p>
                <Button ref={resetExclusionsTriggerRef} variant="outline" size="sm" disabled={pendingExclusionChanges.length > 0} onClick={() => setResetExclusionsOpen(true)}>
                  {pendingExclusionChanges.length > 0 && <Loader2 className="animate-spin" />}제외 초기화
                </Button>
              </div>
            )}
            <div ref={tableRegionRef} tabIndex={-1} role="group" aria-label="가용현금 계산표" className="@container outline-none">
              <Table>
                <TableHeader><TableRow><TableHead className="w-8"><span className="sr-only">계산 포함</span></TableHead><TableHead>반영일</TableHead><TableHead>항목</TableHead><TableHead>구분</TableHead><TableHead>수단</TableHead><TableHead className="text-right">금액</TableHead><TableHead className="text-right">보유현금</TableHead><TableHead className="text-right">가용현금</TableHead><TableHead /></TableRow></TableHeader>
                <TableBody>
                  {tableLines.length === 0 && pendingLines.length === 0 && (
                    <TableRow><TableCell colSpan={9} className="h-32 text-center text-muted-foreground">계산할 예정 항목이 없습니다.</TableCell></TableRow>
                  )}
                  {renderLines(tableLines, false)}
                  {pendingLines.length > 0 && (
                    <TableRow data-cashflow-after-horizon className="hover:bg-transparent">
                      <TableCell colSpan={9} className="bg-muted/50 py-2.5 text-xs text-muted-foreground">
                        {/* The table scrolls sideways on narrow screens; the note stays inside the visible width (100cqw). */}
                        <p className="sticky left-2 inline-block max-w-[calc(100cqw-1rem)] break-keep whitespace-normal">
                          <span className="font-medium text-foreground">기간 이후 카드 결제</span>
                          {" · "}{normalizedEnd} 뒤에 빠져나가는 미결제 카드 {formatCurrency(summary.finalCardOutstanding)}입니다. 보유현금은 줄지 않지만 가용현금에서는 이미 뺐습니다.
                        </p>
                      </TableCell>
                    </TableRow>
                  )}
                  {renderLines(pendingLines, true)}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </div>

      {items.some((item) => item.status === "linked" || item.status === "cancelled") && <Card className="mt-4"><CardHeader><CardTitle>예정 처리 이력</CardTitle><CardDescription>연결·전환·취소한 예정은 계산에서 제외됩니다. 연결한 실제 거래를 삭제하면 원래 예정으로 돌아갑니다.</CardDescription></CardHeader><CardContent className="divide-y">{items.filter((item) => item.status === "linked" || item.status === "cancelled").map((item) => {
        const entry = currentState.entries.find((candidate) => candidate.id === item.linkedEntryId);
        return <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><div className="min-w-0"><p className="font-medium">{item.name}</p><p className="text-xs text-muted-foreground">{item.date} · 예정 {formatCurrency(item.amount)}</p></div>{entry ? <Button size="content" variant="outline" className="max-w-full text-left text-[0.8rem]" asChild><IntentPrefetchLink href={`/ledger?month=${getAccountingMonthKey(entry.date)}`}>연결 거래 · {entry.title} · {formatCurrency(entry.amount)}</IntentPrefetchLink></Button> : <Badge variant="outline">{item.status === "cancelled" ? "계획 취소" : "거래 연결"}</Badge>}</div>;
      })}</CardContent></Card>}
      {addingItem && <AvailableItemDialog creditCards={state.creditCards} today={today} open onOpenChange={setAddingItem} onSave={saveItem} pending={pending} />}
      {resolutionTarget && <AvailableResolutionDialog item={resolutionTarget} entries={currentState.entries} items={items} pending={pending} onOpenChange={(open) => !open && setResolutionTarget(null)} onResolve={(input) => resolveItem(resolutionTarget, input)} />}
      {editingItem && <AvailableItemDialog creditCards={state.creditCards} today={today} item={editingItem} open onOpenChange={(next) => !next && setEditingItem(null)} onSave={saveItem} onDelete={(event) => removeItem(editingItem.id, event.currentTarget)} pending={pending} />}
      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(open) => { if (!open && !pending) closeDeleteConfirmation(); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{deleteTarget?.name} 계획을 취소할까요?</AlertDialogTitle>
            <AlertDialogDescription>
              예정 처리 이력에 보관하고 가용현금 계산에서 제외합니다. 원장의 실제 거래에는 영향을 주지 않습니다.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>취소</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={pending}
              onClick={(event) => {
                event.preventDefault();
                confirmRemoveItem();
              }}
            >
              {pending ? <><Loader2 className="animate-spin" />처리 중</> : "계획 취소"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={resetExclusionsOpen} onOpenChange={setResetExclusionsOpen}>
        {/* Clearing removes the banner and its trigger, so focus needs somewhere to return to. */}
        <AlertDialogContent onCloseAutoFocus={(event) => {
          if (resetExclusionsTriggerRef.current?.isConnected) return;
          event.preventDefault();
          tableRegionRef.current?.focus();
        }}>
          <AlertDialogHeader>
            <AlertDialogTitle>제외한 항목을 모두 다시 포함할까요?</AlertDialogTitle>
            <AlertDialogDescription>
              저장된 제외 {exclusions.length}건을 해제해 가용현금 계산에 다시 반영합니다. 원장의 거래는 바뀌지 않습니다.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>취소</AlertDialogCancel>
            <AlertDialogAction onClick={() => changeExclusions(null)}>모두 포함</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </TooltipProvider>
  );
}

function AvailableItemDialog({ creditCards, today, item, trigger, open, onOpenChange, onSave, onDelete, pending }: { creditCards: LedgerState["creditCards"]; today: string; item?: AvailableItem; trigger?: ReactNode; open?: boolean; onOpenChange?: (open: boolean) => void; onSave: (item: AvailableItem) => void; onDelete?: MouseEventHandler<HTMLButtonElement>; pending: boolean }) {
  const [internalOpen, setInternalOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<AvailableItem["paymentMethod"]>(
    item?.paymentMethod ?? "cash",
  );
  const [creditCard, setCreditCard] = useState<LedgerState["creditCards"][number] | null>(
    item ? creditCards.find((card) => card.id === item.creditCardId) ?? null : creditCards[0] ?? null,
  );
  const selectedCreditCard = paymentMethod === "credit-card"
    ? creditCards.find((card) => card.id === creditCard?.id) ?? creditCard
    : undefined;
  const controlled = open !== undefined;
  const actualOpen = controlled ? open : internalOpen;
  function setOpen(next: boolean) {
    if (!controlled) setInternalOpen(next);
    if (next) {
      setPaymentMethod(item?.paymentMethod ?? "cash");
      setCreditCard(item ? creditCards.find((card) => card.id === item.creditCardId) ?? null : creditCards[0] ?? null);
    }
    onOpenChange?.(next);
  }
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    onSave({
      id: item?.id ?? `available-${crypto.randomUUID()}`,
      date: String(data.get("date")),
      name: String(data.get("name")).trim(),
      amount: Math.round(Number(data.get("amount"))),
      kind: data.get("kind") === "income" ? "income" : "expense",
      paymentMethod,
      cardPaymentDay:
        paymentMethod === "credit-card"
          ? selectedCreditCard
            ? null
            : Number(data.get("cardPaymentDay") || DEFAULT_CARD_PAYMENT_DAY)
          : null,
      creditCardId: selectedCreditCard?.id ?? null,
      memo: String(data.get("memo") || "").trim() || undefined,
    });
    if (!controlled) setInternalOpen(false);
  }
  return (
    <Dialog open={actualOpen} onOpenChange={setOpen}>
      {!controlled && (
        <DialogTrigger asChild>{trigger ?? <Button><Plus />예정 항목</Button>}</DialogTrigger>
      )}
      <DialogContent preventOutsideDismiss>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{item ? "예정 항목 수정" : "예정 항목 추가"}</DialogTitle>
            <DialogDescription>
              현금·계좌는 발생일에, 신용카드는 지정한 결제일에 보유현금에서 반영됩니다.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <Field label="구분" id="available-kind">
              <Select name="kind" defaultValue={item?.kind ?? "expense"}>
                <SelectTrigger id="available-kind" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="expense">지출</SelectItem><SelectItem value="income">수입</SelectItem></SelectContent>
              </Select>
            </Field>
            <Field label="발생일" id="available-date">
              <DatePicker id="available-date" name="date" required defaultValue={item?.date ?? today} />
            </Field>
          </div>
          <Field label="항목명" id="available-name">
            <Input id="available-name" name="name" required maxLength={100} defaultValue={item?.name} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="금액" id="available-amount">
              <Input id="available-amount" name="amount" type="number" min="0" step="1" required defaultValue={item?.amount} />
            </Field>
            <Field label="수단" id="available-payment">
              <Select
                name="paymentMethod"
                value={paymentMethod}
                onValueChange={(value) => setPaymentMethod(value as AvailableItem["paymentMethod"])}
              >
                <SelectTrigger id="available-payment" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
          </div>
          {paymentMethod === "credit-card" && (
            <div className="space-y-3 rounded-xl bg-muted/50 p-3">
              <Field label="등록 카드" id="available-credit-card">
                <CreditCardSelect
                  id="available-credit-card"
                  creditCards={creditCards}
                  value={creditCard}
                  onValueChange={setCreditCard}
                />
              </Field>
              {selectedCreditCard ? (
                <p className="text-xs leading-5 text-muted-foreground">
                  매월 {selectedCreditCard.statementClosingDay}일 청구 마감 · {selectedCreditCard.paymentDay}일 결제
                </p>
              ) : (
                <Field label="카드 결제일" id="available-card-payment-day">
                  <Input
                    id="available-card-payment-day"
                    name="cardPaymentDay"
                    type="number"
                    min="1"
                    max="31"
                    required
                    defaultValue={item?.cardPaymentDay ?? DEFAULT_CARD_PAYMENT_DAY}
                  />
                </Field>
              )}
            </div>
          )}
          <Field label="메모" id="available-memo">
            <Textarea id="available-memo" name="memo" maxLength={200} defaultValue={item?.memo} />
          </Field>
          <DialogFooter className="sm:justify-between">
            {item && onDelete ? <Button type="button" variant="destructive" onClick={onDelete}><Trash2 />계획 취소</Button> : <span />}
            <Button type="submit" disabled={pending}>{pending ? <Loader2 className="animate-spin" /> : item ? <Pencil /> : <Plus />}{item ? "수정" : "추가"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// Table cells do not wrap, so a long card name must wrap here instead of running into the amount.
// `w-max` keeps the natural width up to the cap; without it a scrolling table squeezes the text.
// Lines break between words, and only a name with no space in it breaks inside the word.
const CARD_SCHEDULE_CLASS = "mt-0.5 w-max max-w-48 break-keep whitespace-normal text-xs text-muted-foreground [overflow-wrap:anywhere]";

function formatCardSchedule(card: { creditCardName?: string; cardStatementClosingDay?: number; cardPaymentDay?: number | null }) {
  const paymentDay = card.cardPaymentDay ?? DEFAULT_CARD_PAYMENT_DAY;
  return card.creditCardName && card.cardStatementClosingDay
    ? `${card.creditCardName} · 마감 ${card.cardStatementClosingDay}일 · 결제 ${paymentDay}일`
    : `직접 설정 · 결제 ${paymentDay}일`;
}

/** A line without a balance says why: it is left out, or it is paid after the end date. */
function BalanceCell({ kind, value, excluded }: { kind: "cash" | "available"; value: number | null; excluded: boolean }) {
  return (
    <TableCell data-cashflow-balance={kind} className={`text-right font-medium tabular-nums ${value !== null && value < 0 ? "text-destructive" : ""}`}>
      {value === null
        ? <><span aria-hidden="true">—</span><span className="sr-only">{excluded ? "계산 제외" : "기간 이후 결제"}</span></>
        : formatCurrency(value)}
    </TableCell>
  );
}

function CashflowTableRow({ line, nested, afterHorizon, onIncludedChange, onEdit, onDelete, onResolve, pending }: { line: CashflowTableRowLine; nested: boolean; afterHorizon: boolean; pending: boolean; onIncludedChange: (included: boolean) => void; onEdit: () => void; onDelete: MouseEventHandler<HTMLButtonElement>; onResolve: () => void }) {
  const { row, excluded } = line;
  const balances = !afterHorizon && isPlannedCashflowRow(row) ? row : null;
  const amountTone = excluded ? "line-through" : row.displayImpact < 0 ? "text-destructive" : "text-emerald-600";
  return (
    <TableRow data-cashflow-row={row.id} data-cashflow-excluded={excluded || undefined} className={excluded ? "text-muted-foreground" : undefined}>
      <TableCell>
        {row.source === "ledger" && (
          <Checkbox
            checked={!excluded}
            onCheckedChange={(value) => onIncludedChange(value === true)}
            aria-label={`${row.name} ${row.occurrenceDate} ${row.eventLabel} 계산 포함`}
          />
        )}
      </TableCell>
      <TableCell data-cashflow-cell="date">
        {row.date}
        {row.eventType === "transaction" ? <LedgerLoanDateNote contractualDate={row.contractualDate} paymentDate={row.date} scheduledDate={row.scheduledDate} /> : null}
      </TableCell>
      {/* The indent comes out of the text width so expanding a statement never widens the table. */}
      <TableCell className={nested ? "pl-8" : undefined}>
        <p className={`${nested ? "max-w-46" : "max-w-52"} truncate font-medium`}>{row.name}</p>
        <p className={`${nested ? "max-w-46" : "max-w-52"} truncate text-xs text-muted-foreground`}>{row.detail}</p>
      </TableCell>
      <TableCell>
        <div className="flex flex-wrap gap-1">
          <Badge variant="outline">{row.sourceLabel}</Badge>
          <Badge variant="secondary">{row.eventLabel}</Badge>
          {excluded && <Badge variant="outline">계산 제외</Badge>}
        </div>
      </TableCell>
      <TableCell>
        <p>{PAYMENT_METHOD_LABELS[row.paymentMethod]}</p>
        {row.paymentMethod === "credit-card" ? <p className={CARD_SCHEDULE_CLASS}>{formatCardSchedule(row)}</p> : null}
      </TableCell>
      <TableCell data-cashflow-cell="amount" className={`text-right tabular-nums ${amountTone}`}>{row.displayImpact > 0 ? "+" : ""}{formatCurrency(row.displayImpact)}</TableCell>
      <BalanceCell kind="cash" value={balances?.runningCashBalance ?? null} excluded={excluded} />
      <BalanceCell kind="available" value={balances?.runningAvailableBalance ?? null} excluded={excluded} />
      <TableCell>
        {row.source === "manual" && (
          <div className="flex items-center">
            <Button variant="outline" size="sm" disabled={pending} onClick={onResolve} aria-label={`${row.name} 실제 거래 처리`}>거래 처리</Button>
            <Button variant="ghost" size="icon-sm" disabled={pending} aria-label={`${row.name} 수정`} onClick={onEdit}><Pencil /></Button>
            <Button variant="ghost" size="icon-sm" disabled={pending} aria-label={`${row.name} 계획 취소`} onClick={onDelete}><Trash2 /></Button>
          </div>
        )}
      </TableCell>
    </TableRow>
  );
}

function CashflowCardPaymentGroupRow({ line, expanded, afterHorizon, onExpandedChange, onIncludedChange }: { line: CashflowCardPaymentGroupLine; expanded: boolean; afterHorizon: boolean; onExpandedChange: (expanded: boolean) => void; onIncludedChange: (included: boolean) => void }) {
  const inclusion = getCardPaymentGroupInclusion(line);
  const title = `${getStatementTitle(line)} 결제`;
  const allExcluded = line.excludedCount === line.children.length;
  const amount = allExcluded ? line.excludedAmount : line.includedAmount;
  return (
    <TableRow data-cashflow-group={line.key} className={allExcluded ? "text-muted-foreground" : undefined}>
      <TableCell>
        {inclusion !== null && (
          <Checkbox
            checked={inclusion}
            onCheckedChange={(value) => onIncludedChange(value === true)}
            aria-label={`${line.date} ${title} ${line.children.length}건 계산 포함`}
          />
        )}
      </TableCell>
      <TableCell data-cashflow-cell="date">{line.date}</TableCell>
      <TableCell>
        <Button
          type="button"
          variant="ghost"
          size="content"
          className="-ml-2 max-w-54 justify-start gap-1.5 px-2 py-1 text-left"
          aria-expanded={expanded}
          aria-label={`${line.date} ${title} 내역`}
          onClick={() => onExpandedChange(!expanded)}
        >
          <ChevronDown aria-hidden="true" className={`text-muted-foreground transition-transform ${expanded ? "" : "-rotate-90"}`} />
          <span className="truncate">{title}</span>
        </Button>
        <p className="pl-5.5 text-xs text-muted-foreground">
          {line.children.length}건{line.excludedCount > 0 ? ` · 제외 ${line.excludedCount}건 ${formatCurrency(line.excludedAmount)}` : ""}
        </p>
      </TableCell>
      <TableCell>
        <div className="flex flex-wrap gap-1">
          <Badge variant="outline">묶음</Badge>
          <Badge variant="secondary">카드 결제</Badge>
          {allExcluded && <Badge variant="outline">계산 제외</Badge>}
        </div>
      </TableCell>
      <TableCell>
        <p>{PAYMENT_METHOD_LABELS["credit-card"]}</p>
        <p className={CARD_SCHEDULE_CLASS}>{formatCardSchedule(line)}</p>
      </TableCell>
      <TableCell data-cashflow-cell="amount" className={`text-right tabular-nums ${allExcluded ? "line-through" : "text-destructive"}`}>
        {/* A zero total must not read as "-₩0". */}
        {formatCurrency(amount === 0 ? 0 : -amount)}
      </TableCell>
      <BalanceCell kind="cash" value={afterHorizon ? null : line.runningCashBalance} excluded={allExcluded} />
      <BalanceCell kind="available" value={afterHorizon ? null : line.runningAvailableBalance} excluded={allExcluded} />
      <TableCell />
    </TableRow>
  );
}

function SummaryMetric({ icon: Icon, label, value, detail }: { icon: typeof CalendarDays; label: string; value: number; detail?: string }) {
  return <Card data-summary-metric={label}><CardContent className="flex items-center justify-between gap-3"><div className="min-w-0"><p className="text-xs text-muted-foreground">{label}</p><p className={`mt-1 break-words text-lg font-semibold tabular-nums ${value < 0 ? "text-destructive" : ""}`}>{formatCurrency(value)}</p>{detail ? <p className="mt-1 text-[11px] text-muted-foreground">{detail}</p> : null}</div><Icon className="size-5 shrink-0 text-muted-foreground" /></CardContent></Card>;
}

function Field({ label, id, help, children }: { label: string; id: string; help?: string; children: ReactNode }) {
  if (!help) return <div className="space-y-2"><Label htmlFor={id}>{label}</Label>{children}</div>;
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-0.5">
        <Label htmlFor={id}>{label}</Label>
        <HelpHint label={label}>{help}</HelpHint>
      </div>
      {children}
    </div>
  );
}

/** A registered card's name, else the statement account it was imported under. */
function getStatementTitle(statement: CashflowCardPaymentGroupLine) {
  return statement.creditCardName ?? statement.cardAccount ?? "카드 미지정";
}

function formatShortDate(date: string) {
  const [, month, day] = date.split("-").map(Number);
  return `${month}/${day}`;
}

/** The billing period when the card's closing day is known, otherwise the dates actually charged. */
function describeStatementUsage(statement: CashflowCardPaymentGroupLine) {
  if (statement.usagePeriod) {
    return `${formatShortDate(statement.usagePeriod.startDate)}~${formatShortDate(statement.usagePeriod.endDate)} 사용분`;
  }
  const dates = statement.children.map((child) => child.row.occurrenceDate).sort();
  const first = dates[0];
  const last = dates[dates.length - 1];
  return first === last ? `${formatShortDate(first)} 사용` : `${formatShortDate(first)}~${formatShortDate(last)} 사용`;
}

function describeStatementTotal(statement: CashflowCardPaymentGroupLine) {
  const total = `${statement.children.length}건 ${formatCurrency(statement.includedAmount + statement.excludedAmount)}`;
  const partlyExcluded = statement.excludedCount > 0 && statement.excludedCount < statement.children.length;
  return partlyExcluded ? `${total} (제외 ${statement.excludedCount}건 ${formatCurrency(statement.excludedAmount)})` : total;
}

function AvailableResolutionDialog({ item, entries, items, pending, onOpenChange, onResolve }: { item: AvailableItem; entries: LedgerEntry[]; items: AvailableItem[]; pending: boolean; onOpenChange: (open: boolean) => void; onResolve: (input: ResolutionInput) => void }) {
  const [action, setAction] = useState<"link" | "convert">("link");
  const [entryId, setEntryId] = useState("");
  const linkedIds = new Set(items.filter((planned) => planned.status === "linked").map((planned) => planned.linkedEntryId));
  const candidates = entries.filter((entry) => entry.repeat === "none" && !entry.loan && entry.settled && entry.kind === item.kind && getEntryAggregationStatus(entry) === "included" && !linkedIds.has(entry.id));
  const actual = candidates.find((entry) => entry.id === entryId);
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (action === "link") {
      if (actual) onResolve({ action, entryId: actual.id });
    } else {
      onResolve({ action, category: String(data.get("category")) as Category, account: String(data.get("account")), date: String(data.get("date")), amount: Number(data.get("amount")) });
    }
  }
  return <Dialog open onOpenChange={onOpenChange}><DialogContent preventOutsideDismiss><form onSubmit={submit} className="space-y-4"><DialogHeader><DialogTitle>{item.name} 실제 거래 처리</DialogTitle><DialogDescription>예정 {formatCurrency(item.amount)}을 계산에서 빼고 실제 거래의 금액·날짜를 한 번 반영합니다.</DialogDescription></DialogHeader>
    <Field label="처리 방식" id="available-resolution-action"><Select value={action} onValueChange={(value) => setAction(value as typeof action)}><SelectTrigger id="available-resolution-action" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="link">기존 실제 거래에 연결</SelectItem><SelectItem value="convert">새 실제 거래로 전환</SelectItem></SelectContent></Select></Field>
    {action === "link" ? <><Field label="실제 거래" id="available-resolution-entry"><SearchableSelect id="available-resolution-entry" value={entryId} onValueChange={setEntryId} options={candidates.map((entry) => ({ value: entry.id, label: `${entry.date} · ${entry.title} · ${formatCurrency(entry.amount)}`, keywords: [entry.account, entry.memo ?? ""] }))} searchPlaceholder="항목·계좌·메모 검색" emptyMessage="연결할 정산 완료 거래가 없습니다." /></Field>{actual && <p className="text-sm text-muted-foreground">{actual.date} · 실제 {formatCurrency(actual.amount)} · 예정 대비 {formatCurrency(actual.amount - item.amount)}</p>}</> : <><div className="grid grid-cols-2 gap-3"><Field label="실제 거래일" id="available-convert-date"><DatePicker id="available-convert-date" name="date" defaultValue={item.date} required /></Field><Field label="실제 금액" id="available-convert-amount"><Input id="available-convert-amount" name="amount" type="number" min="0" max="2147483647" required defaultValue={item.amount} /></Field></div><Field label="거래 카테고리" id="available-convert-category"><Select name="category" defaultValue="기타"><SelectTrigger id="available-convert-category" className="w-full"><SelectValue /></SelectTrigger><SelectContent>{CATEGORIES.map((category) => <SelectItem key={category} value={category}>{category}</SelectItem>)}</SelectContent></Select></Field><Field label="거래 계좌·수단" id="available-convert-account"><Input id="available-convert-account" name="account" required maxLength={200} defaultValue={PAYMENT_METHOD_LABELS[item.paymentMethod]} /></Field><p className="text-xs text-muted-foreground">실제 입출금이 확인된 거래로 원장에 저장합니다. 이미 가져온 거래가 있으면 연결을 선택하세요.</p></>}
    <DialogFooter><Button type="submit" disabled={pending || (action === "link" && !actual)}>{pending && <Loader2 className="animate-spin" />}{action === "link" ? "거래 연결 확정" : "거래 전환 확정"}</Button></DialogFooter>
  </form></DialogContent></Dialog>;
}
