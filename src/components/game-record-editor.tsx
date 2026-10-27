"use client";

import { Loader2, Save } from "lucide-react";
import { useId, useRef, useState } from "react";

import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StructuredListEditor } from "@/components/ui/structured-list-editor";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { getClientRequestMessage } from "@/lib/client-request";
import { RECORD_STATUSES, RECORD_STATUS_LABELS, type GameProfile, type GameRecordInput, type GameRecordStatus } from "@/modules/game-hub/types";

export function GameRecordEditor({ profile, initialValue, editing, onSave, onClose }: {
  profile: GameProfile;
  initialValue: GameRecordInput;
  editing: boolean;
  onSave: (input: GameRecordInput) => Promise<void>;
  onClose: () => void;
}) {
  const id = useId();
  const tracksGameplay = profile.key !== "rimworld";
  const [draft, setDraft] = useState<GameRecordInput>(() => structuredClone(initialValue));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [discard, setDiscard] = useState(false);
  const submitting = useRef(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initialValue);

  function close() {
    if (submitting.current) return;
    if (dirty) setDiscard(true);
    else onClose();
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setPending(true);
    setError("");
    try {
      await onSave({ ...draft, title: draft.title.trim() });
    } catch (cause) {
      setError(getClientRequestMessage(cause, "저장하지 못했습니다. 입력 내용은 유지됩니다."));
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }
  return (
    <>
      <Dialog open onOpenChange={(open) => { if (!open) close(); }}>
        <DialogContent className="max-h-[92dvh] gap-0 overflow-hidden p-0 sm:max-w-3xl" preventOutsideDismiss showCloseButton={false}>
          <form onSubmit={submit} className="flex max-h-[92dvh] min-h-0 flex-col">
            <DialogHeader className="shrink-0 border-b px-4 py-4 sm:px-6">
              <DialogTitle>{profile.recordLabel} {editing ? "수정" : "만들기"}</DialogTitle>
              <DialogDescription>{profile.name} · 필요한 항목부터 채우고 나중에 이어서 수정할 수 있습니다.</DialogDescription>
            </DialogHeader>
            <div className="min-h-0 overflow-y-auto px-4 py-5 sm:px-6">
              <fieldset disabled={pending} className="min-w-0 space-y-5">
                <div className={tracksGameplay ? "grid gap-4 sm:grid-cols-[1fr_160px]" : "grid gap-4"}>
                  <div className="min-w-0 space-y-2"><Label htmlFor={`${id}-title`}>{profile.recordLabel} 이름</Label><Input id={`${id}-title`} required maxLength={120} value={draft.title} placeholder={profile.titlePlaceholder} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></div>
                  {tracksGameplay && <div className="space-y-2"><Label htmlFor={`${id}-status`}>진행 상태</Label><Select disabled={pending} value={draft.status} onValueChange={(status: GameRecordStatus) => setDraft({ ...draft, status })}><SelectTrigger id={`${id}-status`} className="w-full"><SelectValue /></SelectTrigger><SelectContent>{RECORD_STATUSES.map((status) => <SelectItem key={status} value={status}>{RECORD_STATUS_LABELS[status]}</SelectItem>)}</SelectContent></Select></div>}
                </div>
                <Tabs defaultValue="fields">
                  <TabsList className="w-full flex-wrap justify-start gap-1 group-data-horizontal/tabs:h-auto" aria-label="기록 편집 항목">
                    <TabsTrigger className="flex-auto" value="fields" disabled={pending}>기본 정보</TabsTrigger>
                    {profile.tables.map((table) => <TabsTrigger className="flex-auto" key={table.key} value={table.key} disabled={pending}>{table.label}</TabsTrigger>)}
                    {tracksGameplay && <TabsTrigger className="flex-auto" value="notes" disabled={pending}>메모</TabsTrigger>}
                  </TabsList>
                  <TabsContent value="fields" className="mt-4 grid gap-4 sm:grid-cols-2">
                    {profile.fields.map((field) => (
                      <div key={field.key} className={field.multiline ? "min-w-0 space-y-2 sm:col-span-2" : "min-w-0 space-y-2"}>
                        <Label htmlFor={`${id}-${field.key}`}>{field.label}</Label>
                        {field.options ? <Select disabled={pending} value={draft.fields[field.key] || "__empty"} onValueChange={(value) => setDraft({ ...draft, fields: { ...draft.fields, [field.key]: value === "__empty" ? "" : value } })}><SelectTrigger id={`${id}-${field.key}`} className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="__empty">미지정</SelectItem>{field.options.map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}</SelectContent></Select> : field.multiline ? <Textarea id={`${id}-${field.key}`} rows={3} maxLength={4000} value={draft.fields[field.key] ?? ""} placeholder={field.placeholder} onChange={(event) => setDraft({ ...draft, fields: { ...draft.fields, [field.key]: event.target.value } })} /> : <Input id={`${id}-${field.key}`} type={field.inputType ?? "text"} min={field.min} max={field.max} step={field.step} maxLength={4000} value={draft.fields[field.key] ?? ""} placeholder={field.placeholder} onChange={(event) => setDraft({ ...draft, fields: { ...draft.fields, [field.key]: event.target.value } })} />}
                      </div>
                    ))}
                  </TabsContent>
                  {profile.tables.map((table) => <TabsContent key={table.key} value={table.key} className="mt-4 space-y-4"><p className="text-sm leading-6 text-muted-foreground">{table.description}</p><StructuredListEditor columns={table.columns} rowLabel={table.rowLabel} value={draft.tables[table.key] ?? []} disabled={pending} maxRows={table.maxRows} onChange={(rows) => setDraft({ ...draft, tables: { ...draft.tables, [table.key]: rows } })} /></TabsContent>)}
                  {tracksGameplay && <TabsContent value="notes" className="mt-4 space-y-2"><Label htmlFor={`${id}-notes`}>운용 메모와 출처</Label><Textarea id={`${id}-notes`} rows={10} className="max-h-[50dvh]" maxLength={20000} value={draft.notes} placeholder="실전에서 확인한 점, 대체 구성, 참고 링크를 남겨두세요." onChange={(event) => setDraft({ ...draft, notes: event.target.value })} /></TabsContent>}
                </Tabs>
              </fieldset>
            </div>
            <div className="shrink-0 space-y-3 border-t bg-muted/30 px-4 py-4 sm:px-6">
              {error && <p role="alert" className="text-sm text-destructive">{error} 입력은 유지됩니다. 최신 기록이 필요하면 취소 후 목록을 새로고침하세요.</p>}
              <div className="flex flex-wrap items-center justify-end gap-2"><Button type="button" variant="outline" disabled={pending} onClick={close}>취소</Button><Button type="submit" disabled={pending || !draft.title.trim()}>{pending ? <Loader2 className="animate-spin" /> : <Save />}{pending ? "저장 중" : "저장"}</Button></div>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <AlertDialog open={discard} onOpenChange={setDiscard}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>작성 중인 내용을 닫을까요?</AlertDialogTitle><AlertDialogDescription>저장하지 않은 변경 내용은 사라집니다.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>계속 작성</AlertDialogCancel><AlertDialogAction onClick={onClose}>변경 버리기</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    </>
  );
}
