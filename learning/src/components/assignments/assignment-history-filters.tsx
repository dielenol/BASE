"use client";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function AssignmentHistoryFilters({ status }: { status?: string }) {
  return (
    <form action="/learning/assignments" className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4">
      <div className="min-w-44 space-y-2"><Label htmlFor="assignment-status">과제 상태</Label><Select name="status" defaultValue={status ?? "all"}><SelectTrigger id="assignment-status"><SelectValue /></SelectTrigger><SelectContent>
        <SelectItem value="all">모든 상태</SelectItem><SelectItem value="assigned">배정됨</SelectItem><SelectItem value="in_progress">진행 중</SelectItem><SelectItem value="submitted">제출됨</SelectItem><SelectItem value="needs_revision">수정 필요</SelectItem><SelectItem value="verified">검증 완료</SelectItem>
      </SelectContent></Select></div>
      <Button type="submit" variant="outline">상태 적용</Button>
    </form>
  );
}
