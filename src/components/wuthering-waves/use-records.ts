"use client";

import { useEffect, useRef, useState } from "react";
import { z } from "zod";

import { ClientRequestError, getClientRequestMessage, requestJson } from "@/lib/client-request";
import { RECORD_STATUSES, type GameRecord, type GameRecordInput } from "@/modules/game-hub/types";
import { readWuwaRecords, readWuwaSave, toWuwaRecordInput, wuwaRecordInputSchema } from "@/modules/wuthering-waves/records";

const endpoint = "/api/v1/game-workspaces/wuthering-waves/records";
export const wuwaDraftKey = (userId: string) => `life-os-wuwa-draft:${userId}`;
// Recovery accepts unfinished numeric inputs; the stricter save schema runs only on save.
const draftInputSchema = z.object({
  title: z.string().max(4_000), status: z.enum(RECORD_STATUSES), notes: z.string().max(20_000),
  fields: z.record(z.string(), z.string().max(4_000)),
  tables: z.record(z.string(), z.array(z.record(z.string(), z.string().max(4_000))).max(500)),
}).strict();
const sessionSchema = z.object({
  version: z.literal(1), id: z.uuid(), draft: draftInputSchema,
  editingId: z.uuid().nullable(), expectedUpdatedAt: z.iso.datetime().nullable(),
  base: draftInputSchema.nullable(), createUncertain: z.boolean(),
}).strict()
  .refine((value) => (value.editingId === null) === (value.expectedUpdatedAt === null))
  .refine((value) => !value.createUncertain || (value.editingId === null && z.uuid().safeParse(value.draft.fields.clientId).success));
type SessionDraft = z.infer<typeof sessionSchema>;
type Recovery = { raw: string; value: SessionDraft | null };
type Props = { initialRecords: GameRecord[]; initialError?: string; userId: string };
type State = {
  records: GameRecord[]; draft: GameRecordInput | null; editingId: string | null;
  base: GameRecordInput | null; expectedUpdatedAt: string | null;
  saving: boolean; loading: boolean; ready: boolean; error: string; notice: string;
  recovery: Recovery | null; createUncertain: boolean;
};
type Scope = { owner: Props; live: boolean; busy: boolean; state: State; stored: string | null };
const initialState = (props: Props): State => ({
  records: props.initialRecords, draft: null, editingId: null, base: null, expectedUpdatedAt: null,
  saving: false, loading: false, ready: false, error: props.initialError ?? "", notice: "", recovery: null, createUncertain: false,
});
const isDirty = (state: State) => state.draft !== null && JSON.stringify(state.draft) !== JSON.stringify(state.base);
const uncertainMessage = "저장 결과를 확인하지 못했습니다. 중복 생성을 막기 위해 저장을 멈췄습니다. ‘저장한 내용 불러오기’로 결과를 확인하세요. 초안은 보존했습니다.";

