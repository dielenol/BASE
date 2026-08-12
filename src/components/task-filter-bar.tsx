"use client";

import { Search, SlidersHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

type TaskFilterBarProps = {
  view: string;
  query?: string;
  projectId?: string;
  group: "none" | "project" | "status" | "planned";
  sort: "priority" | "planned" | "due" | "created" | "title";
  completed: boolean;
  projects: Array<{ id: string; name: string }>;
};

const selectClassName = "h-11 w-full rounded-lg border border-input bg-transparent px-3 text-sm md:h-8";

export function TaskFilterBar(props: TaskFilterBarProps) {
  const [filterOpen, setFilterOpen] = useState(false);
  const filterCount = Number(Boolean(props.projectId))
    + Number(props.group !== "none")
    + Number(props.sort !== "priority");
  const projectOptions = [
    { value: "", label: "전체 프로젝트" },
    ...props.projects.map((project) => ({ value: project.id, label: project.name })),
  ];

  return (
    <div className="mb-4 space-y-2">
      <div className="flex gap-2 md:hidden">
        <form className="flex min-w-0 flex-1 gap-2">
          <input type="hidden" name="view" value={props.view} />
          {props.projectId && <input type="hidden" name="projectId" value={props.projectId} />}
          {!props.completed && <input type="hidden" name="group" value={props.group} />}
          {!props.completed && <input type="hidden" name="sort" value={props.sort} />}
          <Input name="q" defaultValue={props.query} placeholder="제목과 메모 검색" aria-label="작업 검색" />
          <Button type="submit" variant="outline" size="icon" aria-label="검색"><Search /></Button>
        </form>
        <Sheet open={filterOpen} onOpenChange={setFilterOpen}>
          <SheetTrigger asChild>
            <Button type="button" variant="outline" aria-label={`필터 열기${filterCount ? `, ${filterCount}개 적용됨` : ""}`}>
              <SlidersHorizontal />필터
              {filterCount > 0 && <Badge variant="secondary">{filterCount}</Badge>}
            </Button>
          </SheetTrigger>
          <SheetContent side="bottom" className="max-h-[85dvh] rounded-t-2xl">
            <SheetHeader>
              <SheetTitle>작업 필터</SheetTitle>
              <SheetDescription>프로젝트와 목록 표시 방식을 선택합니다.</SheetDescription>
            </SheetHeader>
            <form className="space-y-4 overflow-y-auto px-4 pb-4">
              <input type="hidden" name="view" value={props.view} />
              {props.query && <input type="hidden" name="q" value={props.query} />}
              <div className="space-y-2">
                <Label htmlFor="mobile-task-projectId">프로젝트</Label>
                <SearchableSelect id="mobile-task-projectId" name="projectId" defaultValue={props.projectId ?? ""} searchPlaceholder="프로젝트 검색" emptyMessage="검색된 프로젝트가 없습니다." options={projectOptions} />
              </div>
              {!props.completed && (
                <>
                  <FilterSelect label="그룹" name="group" defaultValue={props.group}>
                    <option value="none">그룹 없음</option><option value="project">프로젝트별</option><option value="status">상태별</option><option value="planned">계획일별</option>
                  </FilterSelect>
                  <FilterSelect label="정렬" name="sort" defaultValue={props.sort}>
                    <option value="priority">우선순위</option><option value="planned">계획일</option><option value="due">마감일</option><option value="created">등록순</option><option value="title">제목</option>
                  </FilterSelect>
                </>
              )}
              <SheetFooter className="grid grid-cols-2 gap-2">
                <Button type="button" variant="outline" asChild><Link href={`/tasks?view=${props.view}`}>초기화</Link></Button>
                <Button type="submit">적용</Button>
              </SheetFooter>
            </form>
          </SheetContent>
        </Sheet>
      </div>

      <form className={`hidden gap-2 md:grid ${props.completed ? "md:grid-cols-[minmax(180px,1fr)_180px_auto]" : "md:grid-cols-[minmax(180px,1fr)_180px_140px_140px_auto]"}`}>
        <input type="hidden" name="view" value={props.view} />
        <Input name="q" defaultValue={props.query} placeholder="제목과 메모 검색" aria-label="작업 검색" />
        <SearchableSelect name="projectId" defaultValue={props.projectId ?? ""} ariaLabel="프로젝트 필터" searchPlaceholder="프로젝트 검색" emptyMessage="검색된 프로젝트가 없습니다." options={projectOptions} />
        {!props.completed && (
          <>
            <select name="group" defaultValue={props.group} aria-label="그룹" className={selectClassName}><option value="none">그룹 없음</option><option value="project">프로젝트별</option><option value="status">상태별</option><option value="planned">계획일별</option></select>
            <select name="sort" defaultValue={props.sort} aria-label="정렬" className={selectClassName}><option value="priority">우선순위</option><option value="planned">계획일</option><option value="due">마감일</option><option value="created">등록순</option><option value="title">제목</option></select>
          </>
        )}
        <Button type="submit" variant="outline" aria-label="검색"><Search /></Button>
      </form>

      {filterCount > 0 && (
        <div className="flex flex-wrap gap-1.5" aria-label="적용된 필터">
          {props.projectId && <FilterChip href={filterHref(props, "projectId")}>프로젝트: {props.projects.find((project) => project.id === props.projectId)?.name ?? "선택됨"}</FilterChip>}
          {props.group !== "none" && <FilterChip href={filterHref(props, "group")}>그룹: {groupLabel(props.group)}</FilterChip>}
          {props.sort !== "priority" && <FilterChip href={filterHref(props, "sort")}>정렬: {sortLabel(props.sort)}</FilterChip>}
        </div>
      )}
    </div>
  );
}

function FilterSelect({ label, name, defaultValue, children }: { label: string; name: string; defaultValue: string; children: React.ReactNode }) {
  return <div className="space-y-2"><Label htmlFor={`mobile-task-${name}`}>{label}</Label><select id={`mobile-task-${name}`} name={name} defaultValue={defaultValue} className={selectClassName}>{children}</select></div>;
}

function FilterChip({ href, children }: { href: string; children: React.ReactNode }) {
  return <Button variant="outline" size="xs" asChild><Link href={href}>{children}<X /></Link></Button>;
}

function filterHref(props: TaskFilterBarProps, remove: "projectId" | "group" | "sort") {
  const params = new URLSearchParams({ view: props.view });
  if (props.query) params.set("q", props.query);
  if (remove !== "projectId" && props.projectId) params.set("projectId", props.projectId);
  if (!props.completed && remove !== "group" && props.group !== "none") params.set("group", props.group);
  if (!props.completed && remove !== "sort" && props.sort !== "priority") params.set("sort", props.sort);
  return `/tasks?${params}`;
}

function groupLabel(value: TaskFilterBarProps["group"]) {
  return { none: "없음", project: "프로젝트", status: "상태", planned: "계획일" }[value];
}

function sortLabel(value: TaskFilterBarProps["sort"]) {
  return { priority: "우선순위", planned: "계획일", due: "마감일", created: "등록순", title: "제목" }[value];
}
