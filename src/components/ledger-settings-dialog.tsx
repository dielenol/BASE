"use client";

import { Loader2, Pencil, Plus, Settings2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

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
  createClassificationRuleId,
  type Category,
  type ClassificationRule,
  type ClassificationRuleKind,
  type ClassificationRuleTarget,
  type EntryAggregationStatus,
  type EntryPaymentMethod,
  type LedgerState,
} from "@/modules/ledger/domain";

type RuleForm = {
  keyword: string;
  target: ClassificationRuleTarget;
  kind: ClassificationRuleKind;
  category: Category;
  aggregationStatus: EntryAggregationStatus;
  paymentMethod: EntryPaymentMethod | "keep";
};

const EMPTY_RULE: RuleForm = {
  keyword: "",
  target: "all",
  kind: "all",
  category: "기타",
  aggregationStatus: "included",
  paymentMethod: "keep",
};

export function LedgerSettingsDialog({ state }: { state: LedgerState }) {
  const [open, setOpen] = useState(false);
  const [cashReserve, setCashReserve] = useState(state.cashReserve);
  const [budgets, setBudgets] = useState(state.budgets);
  const [excluded, setExcluded] = useState<Category[]>(state.budgetExcludedCategories);
  const [rules, setRules] = useState(state.classificationRules);
  const [ruleForm, setRuleForm] = useState<RuleForm>(EMPTY_RULE);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) return;
    setCashReserve(state.cashReserve);
    setBudgets(state.budgets);
    setExcluded(state.budgetExcludedCategories);
    setRules(state.classificationRules);
    setRuleForm(EMPTY_RULE);
    setEditingRuleId(null);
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
      createdAt:
        rules.find((rule) => rule.id === editingRuleId)?.createdAt ?? new Date().toISOString(),
    };
    setRules((current) =>
      editingRuleId
        ? current.map((rule) => (rule.id === editingRuleId ? nextRule : rule))
        : [...current, nextRule],
    );
    setRuleForm(EMPTY_RULE);
    setEditingRuleId(null);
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
    });
  }

  function save() {
    startTransition(async () => {
      try {
        await requestJson("/api/v1/ledger/settings", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            cashReserve: Math.max(0, Math.round(cashReserve)),
            budgets: Object.fromEntries(
              CATEGORIES.map((category) => [category, Math.max(0, Math.round(budgets[category] ?? 0))]),
            ),
            budgetExcludedCategories: excluded,
            classificationRules: rules,
          }),
        }, "가계부 설정을 저장하지 못했습니다.");
        toast.success("예산과 분류 규칙을 저장했습니다.");
        setOpen(false);
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "가계부 설정을 저장하지 못했습니다."));
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild><Button variant="outline"><Settings2 />예산·규칙</Button></DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader><DialogTitle>예산과 자동분류 규칙</DialogTitle><DialogDescription>예산 집계 범위와 파일 가져오기 시 적용할 첫 번째 일치 규칙을 관리합니다.</DialogDescription></DialogHeader>
        <Tabs defaultValue="budget">
          <TabsList><TabsTrigger value="budget">예산</TabsTrigger><TabsTrigger value="rules">자동분류</TabsTrigger></TabsList>
          <TabsContent value="budget" className="space-y-4 pt-2">
            <div className="space-y-2"><Label htmlFor="cash-reserve">기초 현금</Label><Input id="cash-reserve" type="number" min="0" step="1" value={cashReserve} onChange={(event) => setCashReserve(Number(event.target.value))} /></div>
            <div className="grid gap-2 sm:grid-cols-2">
              {CATEGORIES.map((category) => {
                const isExcluded = excluded.includes(category);
                return (
                  <div key={category} className="rounded-lg border p-3">
                    <div className="mb-2 flex items-center justify-between gap-2"><Label htmlFor={`budget-${category}`}>{category}</Label><label className="flex items-center gap-1.5 text-xs text-muted-foreground"><Checkbox checked={isExcluded} onCheckedChange={(value) => setExcluded((current) => value === true ? [...new Set([...current, category])] : current.filter((item) => item !== category))} />예산 제외</label></div>
                    <Input id={`budget-${category}`} type="number" min="0" step="1" disabled={isExcluded} value={budgets[category] ?? 0} onChange={(event) => setBudgets((current) => ({ ...current, [category]: Number(event.target.value) }))} />
                  </div>
                );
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
              <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-3"><Button type="button" onClick={upsertRule}>{editingRuleId ? <Pencil /> : <Plus />}{editingRuleId ? "규칙 수정" : "규칙 추가"}</Button>{editingRuleId && <Button type="button" variant="ghost" onClick={() => { setEditingRuleId(null); setRuleForm(EMPTY_RULE); }}>취소</Button>}</div>
            </div>
            <div className="space-y-2">
              {rules.length === 0 ? <p className="rounded-lg bg-muted p-4 text-sm text-muted-foreground">등록된 규칙이 없습니다.</p> : rules.map((rule, index) => (
                <div key={rule.id} className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1"><p className="font-medium">{index + 1}. “{rule.keyword}” → {rule.category}</p><p className="text-xs text-muted-foreground">{CLASSIFICATION_RULE_TARGET_LABELS[rule.target]} · {CLASSIFICATION_RULE_KIND_LABELS[rule.kind]} · {AGGREGATION_STATUS_LABELS[rule.aggregationStatus]}{rule.paymentMethod ? ` · ${PAYMENT_METHOD_LABELS[rule.paymentMethod]}` : ""}</p></div>
                  <div className="flex gap-1"><Button type="button" size="icon-sm" variant="ghost" aria-label="규칙 수정" onClick={() => editRule(rule)}><Pencil /></Button><Button type="button" size="icon-sm" variant="ghost" aria-label="규칙 삭제" onClick={() => setRules((current) => current.filter((item) => item.id !== rule.id))}><Trash2 /></Button></div>
                </div>
              ))}
            </div>
          </TabsContent>
        </Tabs>
        <DialogFooter><Button onClick={save} disabled={pending}>{pending && <Loader2 className="animate-spin" />}설정 저장</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RuleSelect({ label, value, options, onChange }: { label: string; value: string; options: Record<string, string>; onChange: (value: string) => void }) {
  return <div className="space-y-2"><Label>{label}</Label><Select value={value} onValueChange={onChange}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(options).map(([option, text]) => <SelectItem key={option} value={option}>{text}</SelectItem>)}</SelectContent></Select></div>;
}