export function useWuwaRecords(props: Props) {
  const { userId } = props;
  // Reset synchronously on identity changes so another user's records cannot flash.
  const [owner, setOwner] = useState(props);
  const [state, setState] = useState(() => initialState(props));
  if (owner.userId !== userId) { setOwner(props); setState(initialState(props)); }
  const scopeRef = useRef<Scope | null>(null);

  useEffect(() => {
    const scope: Scope = { owner, live: true, busy: false, state: initialState(owner), stored: null };
    scopeRef.current = scope;
    try {
      const raw = window.sessionStorage.getItem(wuwaDraftKey(owner.userId));
      scope.stored = raw;
      if (raw !== null) {
        let value: SessionDraft | null = null;
        // A recovery stores both the edited input and its CAS baseline. Two valid
        // records can exceed the save-time text budget; apply the same structural
        // contract used by persist and let storage's quota bound the snapshot.
        try { value = sessionSchema.parse(JSON.parse(raw)); } catch { /* Keep unreadable drafts until explicit discard. */ }
        scope.state.recovery = { raw, value };
      }
    } catch { scope.state.notice = "이 브라우저에서 임시 초안을 읽을 수 없습니다. 이동 전에 저장하세요."; }
    scope.state.ready = true;
    // Browser recovery is initialized after hydration without writing over existing data.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState(scope.state);
    return () => { scope.live = false; };
  }, [owner]);

  const dirty = isDirty(state);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function current() {
    const scope = scopeRef.current;
    return scope?.live && scope.owner === owner && owner.userId === userId ? scope : null;
  }
  function active(scope: Scope) { return scope.live && scopeRef.current === scope; }
  function update(scope: Scope, next: State) {
    if (!active(scope)) return;
    scope.state = next; setState(next);
  }
  function clearStored(scope: Scope) {
    const key = wuwaDraftKey(scope.owner.userId);
    try {
      if (scope.stored !== null && window.sessionStorage.getItem(key) === scope.stored) window.sessionStorage.removeItem(key);
      scope.stored = null;
      return "";
    } catch { return "임시 초안을 지우지 못했습니다. 다시 열면 복구 안내가 나타날 수 있습니다."; }
  }
  function persist(scope: Scope, next: State): State {
    if (!next.draft || (!isDirty(next) && !next.createUncertain)) return { ...next, notice: clearStored(scope) || next.notice };
    try {
      const snapshot = sessionSchema.parse({ version: 1, id: crypto.randomUUID(), draft: next.draft, editingId: next.editingId,
        expectedUpdatedAt: next.expectedUpdatedAt, base: next.base, createUncertain: next.createUncertain } satisfies SessionDraft);
      const raw = JSON.stringify(snapshot);
      // Write in the input event, before a following navigation can unmount this hook.
      window.sessionStorage.setItem(wuwaDraftKey(scope.owner.userId), raw); scope.stored = raw;
      return next;
    } catch { return { ...next, notice: "임시 초안을 보관하지 못했습니다. 이동하거나 새로고침하기 전에 변경사항을 저장하세요." }; }
  }
  function unlocked(scope: Scope | null): scope is Scope { return !!scope && !scope.busy && scope.state.ready && !scope.state.recovery; }

  function startNew(input: GameRecordInput) {
    const scope = current(); if (!unlocked(scope) || scope.state.createUncertain) return;
    const draft = toWuwaRecordInput(input);
    if (!z.uuid().safeParse(draft.fields.clientId).success) draft.fields.clientId = crypto.randomUUID();
    update(scope, persist(scope, { ...scope.state, draft, editingId: null, expectedUpdatedAt: null, base: null, error: "", notice: "" }));
  }
  function edit(record: GameRecord) {
    const scope = current(); if (!unlocked(scope) || scope.state.createUncertain) return;
    const draft = toWuwaRecordInput(record);
    update(scope, persist(scope, { ...scope.state, draft, editingId: record.id, expectedUpdatedAt: record.updatedAt, base: toWuwaRecordInput(record), error: "", notice: "" }));
  }
  function change(input: GameRecordInput) {
    const scope = current(); if (!unlocked(scope) || !scope.state.draft) return;
    // A new record's identity must survive edits and uncertain network responses.
    const draft = toWuwaRecordInput(input);
    if (scope.state.draft.fields.clientId) draft.fields.clientId = scope.state.draft.fields.clientId;
    update(scope, persist(scope, { ...scope.state, draft, error: "", notice: "" }));
  }
  function close() {
    const scope = current(); if (!unlocked(scope)) return;
    // An unresolved create must remain recoverable even if its editor is closed.
    if (scope.state.createUncertain) { update(scope, { ...scope.state, error: uncertainMessage }); return; }
    const notice = clearStored(scope);
    update(scope, { ...scope.state, draft: null, editingId: null, base: null, expectedUpdatedAt: null, error: "", notice });
  }
  function recover() {
    const scope = current(); if (!scope || scope.busy || !scope.state.recovery) return;
    const recovered = scope.state.recovery.value;
    if (!recovered) { update(scope, { ...scope.state, error: "임시 초안 형식을 확인하지 못했습니다. 복구할 수 없으면 초안 버리기를 선택하세요." }); return; }
    const { draft, editingId, base, expectedUpdatedAt, createUncertain } = recovered;
    const changed = editingId !== null && scope.state.records.find((row) => row.id === editingId)?.updatedAt !== expectedUpdatedAt;
    update(scope, { ...scope.state, draft, editingId, base, expectedUpdatedAt, createUncertain, recovery: null,
      error: createUncertain ? uncertainMessage : changed ? "초안 작성 후 저장된 내용이 바뀌었습니다. 이전 저장 기준을 유지했습니다. 저장한 내용을 확인하세요." : "",
      notice: "이 탭에 보관한 초안을 복구했습니다." });
  }
  function discardRecovery() {
    const scope = current(); if (!scope || scope.busy || !scope.state.recovery) return;
    const notice = clearStored(scope);
    update(scope, { ...scope.state, recovery: null, notice, error: "" });
  }

  async function save() {
    const scope = current(); if (!unlocked(scope) || !scope.state.draft || !isDirty(scope.state)) return;
    if (scope.state.createUncertain) { update(scope, { ...scope.state, error: uncertainMessage }); return; }
    const parsed = wuwaRecordInputSchema.safeParse(scope.state.draft);
    if (!parsed.success) { update(scope, { ...scope.state, error: parsed.error.issues[0]?.message ?? "입력값을 확인하세요." }); return; }
    const input = parsed.data;
    const editingId = scope.state.editingId;
    scope.busy = true;
    // Persist uncertainty before sending: navigating away during POST cannot enable a duplicate retry.
    update(scope, persist(scope, { ...scope.state, saving: true, error: "", notice: "", createUncertain: editingId === null }));
    try {
      const record = readWuwaSave(await requestJson<unknown>(editingId ? `${endpoint}/${editingId}` : endpoint, {
        method: editingId ? "PATCH" : "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify(editingId ? { ...input, expectedUpdatedAt: scope.state.expectedUpdatedAt } : input),
      }, "변경사항을 저장하지 못했습니다."));
      if (editingId ? record.id !== editingId : record.fields.clientId !== input.fields.clientId) throw new Error("Mismatched save response");
      if (!active(scope)) return;
      const notice = clearStored(scope);
      update(scope, { ...scope.state, records: [record, ...scope.state.records.filter((row) => row.id !== record.id)],
        draft: toWuwaRecordInput(record), editingId: record.id, expectedUpdatedAt: record.updatedAt, base: toWuwaRecordInput(record),
        createUncertain: false, notice: notice || "변경사항을 저장했습니다." });
    } catch (cause) {
      if (!active(scope)) return;
      const uncertain = !editingId && !(cause instanceof ClientRequestError && cause.kind === "http" && cause.status !== null && cause.status >= 400 && cause.status < 500 && cause.status !== 408);
      update(scope, persist(scope, { ...scope.state, createUncertain: uncertain,
        error: uncertain ? uncertainMessage : cause instanceof ClientRequestError && cause.status === 409
          ? "다른 화면에서 저장한 내용이 바뀌었습니다. 초안은 보존했습니다. 저장한 내용을 불러와 비교한 뒤 다시 편집하세요."
          : getClientRequestMessage(cause, "저장 응답을 확인하지 못했습니다. 초안은 보존했습니다.") }));
    } finally {
      scope.busy = false;
      if (active(scope)) update(scope, { ...scope.state, saving: false });
    }
  }

  async function reload() {
    const scope = current(); if (!unlocked(scope)) return;
    scope.busy = true; update(scope, { ...scope.state, loading: true, error: "", notice: "" });
    try {
      const records = readWuwaRecords(await requestJson<unknown>(endpoint, { cache: "no-store" }, "저장한 내용을 불러오지 못했습니다."));
      if (!active(scope)) return;
      let next: State = { ...scope.state, records, notice: scope.state.draft ? "저장한 목록을 불러왔습니다. 현재 초안은 유지했습니다." : "저장한 내용을 불러왔습니다." };
      if (next.createUncertain && next.draft) {
        const matches = records.filter((record) => record.fields.clientId === next.draft!.fields.clientId);
        if (matches.length === 1) {
          const record = matches[0];
          next = { ...next, editingId: record.id, expectedUpdatedAt: record.updatedAt, base: toWuwaRecordInput(record), createUncertain: false, notice: "저장된 빌드를 확인했습니다. 현재 입력을 유지했습니다." };
          next = persist(scope, next);
        } else next.error = matches.length ? "같은 빌드 식별자로 여러 기록을 찾았습니다. 초안을 유지했습니다. 목록을 확인하세요." : "아직 저장 결과를 확인하지 못했습니다. 초안을 유지하고 중복 저장을 막고 있습니다. 잠시 후 다시 불러오세요.";
      }
      update(scope, next);
    } catch (cause) { if (active(scope)) update(scope, { ...scope.state, error: getClientRequestMessage(cause, "불러온 기록 형식을 확인하지 못했습니다. 현재 목록과 초안은 유지했습니다.") }); }
    finally { scope.busy = false; if (active(scope)) update(scope, { ...scope.state, loading: false }); }
  }

  return {
    records: state.records, draft: state.draft, editingId: state.editingId, dirty, saving: state.saving,
    loading: !state.ready || state.loading, error: state.error, notice: state.notice,
    recovery: state.recovery !== null, recoveryValid: state.recovery?.value != null, createUncertain: state.createUncertain,
    startNew, edit, change, save, reload, recover, discardRecovery, close,
  };
}
