"use client";

import { ArrowRight, Link2, Plus, Unlink } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";

import { ProjectIcon } from "@/components/project-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ThinkingDetail, ThinkingWorkspace, ThoughtRelationKind } from "@/modules/thinking/types";

import { jsonRequest, relationKinds, thinkingPath } from "./thinking-ui";

export type ThinkingMutation = (url: string, request: RequestInit, message: string, success?: () => void) => Promise<boolean>;

export function ThinkingConnections({ api, detail, workspace, busy, error, onSelect, onUnlink, onRemoveRelation, mutate }: {
  api: string;
  detail: ThinkingDetail;
  workspace: ThinkingWorkspace;
  busy: boolean;
  error: string;
  onSelect: (id: string) => void;
  onUnlink: () => void;
  onRemoveRelation: (id: string) => void;
  mutate: ThinkingMutation;
}) {
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState("");
  const [kind, setKind] = useState<ThoughtRelationKind>("related");
  const { thought, links } = detail;
  const readOnly = detail.document.deletedAt !== null;
  const byId = new Map(workspace.thoughts.map((entry) => [entry.id, entry]));
  const relations = workspace.relations.flatMap((relation) => {
    if (relation.fromThoughtId !== thought.id && relation.toThoughtId !== thought.id) return [];
    const outgoing = relation.fromThoughtId === thought.id;
    const other = byId.get(outgoing ? relation.toThoughtId : relation.fromThoughtId);
    return other ? [{ relation, other, outgoing }] : [];
  });
  const options = workspace.thoughts.filter((entry) => entry.id !== thought.id).map((entry) => ({ value: entry.id, label: entry.title }));

  async function addRelation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly || !target || busy) return;
    await mutate(`${api}/relations`, jsonRequest("POST", {
      fromThoughtId: thought.id, toThoughtId: target, kind,
    }), "관계를 연결했습니다.", () => {
      setOpen(false);
      setTarget("");
      setKind("related");
    });
  }

  return (
    <div className="space-y-6">
      <section aria-label="연결된 프로젝트" className="space-y-2">
        <h3 className="flex items-center gap-2 font-heading text-sm font-semibold"><Link2 aria-hidden="true" className="size-4" />연결된 프로젝트</h3>
        <ul className="divide-y rounded-lg border">
          {links.map(({ id, project }) => (
            <li key={id} className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 px-3 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <ProjectIcon icon={project.icon} color={project.color} size="sm" />
                {readOnly || project.id === workspace.project.id ? (
                  <span className="min-w-0 wrap-anywhere text-sm font-medium">{project.name}</span>
                ) : (
                  <Link className="min-w-0 rounded-sm wrap-anywhere text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring" prefetch={false} href={`${thinkingPath(project.id)}?thought=${thought.id}`}>{project.name}</Link>
                )}
              </div>
              {project.id !== workspace.project.id ? <Badge variant="secondary">같은 원문</Badge> : !readOnly && (
                <Button type="button" variant="ghost" size="content" className="min-h-9 py-1 text-xs text-muted-foreground" disabled={busy} onClick={onUnlink}>연결 해제</Button>
              )}
            </li>
          ))}
        </ul>
      </section>
      <section aria-label="생각 사이의 관계" className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-heading text-sm font-semibold">생각 사이의 관계</h3>
          {!readOnly && options.length > 0 && (
            <Dialog open={open} onOpenChange={(next) => { if (!busy) setOpen(next); }}>
              <DialogTrigger asChild><Button type="button" variant="outline" size="content" className="min-h-9 text-xs" disabled={busy}><Plus aria-hidden="true" />관계 추가</Button></DialogTrigger>
              <DialogContent showCloseButton={false} preventOutsideDismiss={busy}>
                <DialogHeader><DialogTitle>생각 사이의 관계 추가</DialogTitle><DialogDescription>현재 원문에서 다른 생각으로 관계를 연결합니다.</DialogDescription></DialogHeader>
                <form className="grid min-w-0 gap-4" onSubmit={(event) => void addRelation(event)}>
                  <div className="grid min-w-0 gap-2">
                    <Label htmlFor="thinking-relation-target">연결할 생각</Label>
                    <SearchableSelect id="thinking-relation-target" options={options} value={target} onValueChange={setTarget} disabled={busy} />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="thinking-relation-kind">관계 종류</Label>
                    <Select value={kind} onValueChange={(value) => setKind(value as ThoughtRelationKind)} disabled={busy}>
                      <SelectTrigger id="thinking-relation-kind" className="w-full"><SelectValue /></SelectTrigger>
                      <SelectContent>{Object.entries(relationKinds).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  {error && <p role="alert" className="wrap-anywhere text-sm text-destructive">{error}</p>}
                  <DialogFooter>
                    <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>취소</Button>
                    <Button type="submit" disabled={busy || !target}>연결</Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          )}
        </div>
        {relations.length > 0 ? (
          <ul className="divide-y rounded-lg border">
            {relations.map(({ relation, other, outgoing }) => (
              <li key={relation.id} className="flex items-center gap-2 px-2">
                <Button type="button" size="content" variant="ghost" className="min-h-11 flex-1 justify-start text-left" disabled={busy} onClick={() => onSelect(other.id)}>
                  <ArrowRight aria-hidden="true" className={outgoing ? undefined : "rotate-180"} />
                  <span className="min-w-0 space-y-0.5">
                    <span className="block text-xs text-muted-foreground">{outgoing ? "이 생각에서" : "이 생각으로"} · {relationKinds[relation.kind]}</span>
                    <span className="block wrap-anywhere">{other.title}</span>
                  </span>
                </Button>
                {!readOnly && <Button type="button" variant="ghost" size="icon-sm" aria-label={`${other.title} 관계 해제`} disabled={busy} onClick={() => onRemoveRelation(relation.id)}><Unlink aria-hidden="true" /></Button>}
              </li>
            ))}
          </ul>
        ) : <p className="rounded-lg bg-muted/55 p-3 text-sm text-muted-foreground">아직 연결된 생각이 없습니다.</p>}
      </section>
    </div>
  );
}
