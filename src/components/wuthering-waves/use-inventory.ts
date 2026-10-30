"use client";

import { useEffect, useRef, useState } from "react";
import { z } from "zod";

import { ClientRequestError, getClientRequestMessage, requestJson } from "@/lib/client-request";
import { readWuwaInventory, updateWuwaInventorySchema, wuwaInventoryStateSchema } from "@/modules/wuthering-waves/inventory-schemas";
import { createEmptyWuwaInventory, WUWA_INVENTORY_STAT_KEYS, type WuwaInventory, type WuwaInventoryState } from "@/modules/wuthering-waves/inventory-state";

const endpoint = "/api/v1/wuthering-waves/inventory";
export const wuwaInventoryDraftKey = (userId: string) => `life-os-wuwa-inventory-draft:v1:${userId}`;
const snapshotSchema = z.object({
  version: z.literal(1), draft: wuwaInventoryStateSchema, base: wuwaInventoryStateSchema,
  expectedUpdatedAt: z.iso.datetime().nullable(), blocked: z.boolean(),
}).strict();
type Snapshot = z.infer<typeof snapshotSchema>;
type Recovery = { value: Snapshot | null };
type State = Snapshot & {
  ready: boolean; loaded: boolean; loading: boolean; saving: boolean;
  error: string; notice: string; recovery: Recovery | null; comparison: WuwaInventory | null;
};
type Scope = { userId: string; live: boolean; busy: boolean; state: State; stored: string | null };
const initial = (): State => ({ version: 1, draft: createEmptyWuwaInventory(), base: createEmptyWuwaInventory(), expectedUpdatedAt: null,
  blocked: false, ready: false, loaded: false, loading: false, saving: false, error: "", notice: "", recovery: null, comparison: null });
function equal(a: WuwaInventoryState, b: WuwaInventoryState) {
  // JSONB may reorder object keys; echo order and actual field values still matter.
  return a.version === b.version && a.echoes.length === b.echoes.length && a.echoes.every((left, index) => {
    const { stats: leftStats, ...leftFields } = left;
    const { stats: rightStats, ...rightFields } = b.echoes[index];
    return Object.keys(leftFields).length === Object.keys(rightFields).length
      && Object.entries(leftFields).every(([key, value]) => value === rightFields[key as keyof typeof rightFields])
      && WUWA_INVENTORY_STAT_KEYS.every((key) => leftStats[key] === rightStats[key]);
  });
}
const isDirty = (state: State) => !equal(state.draft, state.base);
const blockedMessage = "저장 결과가 불확실하거나 다른 화면에서 변경되었습니다. 초안을 보존했습니다. 저장한 보관함을 불러온 뒤 서버 내용 사용 또는 내 초안 유지 중 하나를 선택하세요.";

