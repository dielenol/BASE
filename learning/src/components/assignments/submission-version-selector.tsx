"use client";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function SubmissionVersionSelector({ assignmentId, versions, selectedId, compareId, page }: {
  assignmentId: string;
  versions: Array<{ id: string; label: string }>;
  selectedId: string;
  compareId?: string;
  page: number;
}) {
  return (
    <form action={`/learning/assignments/${assignmentId}`} className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4">
      <input type="hidden" name="submissionPage" value={page} />
      <div className="min-w-0 flex-1 basis-52 space-y-2"><Label htmlFor="submission-version">제출 버전</Label><Select name="submission" defaultValue={selectedId}><SelectTrigger id="submission-version" className="w-full"><SelectValue /></SelectTrigger><SelectContent>{versions.map((version) => <SelectItem key={version.id} value={version.id}>{version.label}</SelectItem>)}</SelectContent></Select></div>
      <div className="min-w-0 flex-1 basis-52 space-y-2"><Label htmlFor="submission-compare">비교할 제출</Label><Select name="compare" defaultValue={compareId ?? "none"}><SelectTrigger id="submission-compare" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">비교 안 함</SelectItem>{versions.map((version) => <SelectItem key={version.id} value={version.id}>{version.label}</SelectItem>)}</SelectContent></Select></div>
      <Button type="submit" variant="outline">제출 이력 보기</Button>
    </form>
  );
}
