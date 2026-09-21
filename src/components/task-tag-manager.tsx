"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Tags, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";

type Tag = { id: string; name: string; color: string };
export function TaskTagManager({ tags, onChanged }: { tags: Tag[]; onChanged?: (tags: Tag[]) => void }) {
  const [rows, setRows] = useState(tags);
  const [editing, setEditing] = useState<Tag | null>(null);
  const [name, setName] = useState("");
  const [color, setColor] = useState("#64748b");
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const router = useRouter();
  async function mutate(method: "POST" | "PATCH" | "DELETE", id?: string) {
    if (pendingRef.current) return;
    pendingRef.current = true; setPending(true);
    try {
      await requestJson(`/api/v1/tags${id ? `/${id}` : ""}`, { method, headers: { "content-type": "application/json" }, ...(method !== "DELETE" ? { body: JSON.stringify({ name, color }) } : {}) });
      const result = await requestJson<{ tags: Tag[] }>("/api/v1/tags");
      setRows(result.tags); onChanged?.(result.tags); setEditing(null); setName("");
      router.refresh(); toast.success(method === "DELETE" ? "태그를 삭제했습니다." : "태그를 저장했습니다.");
    } catch (error) { toast.error(getClientRequestMessage(error, "태그 변경에 실패했습니다.")); }
    finally { pendingRef.current = false; setPending(false); }
  }
  return <Dialog onOpenChange={(open) => { if (open) { setRows(tags); setEditing(null); setName(""); } }}>
    <DialogTrigger asChild><Button type="button" size="sm" variant="outline"><Tags />태그 관리</Button></DialogTrigger>
    <DialogContent className="max-h-[85dvh] overflow-y-auto" preventOutsideDismiss>
      <DialogHeader><DialogTitle>태그 관리</DialogTitle><DialogDescription>작업에 붙일 태그를 만들고 이름과 색상을 관리합니다.</DialogDescription></DialogHeader>
      <div className="space-y-3">
        <div className="space-y-2"><Label htmlFor="managed-tag-name">태그 이름</Label><Input id="managed-tag-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} /></div>
        <div className="flex items-end gap-2"><div className="space-y-2"><Label htmlFor="managed-tag-color">색상</Label><Input id="managed-tag-color" type="color" value={color} onChange={(event) => setColor(event.target.value)} className="w-16" /></div><Button type="button" onClick={() => void mutate(editing ? "PATCH" : "POST", editing?.id)} disabled={pending || !name.trim()}><Plus />{editing ? "변경 저장" : "태그 만들기"}</Button>{editing && <Button variant="ghost" onClick={() => { setEditing(null); setName(""); }} disabled={pending}>취소</Button>}</div>
      </div>
      <div className="space-y-2">{rows.length === 0 && <p className="text-sm text-muted-foreground">위에서 첫 태그를 만들어 보세요.</p>}{rows.map((tag) => <div key={tag.id} className="flex items-center gap-2 rounded-lg border p-2"><span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: tag.color }} /><span className="min-w-0 flex-1 break-words text-sm">{tag.name}</span><Button type="button" size="icon-sm" variant="ghost" aria-label={`${tag.name} 수정`} disabled={pending} onClick={() => { setEditing(tag); setName(tag.name); setColor(tag.color); }}><Pencil /></Button><AlertDialog><AlertDialogTrigger asChild><Button type="button" size="icon-sm" variant="ghost" aria-label={`${tag.name} 삭제`} disabled={pending}><Trash2 /></Button></AlertDialogTrigger><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>태그를 삭제할까요?</AlertDialogTitle><AlertDialogDescription>연결된 작업에서 이 태그가 제거됩니다. 작업은 유지됩니다.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>취소</AlertDialogCancel><AlertDialogAction onClick={() => void mutate("DELETE", tag.id)}>삭제</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog></div>)}</div>
    </DialogContent>
  </Dialog>;
}
