"use client";

import { Boxes, ExternalLink, MonitorUp, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { requestJson } from "@/lib/client-request";
import { isToolUrl, sideProjectInputSchema } from "@/modules/tools/schemas";

type CatalogProject = { id: string; name: string; url: string | null; kind: string; isLocalOnly: boolean; updatedAt: string };
const emptyForm = { name: "", url: "", kind: "link", isLocalOnly: false };

export function ToolCatalog({ projects }: { projects: CatalogProject[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<CatalogProject>();
  const [deleting, setDeleting] = useState<CatalogProject>();
  const [form, setForm] = useState(emptyForm);
  const [pending, startTransition] = useTransition();

  function edit(project?: CatalogProject) {
    setEditing(project); setForm(project ? { name: project.name, url: project.url ?? "", kind: project.kind, isLocalOnly: project.isLocalOnly } : emptyForm); setOpen(true);
  }
  function save() {
    const result = sideProjectInputSchema.safeParse(form);
    if (!result.success) { toast.error(result.error.issues[0].message); return; }
    startTransition(async () => {
      try {
        await requestJson("/api/v1/tools", { method: editing ? "PATCH" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...result.data, ...(editing ? { id: editing.id, baseUpdatedAt: editing.updatedAt } : {}) }) });
        setOpen(false); router.refresh(); toast.success("카탈로그에 저장했습니다.");
      } catch (error) { toast.error(error instanceof Error ? error.message : "저장하지 못했습니다."); }
    });
  }
  function remove(project: CatalogProject) {
    startTransition(async () => {
      try {
        await requestJson("/api/v1/tools", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: project.id, baseUpdatedAt: project.updatedAt }) });
        setDeleting(undefined); router.refresh(); toast.success("카탈로그에서 삭제했습니다.");
      } catch (error) { toast.error(error instanceof Error ? error.message : "삭제하지 못했습니다."); }
    });
  }

  return <>
    <Card className="h-fit"><CardHeader><div className="flex flex-wrap items-center gap-2"><CardTitle className="mr-auto">사이드 프로젝트</CardTitle><Button size="sm" variant="outline" onClick={() => edit()}><Plus /> 등록</Button></div><CardDescription>카탈로그와 실행 위치를 관리합니다.</CardDescription></CardHeader><CardContent className="space-y-2">{projects.map((project) => <div key={project.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/50 p-3">
      <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted">{project.isLocalOnly ? <MonitorUp className="size-4" /> : <Boxes className="size-4" />}</div><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{project.name}</p><p className="text-[11px] text-muted-foreground">{project.kind}</p></div><Badge variant="outline">{project.isLocalOnly ? "Local" : "Web"}</Badge>
      <div className="ml-auto flex items-center gap-1">{project.url && isToolUrl(project.url) && <Button variant="ghost" size="icon-sm" asChild><a href={project.url} target="_blank" rel="noreferrer" aria-label={`${project.name} 열기`}><ExternalLink /></a></Button>}<Button variant="ghost" size="icon-sm" aria-label={`${project.name} 수정`} onClick={() => edit(project)}><Pencil /></Button><Button variant="ghost" size="icon-sm" aria-label={`${project.name} 삭제`} onClick={() => setDeleting(project)} disabled={pending}><Trash2 /></Button></div>
    </div>)}{projects.length === 0 && <p className="text-sm text-muted-foreground">등록된 사이드 프로젝트가 없습니다.</p>}</CardContent></Card>
    <Dialog open={open} onOpenChange={(value) => { if (!pending) setOpen(value); }}><DialogContent><DialogHeader><DialogTitle>{editing ? "사이드 프로젝트 수정" : "사이드 프로젝트 등록"}</DialogTitle><DialogDescription>프로젝트 이름과 실행 주소를 저장하세요.</DialogDescription></DialogHeader>
      <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); save(); }}>
        <div className="space-y-1"><Label htmlFor="catalog-name">이름</Label><Input id="catalog-name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} maxLength={100} required disabled={pending} /></div>
        <div className="space-y-1"><Label htmlFor="catalog-url">실행 주소</Label><Input id="catalog-url" type="url" placeholder="https:// 또는 http://localhost:3000" value={form.url} onChange={(event) => setForm({ ...form, url: event.target.value })} maxLength={2000} disabled={pending} /></div>
        <div className="space-y-1"><Label htmlFor="catalog-kind">분류</Label><Input id="catalog-kind" value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value })} maxLength={40} required disabled={pending} /></div>
        <div className="flex items-center gap-2"><Switch id="catalog-local" checked={form.isLocalOnly} onCheckedChange={(isLocalOnly) => setForm({ ...form, isLocalOnly })} disabled={pending} /><Label htmlFor="catalog-local">이 기기에서 실행하는 로컬 도구</Label></div>
        <DialogFooter><Button variant="outline" type="button" onClick={() => setOpen(false)} disabled={pending}>취소</Button><Button type="submit" disabled={pending}>{pending ? "저장 중…" : "저장"}</Button></DialogFooter>
      </form>
    </DialogContent></Dialog>
    <AlertDialog open={!!deleting} onOpenChange={(value) => { if (!value && !pending) setDeleting(undefined); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>카탈로그에서 삭제할까요?</AlertDialogTitle><AlertDialogDescription>{deleting?.name}의 등록 정보가 삭제됩니다. 실제 프로젝트 파일은 유지됩니다.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={pending}>취소</AlertDialogCancel><AlertDialogAction disabled={pending} onClick={(event) => { event.preventDefault(); if (deleting) remove(deleting); }}>삭제</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </>;
}
