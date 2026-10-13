"use client";

import { Search, SlidersHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FilterActions, FilterField, FilterPanel } from "@/components/ui/filter-panel";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

type TaskFilterBarProps = {
  view: string; query?: string; projectId?: string; tagId?: string;
  group: "none" | "project" | "status" | "planned";
  sort: "priority" | "planned" | "due" | "created" | "title";
  completed: boolean; projects: Array<{ id: string; name: string }>;
  tags?: Array<{ id: string; name: string }>;
  upcomingBy?: "planned" | "due" | "either"; range?: "7" | "30" | "all";
};

export function TaskFilterBar(props: TaskFilterBarProps) {
  const [resetRevision, setResetRevision] = useState(0);
  const snapshotKey = JSON.stringify([props.view, props.query ?? "", props.projectId ?? "", props.tagId ?? "", props.group, props.sort, props.upcomingBy, props.range]);
  return <TaskFilterForm key={`${snapshotKey}:${resetRevision}`} {...props} onReset={() => setResetRevision((value) => value + 1)} />;
}

function TaskFilterForm(props: TaskFilterBarProps & { onReset: () => void }) {
  const [filterOpen, setFilterOpen] = useState(false);
  const filterCount = Number(Boolean(props.projectId)) + Number(Boolean(props.tagId)) + Number(props.group !== "none") + Number(props.sort !== "priority");
  return <div className="mb-4 space-y-3">
    <div className="flex gap-2 md:hidden">
      <form className="flex min-w-0 flex-1 gap-2">
        <PreservedFilters {...props} />
        <Input name="q" defaultValue={props.query} placeholder="제목과 메모 검색" aria-label="작업 검색" />
        <Button type="submit" variant="outline" size="icon" aria-label="검색"><Search /></Button>
      </form>
      <Sheet open={filterOpen} onOpenChange={setFilterOpen}>
        <SheetTrigger asChild><Button variant="outline" aria-label={`필터 열기${filterCount ? `, ${filterCount}개 적용됨` : ""}`}><SlidersHorizontal />필터{filterCount > 0 && <Badge variant="secondary">{filterCount}</Badge>}</Button></SheetTrigger>
        <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto rounded-t-2xl">
          <SheetHeader><SheetTitle>작업 필터</SheetTitle><SheetDescription>분류와 예정 기간, 목록 표시 방식을 선택합니다.</SheetDescription></SheetHeader>
          <form className="space-y-4 px-4 pb-4">
            <input type="hidden" name="view" value={props.view} />
            <input type="hidden" name="q" value={props.query ?? ""} />
            <FilterControls {...props} prefix="mobile" />
            <SheetFooter className="grid grid-cols-2 gap-2"><Button variant="outline" asChild><Link href={`/tasks?view=${props.view}`} onClick={props.onReset}>초기화</Link></Button><Button type="submit">적용</Button></SheetFooter>
          </form>
        </SheetContent>
      </Sheet>
    </div>
    <FilterPanel className="hidden md:flex">
      <input type="hidden" name="view" value={props.view} />
      <FilterField label="검색" htmlFor="desktop-task-query" className="min-w-56 flex-[2]"><Input id="desktop-task-query" name="q" defaultValue={props.query} placeholder="제목과 메모 검색" aria-label="작업 검색" /></FilterField>
      <FilterControls {...props} prefix="desktop" />
      <FilterActions><Button type="submit" variant="outline"><Search />적용</Button><Button variant="ghost" asChild><Link href={`/tasks?view=${props.view}`} onClick={props.onReset}>초기화<X /></Link></Button></FilterActions>
    </FilterPanel>
  </div>;
}

function PreservedFilters(props: TaskFilterBarProps) {
  return <>{Object.entries({ view: props.view, projectId: props.projectId, tagId: props.tagId, group: props.group, sort: props.sort, upcomingBy: props.upcomingBy, range: props.range }).map(([key, value]) => value ? <input key={key} type="hidden" name={key} value={value} /> : null)}</>;
}

function FilterControls(props: TaskFilterBarProps & { prefix: string }) {
  const field = (name: string, label: string, value: string, options: Array<{ value: string; label: string }>) => <FilterField label={label} htmlFor={`${props.prefix}-task-${name}`}><SearchableSelect id={`${props.prefix}-task-${name}`} name={name} defaultValue={value} ariaLabel={`${label} 필터`} searchPlaceholder={`${label} 검색`} options={options} /></FilterField>;
  return <>
    {field("projectId", "프로젝트", props.projectId ?? "", [{ value: "", label: "전체 프로젝트" }, ...props.projects.map((p) => ({ value: p.id, label: p.name }))])}
    {field("tagId", "태그", props.tagId ?? "", [{ value: "", label: "전체 태그" }, ...(props.tags ?? []).map((tag) => ({ value: tag.id, label: tag.name }))])}
    {!props.completed && <>
      {field("group", "그룹", props.group, [{ value: "none", label: "그룹 없음" }, { value: "project", label: "프로젝트별" }, { value: "status", label: "상태별" }, { value: "planned", label: "계획일별" }])}
      {field("sort", "정렬", props.sort, [{ value: "priority", label: "우선순위" }, { value: "planned", label: "계획일" }, { value: "due", label: "마감일" }, { value: "created", label: "등록순" }, { value: "title", label: "제목" }])}
    </>}
    {props.view === "upcoming" && <>
      {field("upcomingBy", "예정 기준", props.upcomingBy ?? "either", [{ value: "either", label: "계획일 또는 마감일" }, { value: "planned", label: "계획일" }, { value: "due", label: "마감일" }])}
      {field("range", "예정 기간", props.range ?? "7", [{ value: "7", label: "7일" }, { value: "30", label: "30일" }, { value: "all", label: "전체 미래" }])}
    </>}
  </>;
}