export function useWuwaInventory({ userId }: { userId: string }) {
  const [owner, setOwner] = useState(userId);
  const [state, setState] = useState(initial);
  if (owner !== userId) { setOwner(userId); setState(initial()); }
  const scopeRef = useRef<Scope | null>(null);

  useEffect(() => {
    const scope: Scope = { userId: owner, live: true, busy: false, state: initial(), stored: null };
    scopeRef.current = scope;
    try {
      const raw = window.sessionStorage.getItem(wuwaInventoryDraftKey(owner));
      scope.stored = raw;
      if (raw !== null) {
        let value: Snapshot | null = null;
        try { value = snapshotSchema.parse(JSON.parse(raw)); } catch { /* Preserve unreadable drafts until explicit discard. */ }
        scope.state.recovery = { value };
      }
    } catch { scope.state.notice = "임시 초안을 읽을 수 없습니다. 이동 전에 변경사항을 저장하세요."; }
    scope.state.ready = true;
    // Hydrate local recovery only; remote reads always require an explicit action.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState(scope.state);
    return () => { scope.live = false; };
  }, [owner]);

  const dirty = isDirty(state);
  useEffect(() => {
    if (!dirty && !state.blocked && !state.recovery) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, state.blocked, state.recovery]);

  function current() { const scope = scopeRef.current; return scope?.live && scope.userId === owner && owner === userId ? scope : null; }
  function active(scope: Scope) { return scope.live && scopeRef.current === scope; }
  function update(scope: Scope, next: State) { if (active(scope)) { scope.state = next; setState(next); } }
  function clearStored(scope: Scope) {
    try {
      const key = wuwaInventoryDraftKey(scope.userId);
      if (scope.stored !== null && window.sessionStorage.getItem(key) === scope.stored) window.sessionStorage.removeItem(key);
      scope.stored = null; return "";
    } catch { return "임시 초안을 지우지 못했습니다. 다음에 복구 안내가 나타날 수 있습니다."; }
  }
  function persist(scope: Scope, next: State): State {
    if (!isDirty(next) && !next.blocked) return { ...next, notice: clearStored(scope) || next.notice };
    try {
      const snapshot: Snapshot = { version: 1, draft: next.draft, base: next.base, expectedUpdatedAt: next.expectedUpdatedAt, blocked: next.blocked };
      const raw = JSON.stringify(snapshotSchema.parse(snapshot));
      window.sessionStorage.setItem(wuwaInventoryDraftKey(scope.userId), raw); scope.stored = raw;
      return next;
    } catch { return { ...next, notice: "임시 초안을 보관하지 못했습니다. 이동 전에 저장하세요." }; }
  }
  function unlocked(scope: Scope | null): scope is Scope { return !!scope && scope.state.ready && !scope.busy && !scope.state.recovery; }

  function change(draft: WuwaInventoryState) {
    const scope = current(); if (!unlocked(scope) || scope.state.comparison) return;
    update(scope, persist(scope, { ...scope.state, draft, error: "", notice: "" }));
  }
  function recover() {
    const scope = current(); if (!scope || scope.busy || !scope.state.recovery) return;
    const recovered = scope.state.recovery.value;
    if (!recovered) { update(scope, { ...scope.state, error: "초안 형식을 확인하지 못했습니다. 복구할 수 없으면 초안 버리기를 선택하세요." }); return; }
    update(scope, { ...scope.state, ...recovered, recovery: null, loaded: false, blocked: true, error: "", notice: "초안을 복구했습니다. 저장한 보관함을 불러와 비교한 뒤 저장하세요." });
  }
  function discardRecovery() {
    const scope = current(); if (!scope || scope.busy || !scope.state.recovery) return;
    update(scope, { ...scope.state, recovery: null, error: "", notice: clearStored(scope) });
  }
  function adoptServer() {
    const scope = current(); if (!unlocked(scope) || !scope.state.comparison) return;
    const server = scope.state.comparison;
    update(scope, persist(scope, { ...scope.state, draft: server.state, base: server.state, expectedUpdatedAt: server.updatedAt,
      comparison: null, blocked: false, loaded: true, error: "", notice: "서버 보관함을 사용하고 로컬 초안을 버렸습니다." }));
  }
  function retainLocal() {
    const scope = current(); if (!unlocked(scope) || !scope.state.comparison) return;
    const server = scope.state.comparison;
    update(scope, persist(scope, { ...scope.state, base: server.state, expectedUpdatedAt: server.updatedAt,
      comparison: null, blocked: false, loaded: true, error: "", notice: "내 초안을 유지했습니다. 다음 저장은 확인한 서버 보관함을 내 초안으로 교체합니다." }));
  }
  async function load() {
    const scope = current(); if (!unlocked(scope)) return;
    scope.busy = true; update(scope, { ...scope.state, loading: true, error: "", notice: "" });
    try {
      const inventory = readWuwaInventory(await requestJson<unknown>(endpoint, { cache: "no-store" }, "보관함을 불러오지 못했습니다."));
      if (!active(scope)) return;
      if (isDirty(scope.state) || scope.state.blocked) {
        update(scope, { ...scope.state, loaded: true, comparison: inventory, notice: "서버 보관함을 불러왔습니다. 내 초안과 비교한 뒤 사용할 내용을 선택하세요." });
      } else {
        update(scope, { ...scope.state, loaded: true, draft: inventory.state, base: inventory.state,
          expectedUpdatedAt: inventory.updatedAt, comparison: null, notice: "보관함을 불러왔습니다." });
      }
    } catch (cause) { if (active(scope)) update(scope, { ...scope.state, error: getClientRequestMessage(cause, "보관함 응답 형식을 확인하지 못했습니다. 초안은 유지했습니다.") }); }
    finally { scope.busy = false; if (active(scope)) update(scope, { ...scope.state, loading: false }); }
  }
  async function save() {
    const scope = current(); if (!unlocked(scope) || !scope.state.loaded || !isDirty(scope.state) || scope.state.comparison) return;
    if (scope.state.blocked) { update(scope, { ...scope.state, error: blockedMessage }); return; }
    const input = updateWuwaInventorySchema.safeParse({ state: scope.state.draft, expectedUpdatedAt: scope.state.expectedUpdatedAt });
    if (!input.success) { update(scope, { ...scope.state, error: input.error.issues[0]?.message ?? "입력값을 확인하세요." }); return; }
    scope.busy = true;
    // Persist the uncertain state before sending so reload/unmount cannot silently retry a committed write.
    update(scope, persist(scope, { ...scope.state, saving: true, blocked: true, error: "", notice: "" }));
    try {
      const saved = readWuwaInventory(await requestJson<unknown>(endpoint, { method: "PUT", headers: { "content-type": "application/json" },
        body: JSON.stringify(input.data) }, "보관함을 저장하지 못했습니다."));
      if (saved.updatedAt === null || (input.data.expectedUpdatedAt !== null && Date.parse(saved.updatedAt) <= Date.parse(input.data.expectedUpdatedAt)) || !equal(saved.state, input.data.state)) throw new Error("Mismatched inventory save response");
      if (!active(scope)) return;
      update(scope, persist(scope, { ...scope.state, draft: saved.state, base: saved.state, expectedUpdatedAt: saved.updatedAt,
        blocked: false, comparison: null, error: "", notice: "보관함을 저장했습니다." }));
    } catch (cause) {
      if (!active(scope)) return;
      const rejected = cause instanceof ClientRequestError && cause.kind === "http" && cause.status !== null && cause.status >= 400 && cause.status < 500 && cause.status !== 408 && cause.status !== 409;
      update(scope, persist(scope, { ...scope.state, blocked: !rejected,
        error: rejected ? getClientRequestMessage(cause, "보관함을 저장하지 못했습니다.") : blockedMessage }));
    } finally { scope.busy = false; if (active(scope)) update(scope, { ...scope.state, saving: false }); }
  }

  return { draft: state.draft, loaded: state.loaded, loading: !state.ready || state.loading, saving: state.saving, ready: state.ready,
    dirty, blocked: state.blocked, error: state.error, notice: state.notice, comparison: state.comparison,
    recovery: state.recovery !== null, recoveryValid: state.recovery?.value != null,
    change, load, save, recover, discardRecovery, adoptServer, retainLocal };
}
