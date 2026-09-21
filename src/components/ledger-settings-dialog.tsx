"use client";

import { Loader2, Pencil, Plus, Settings2, Sparkles, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import {
  AGGREGATION_STATUS_LABELS,
  CATEGORIES,
  CLASSIFICATION_RULE_KIND_LABELS,
  CLASSIFICATION_RULE_TARGET_LABELS,
  PAYMENT_METHOD_LABELS,
  addMonths,
  getAccountingMonthKey,
  getLedgerBudget,
  monthLabel,
  formatCurrency,
  createClassificationRuleId,
  createMerchantAliasId,
  type Category,
  type ClassificationRule,
  type ClassificationRuleKind,
  type ClassificationRuleTarget,
  type EntryAggregationStatus,
  type EntryPaymentMethod,
  type LedgerState,
  type MerchantAlias,
} from "@/modules/ledger/domain";

type RuleForm = {
  keyword: string;
  target: ClassificationRuleTarget;
  kind: ClassificationRuleKind;
  category: Category;
  aggregationStatus: EntryAggregationStatus;
  paymentMethod: EntryPaymentMethod | "keep";
  priority: number;
};

type AliasForm = { alias: string; canonical: string; priority: number };

type ClassificationPreview = {
  id: string;
  title: string;
  date: string;
  protected: boolean;
  before: { category: Category; aggregationStatus: EntryAggregationStatus; paymentMethod: EntryPaymentMethod };
  after: { category: Category; aggregationStatus: EntryAggregationStatus; paymentMethod: EntryPaymentMethod };
};

const EMPTY_RULE: RuleForm = {
  keyword: "",
  target: "all",
  kind: "all",
  category: "기타",
  aggregationStatus: "included",
  paymentMethod: "keep",
  priority: 10,
};

const EMPTY_ALIAS: AliasForm = { alias: "", canonical: "", priority: 10 };

export function LedgerSettingsDialog({ state, selectedMonth = getAccountingMonthKey() }: { state: LedgerState; selectedMonth?: string }) {
  const [open, setOpen] = useState(false);
  const [cashReserve, setCashReserve] = useState(state.cashReserve);
  const cashReserveDirtyRef = useRef(false);
  const [budgetMonth, setBudgetMonth] = useState(selectedMonth);
  const [budgets, setBudgets] = useState(getLedgerBudget(state, selectedMonth).budgets);
  const [excluded, setExcluded] = useState<Category[]>(getLedgerBudget(state, selectedMonth).excludedCategories);
  const [rules, setRules] = useState(state.classificationRules);
  const [aliases, setAliases] = useState(state.merchantAliases);
  const [ruleForm, setRuleForm] = useState<RuleForm>(EMPTY_RULE);
  const [aliasForm, setAliasForm] = useState<AliasForm>(EMPTY_ALIAS);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [previewChanges, setPreviewChanges] = useState<ClassificationPreview[]>([]);
  const [previewToken, setPreviewToken] = useState<string | null>(null);
  const [includeLegacy, setIncludeLegacy] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) return;
    setCashReserve(state.cashReserve);
    cashReserveDirtyRef.current = false;
    selectBudgetMonth(selectedMonth);
    setRules(state.classificationRules);
    setAliases(state.merchantAliases);
    setRuleForm({ ...EMPTY_RULE, priority: highestPriority(state.classificationRules) + 10 });
    setAliasForm({ ...EMPTY_ALIAS, priority: highestPriority(state.merchantAliases) + 10 });
    setEditingRuleId(null);
    setIncludeLegacy(false);
    clearClassificationPreview();
  }

  function selectBudgetMonth(month: string) {
    setBudgetMonth(month);
    const budget = getLedgerBudget(state, month);
    setBudgets(budget.budgets);
    setExcluded(budget.excludedCategories);
  }

  function copyPreviousBudget() {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(budgetMonth)) return;
    const previous = addMonths(budgetMonth, -1);
    const budget = getLedgerBudget(state, previous);
    setBudgets({ ...budget.budgets });
    setExcluded([...budget.excludedCategories]);
    toast.success(`${monthLabel(previous)} 예산을 불러왔습니다. 설정 저장을 누르면 반영됩니다.`);
  }

  function clearClassificationPreview() {
    setPreviewChanges([]);
    setPreviewToken(null);
  }

  function settingsPayload() {
    return {
      budgetMonth,
      ...(cashReserveDirtyRef.current
        ? { cashReserve: Math.max(0, Math.round(cashReserve)) }
        : {}),
      budgets: Object.fromEntries(
        CATEGORIES.map((category) => [category, Math.max(0, Math.round(budgets[category] ?? 0))]),
      ),
      budgetExcludedCategories: excluded,
      classificationRules: rules.map((rule, index) => ({
        ...rule,
        priority: rule.priority ?? (rules.length - index) * 10,
      })),
      merchantAliases: aliases,
    };
  }

  function persistSettings() {
    return requestJson("/api/v1/ledger/settings", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(settingsPayload()),
    }, "가계부 설정을 저장하지 못했습니다.");
  }

  function upsertRule() {
    const keyword = ruleForm.keyword.trim();
    if (!keyword) {
      toast.error("규칙 키워드를 입력해주세요.");
      return;
    }
    const nextRule: ClassificationRule = {
      id: editingRuleId ?? createClassificationRuleId(),
      keyword,
      target: ruleForm.target,
      kind: ruleForm.kind,
      category: ruleForm.category,
      aggregationStatus: ruleForm.aggregationStatus,
      ...(ruleForm.paymentMethod === "keep" ? {} : { paymentMethod: ruleForm.paymentMethod }),
      priority: Math.round(ruleForm.priority),
      createdAt: rules.find((rule) => rule.id === editingRuleId)?.createdAt ?? new Date().toISOString(),
    };
    setRules((current) => (
      editingRuleId
        ? current.map((rule) => (rule.id === editingRuleId ? nextRule : rule))
        : [...current, nextRule]
    ));
    setRuleForm({
      ...EMPTY_RULE,
      priority: Math.max(highestPriority(rules), nextRule.priority ?? 0) + 10,
    });
    setEditingRuleId(null);
    clearClassificationPreview();
  }

  function editRule(rule: ClassificationRule) {
    setEditingRuleId(rule.id);
    setRuleForm({
      keyword: rule.keyword,
      target: rule.target,
      kind: rule.kind,
      category: rule.category,
      aggregationStatus: rule.aggregationStatus,
      paymentMethod: rule.paymentMethod ?? "keep",
      priority: rule.priority ?? 0,
    });
  }

  function addSuggestedRule(suggestion: LedgerState["classificationSuggestions"][number]) {
    setRules((current) => [
      ...current,
      {
        id: createClassificationRuleId(),
        keyword: suggestion.merchantName,
        target: "merchant",
        kind: "expense",
        category: suggestion.category,
        aggregationStatus: suggestion.aggregationStatus,
        paymentMethod: suggestion.paymentMethod,
        priority: highestPriority(current) + 10,
        createdAt: new Date().toISOString(),
      },
    ]);
    clearClassificationPreview();
    toast.success(`${suggestion.merchantName} 추천을 규칙에 추가했습니다.`);
  }

  function addAlias() {
    const alias = aliasForm.alias.trim();
    const canonical = aliasForm.canonical.trim();
    if (!alias || !canonical) {
      toast.error("원본 가맹점명과 표준 이름을 모두 입력해주세요.");
      return;
    }
    const nextAlias: MerchantAlias = {
      id: createMerchantAliasId(),
      alias,
      canonical,
      priority: Math.round(aliasForm.priority),
      createdAt: new Date().toISOString(),
    };
    setAliases((current) => [...current, nextAlias]);
    setAliasForm({
      ...EMPTY_ALIAS,
      priority: Math.max(highestPriority(aliases), nextAlias.priority) + 10,
    });
    clearClassificationPreview();
  }

  function save() {
    startTransition(async () => {
      try {
        await persistSettings();
        toast.success("예산·별칭·분류 규칙을 저장했습니다.");
        setOpen(false);
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "가계부 설정을 저장하지 못했습니다."));
      }
    });
  }

  function previewRetroactiveClassification() {
    startTransition(async () => {
      try {
        await persistSettings();
        const payload = await requestJson<{
          changes?: ClassificationPreview[];
          previewToken?: string;
        }>(
          "/api/v1/ledger/classification/preview",
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ includeLegacy }),
          },
          "분류 소급 적용을 미리보지 못했습니다.",
        );
        setPreviewChanges(payload.changes ?? []);
        setPreviewToken(payload.previewToken ?? null);
        toast.success(`설정을 저장하고 ${(payload.changes ?? []).length}건의 변경을 계산했습니다.`);
      } catch (error) {
        toast.error(getClientRequestMessage(error, "분류 소급 적용을 미리보지 못했습니다."));
      }
    });
  }

  function applyPreviewedClassification() {
    if (previewChanges.length === 0 || !previewToken) return;
    startTransition(async () => {
      try {
        const payload = await requestJson<{ updatedCount?: number }>(
          "/api/v1/ledger/classification/apply",
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ previewToken, includeLegacy }),
          },
          "분류 규칙을 소급 적용하지 못했습니다.",
        );
        toast.success(`${payload.updatedCount ?? 0}건에 분류 규칙을 적용했습니다.`);
        clearClassificationPreview();
        router.refresh();
      } catch (error) {
        clearClassificationPreview();
        toast.error(getClientRequestMessage(error, "분류 규칙을 소급 적용하지 못했습니다."));
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild><Button variant="outline"><Settings2 />예산·규칙</Button></DialogTrigger>
      <DialogContent preventOutsideDismiss className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader><DialogTitle>예산과 자동분류 규칙</DialogTitle><DialogDescription>우선순위가 높은 별칭과 규칙부터 적용합니다. 사용자 직접 수정값은 소급 적용에서 보호됩니다.</DialogDescription></DialogHeader>
        <Tabs defaultValue="budget">
          <TabsList><TabsTrigger value="budget">예산</TabsTrigger><TabsTrigger value="rules">자동분류</TabsTrigger><TabsTrigger value="aliases">가맹점 별칭</TabsTrigger></TabsList>
          <TabsContent value="budget" className="space-y-4 pt-2">
            <div className="flex flex-wrap items-end gap-3" role="group" aria-label="예산 회계월">
              <div className="min-w-28 flex-1 space-y-2"><Label htmlFor="budget-year">예산 연도</Label><Select value={budgetMonth.slice(0, 4)} onValueChange={(year) => selectBudgetMonth(`${year}-${budgetMonth.slice(5, 7)}`)}><SelectTrigger id="budget-year" className="w-full"><SelectValue /></SelectTrigger><SelectContent>{Array.from(new Set([...Array.from({ length: 121 }, (_, index) => String(Number(selectedMonth.slice(0, 4)) - 100 + index)), ...Object.keys(state.monthlyBudgets ?? {}).map((month) => month.slice(0, 4))])).sort().map((year) => <SelectItem key={year} value={year}>{year}년</SelectItem>)}</SelectContent></Select></div>
              <div className="min-w-24 flex-1 space-y-2"><Label htmlFor="budget-month">예산 월</Label><Select value={budgetMonth.slice(5, 7)} onValueChange={(month) => selectBudgetMonth(`${budgetMonth.slice(0, 4)}-${month}`)}><SelectTrigger id="budget-month" className="w-full"><SelectValue /></SelectTrigger><SelectContent>{Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, "0")).map((month) => <SelectItem key={month} value={month}>{Number(month)}월</SelectItem>)}</SelectContent></Select></div>
              <Button type="button" variant="outline" onClick={copyPreviousBudget}>지난달 예산 복사</Button>
            </div>
            <p className="text-xs text-muted-foreground">선택한 회계월의 예산만 저장합니다. 저장 이력이 없는 달은 기본 예산을 사용합니다.</p>
            {Object.keys(state.monthlyBudgets ?? {}).length > 0 && <section className="space-y-2" aria-label="월별 예산 이력"><p className="text-sm font-medium">예산 이력</p><div className="flex flex-wrap gap-2">{Object.entries(state.monthlyBudgets ?? {}).sort(([a], [b]) => b.localeCompare(a)).map(([month, budget]) => <Button type="button" key={month} variant={month === budgetMonth ? "secondary" : "outline"} size="sm" onClick={() => selectBudgetMonth(month)}>{monthLabel(month)} · {formatCurrency(CATEGORIES.filter((category) => !budget.excludedCategories.includes(category)).reduce((sum, category) => sum + budget.budgets[category], 0))}</Button>)}</div></section>}
            <div className="space-y-2"><Label htmlFor="cash-reserve">기초 현금</Label><Input id="cash-reserve" type="number" min="0" step="1" value={cashReserve} onChange={(event) => { setCashReserve(Number(event.target.value)); cashReserveDirtyRef.current = true; }} /></div>
            <div className="grid gap-2 sm:grid-cols-2">
              {CATEGORIES.map((category) => {
                const isExcluded = excluded.includes(category);
                return <div key={category} className="rounded-lg border p-3"><div className="mb-2 flex items-center justify-between gap-2"><Label htmlFor={`budget-${category}`}>{category}</Label><label className="flex items-center gap-1.5 text-xs text-muted-foreground"><Checkbox checked={isExcluded} onCheckedChange={(value) => setExcluded((current) => value === true ? [...new Set([...current, category])] : current.filter((item) => item !== category))} />예산 제외</label></div><Input id={`budget-${category}`} type="number" min="0" step="1" disabled={isExcluded} value={budgets[category] ?? 0} onChange={(event) => setBudgets((current) => ({ ...current, [category]: Number(event.target.value) }))} /></div>;
              })}
            </div>
          </TabsContent>
          <TabsContent value="rules" className="space-y-4 pt-2">
            <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-2 sm:col-span-2 lg:col-span-1"><Label htmlFor="rule-keyword">키워드</Label><Input id="rule-keyword" value={ruleForm.keyword} onChange={(event) => setRuleForm((current) => ({ ...current, keyword: event.target.value }))} /></div>
              <RuleSelect label="검색 대상" value={ruleForm.target} options={CLASSIFICATION_RULE_TARGET_LABELS} onChange={(value) => setRuleForm((current) => ({ ...current, target: value as ClassificationRuleTarget }))} />
              <RuleSelect label="거래 구분" value={ruleForm.kind} options={CLASSIFICATION_RULE_KIND_LABELS} onChange={(value) => setRuleForm((current) => ({ ...current, kind: value as ClassificationRuleKind }))} />
              <RuleSelect label="카테고리" value={ruleForm.category} options={Object.fromEntries(CATEGORIES.map((category) => [category, category]))} onChange={(value) => setRuleForm((current) => ({ ...current, category: value as Category }))} />
              <RuleSelect label="집계" value={ruleForm.aggregationStatus} options={AGGREGATION_STATUS_LABELS} onChange={(value) => setRuleForm((current) => ({ ...current, aggregationStatus: value as EntryAggregationStatus }))} />
              <RuleSelect label="결제수단" value={ruleForm.paymentMethod} options={{ keep: "기존 유지", ...PAYMENT_METHOD_LABELS }} onChange={(value) => setRuleForm((current) => ({ ...current, paymentMethod: value as RuleForm["paymentMethod"] }))} />
              <div className="space-y-2"><Label htmlFor="rule-priority">우선순위</Label><Input id="rule-priority" type="number" step="1" value={ruleForm.priority} onChange={(event) => setRuleForm((current) => ({ ...current, priority: Number(event.target.value) }))} /></div>
              <div className="flex items-end gap-2 sm:col-span-2"><Button type="button" onClick={upsertRule}>{editingRuleId ? <Pencil /> : <Plus />}{editingRuleId ? "규칙 수정" : "규칙 추가"}</Button>{editingRuleId && <Button type="button" variant="ghost" onClick={() => { setEditingRuleId(null); setRuleForm({ ...EMPTY_RULE, priority: highestPriority(rules) + 10 }); }}>취소</Button>}</div>
            </div>

            {state.classificationSuggestions.length > 0 && <section className="space-y-2"><div className="flex items-center gap-2 text-sm font-medium"><Sparkles className="size-4" />과거 수정 이력 추천</div>{state.classificationSuggestions.slice(0, 5).map((suggestion) => <div key={`${suggestion.merchantKey}-${suggestion.category}`} className="flex items-center gap-2 rounded-lg bg-muted p-3 text-xs"><div className="min-w-0 flex-1"><p className="truncate font-medium">{suggestion.merchantName} → {suggestion.category}</p><p className="text-muted-foreground">같은 분류 {suggestion.sampleCount}회</p></div><Button type="button" size="sm" variant="outline" onClick={() => addSuggestedRule(suggestion)}>규칙 추가</Button></div>)}</section>}

            <div className="space-y-2">
              {rules.length === 0 ? <p className="rounded-lg bg-muted p-4 text-sm text-muted-foreground">등록된 규칙이 없습니다.</p> : [...rules].sort((left, right) => (right.priority ?? 0) - (left.priority ?? 0)).map((rule) => <div key={rule.id} className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center"><div className="min-w-0 flex-1"><p className="font-medium"><Badge variant="outline" className="mr-2">우선 {rule.priority ?? 0}</Badge>“{rule.keyword}” → {rule.category}</p><p className="mt-1 text-xs text-muted-foreground">{CLASSIFICATION_RULE_TARGET_LABELS[rule.target]} · {CLASSIFICATION_RULE_KIND_LABELS[rule.kind]} · {AGGREGATION_STATUS_LABELS[rule.aggregationStatus]}{rule.paymentMethod ? ` · ${PAYMENT_METHOD_LABELS[rule.paymentMethod]}` : ""}</p></div><div className="flex gap-1"><Button type="button" size="icon-sm" variant="ghost" aria-label="규칙 수정" onClick={() => editRule(rule)}><Pencil /></Button><Button type="button" size="icon-sm" variant="ghost" aria-label="규칙 삭제" onClick={() => { setRules((current) => current.filter((item) => item.id !== rule.id)); clearClassificationPreview(); }}><Trash2 /></Button></div></div>)}
            </div>

            <section className="space-y-2 rounded-lg border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-medium">기존 거래 소급 적용</p><p className="text-xs text-muted-foreground">현재 규칙을 먼저 저장하고 변경분만 계산합니다. 사용자 직접 수정값과 기존 수동 데이터는 제외합니다.</p></div><Button type="button" variant="outline" disabled={pending} onClick={previewRetroactiveClassification}>{pending && <Loader2 className="animate-spin" />}변경 미리보기</Button></div>
              <label className="flex items-start gap-2 rounded-md bg-muted/60 p-2 text-xs"><Checkbox checked={includeLegacy} onCheckedChange={(value) => { setIncludeLegacy(value === true); clearClassificationPreview(); }} /><span><span className="font-medium">마이그레이션 이전 legacy 거래 포함</span><span className="mt-0.5 block text-muted-foreground">사용자가 직접 수정한 manual 거래는 포함하지 않습니다.</span></span></label>
              {previewChanges.length > 0 && <><div className="max-h-52 divide-y overflow-y-auto rounded-lg bg-muted px-3">{previewChanges.slice(0, 100).map((change) => <div key={change.id} className="flex items-center gap-2 py-2 text-xs"><div className="min-w-0 flex-1"><p className="truncate font-medium">{change.title}{change.protected ? " · legacy" : ""}</p><p className="text-muted-foreground">{change.date} · {change.before.category} → {change.after.category}</p></div><Badge variant="outline">{AGGREGATION_STATUS_LABELS[change.after.aggregationStatus]}</Badge></div>)}</div><Button type="button" disabled={pending || !previewToken} onClick={applyPreviewedClassification}>{pending && <Loader2 className="animate-spin" />}{previewChanges.length}건 적용</Button></>}
              {previewChanges.length === 0 && <p className="text-xs text-muted-foreground">미리보기를 실행하면 실제 저장 전에 변경 대상과 결과를 확인할 수 있습니다.</p>}
            </section>
          </TabsContent>
          <TabsContent value="aliases" className="space-y-4 pt-2">
            <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[1fr_1fr_120px_auto] sm:items-end"><div className="space-y-2"><Label htmlFor="merchant-alias">원본 이름 조각</Label><Input id="merchant-alias" placeholder="예: 스타벅스코리아" value={aliasForm.alias} onChange={(event) => setAliasForm((current) => ({ ...current, alias: event.target.value }))} /></div><div className="space-y-2"><Label htmlFor="merchant-canonical">표준 가맹점명</Label><Input id="merchant-canonical" placeholder="예: 스타벅스" value={aliasForm.canonical} onChange={(event) => setAliasForm((current) => ({ ...current, canonical: event.target.value }))} /></div><div className="space-y-2"><Label htmlFor="alias-priority">우선순위</Label><Input id="alias-priority" type="number" step="1" value={aliasForm.priority} onChange={(event) => setAliasForm((current) => ({ ...current, priority: Number(event.target.value) }))} /></div><Button type="button" onClick={addAlias}><Plus />추가</Button></div>
            <p className="text-xs text-muted-foreground">부분 일치하는 별칭이 여러 개면 우선순위가 높은 표준 이름을 사용합니다. 표준 이름은 fingerprint가 아닌 중복 의심·자동분류에 사용됩니다.</p>
            <div className="space-y-2">{aliases.length === 0 ? <p className="rounded-lg bg-muted p-4 text-sm text-muted-foreground">등록된 가맹점 별칭이 없습니다.</p> : [...aliases].sort((left, right) => right.priority - left.priority).map((alias) => <div key={alias.id} className="flex items-center gap-2 rounded-lg border p-3"><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{alias.alias} → {alias.canonical}</p><p className="text-xs text-muted-foreground">우선순위 {alias.priority}</p></div><Button type="button" size="icon-sm" variant="ghost" aria-label={`${alias.alias} 별칭 삭제`} onClick={() => { setAliases((current) => current.filter((item) => item.id !== alias.id)); clearClassificationPreview(); }}><Trash2 /></Button></div>)}</div>
          </TabsContent>
        </Tabs>
        <DialogFooter><Button onClick={save} disabled={pending || !/^\d{4}-(0[1-9]|1[0-2])$/.test(budgetMonth)}>{pending && <Loader2 className="animate-spin" />}설정 저장</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RuleSelect({ label, value, options, onChange }: { label: string; value: string; options: Record<string, string>; onChange: (value: string) => void }) {
  return <div className="space-y-2"><Label>{label}</Label><Select value={value} onValueChange={onChange}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(options).map(([option, text]) => <SelectItem key={option} value={option}>{text}</SelectItem>)}</SelectContent></Select></div>;
}

function highestPriority(items: ReadonlyArray<{ priority?: number }>) {
  return items.reduce((highest, item) => Math.max(highest, item.priority ?? 0), 0);
}
