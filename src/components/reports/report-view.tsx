import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCurrency } from "@/modules/ledger/domain";
import type { PeriodReport, ProgressReport, ReportMetrics } from "@/modules/reports/types";
const metrics: Array<{ key: keyof ReportMetrics; label: string; unit: string; href: string }> = [
  { key: "completedTasks", label: "완료한 작업", unit: "개", href: "/tasks?view=completed" },
  { key: "estimatedTaskMinutes", label: "완료 작업의 예상 시간", unit: "분", href: "/tasks?view=completed" },
  { key: "unestimatedTasks", label: "예상 시간 미입력 완료 작업", unit: "개", href: "/tasks?view=completed" },
  { key: "progressedProjects", label: "완료 작업이 있는 프로젝트", unit: "개", href: "/projects" },
  { key: "completedProjects", label: "완료한 프로젝트", unit: "개", href: "/projects" },
  { key: "studyMinutes", label: "기록한 실제 학습 시간", unit: "분", href: "/learning#study-history" },
  { key: "habitDays", label: "습관별 실천 일수 합계", unit: "일", href: "/habits" },
  { key: "income", label: "수입", unit: "원", href: "/ledger" },
  { key: "expense", label: "지출", unit: "원", href: "/ledger" },
];
function formatMetric(value: number, unit: string) { return unit === "원" ? formatCurrency(value) : `${value.toLocaleString("ko-KR")}${unit}`; }
export function ReportView({ report }: { report: ProgressReport }) {
  const { period, current, previous } = report;
  return <div className="space-y-5">
    <Card><CardHeader><div className="flex flex-wrap items-center gap-2"><CardTitle>현재 기간과 같은 일수 비교</CardTitle><Badge variant="outline">각 {period.days}일 · {period.timeZone}</Badge></div></CardHeader><CardContent className="space-y-4">
      <div className="grid gap-3 text-sm sm:grid-cols-2"><div className="rounded-lg bg-muted p-3"><strong>현재</strong><p>{period.current.start} ~ {period.current.end}</p></div><div className="rounded-lg bg-muted p-3"><strong>직전 비교 기간</strong><p>{period.previous.start} ~ {period.previous.end}</p></div></div>
      <p className="text-xs leading-5 text-muted-foreground">현재 주·월의 첫날부터 오늘까지 집계합니다. 비교 기간은 그 앞의 같은 일수입니다. 작업 시간은 예상치이며, 학습 시간은 실제 기록입니다. 습관 일수는 습관마다 실제 완료한 날짜를 중복 없이 셉니다.</p>
      <Table><TableHeader><TableRow><TableHead>항목 / 원본</TableHead><TableHead className="text-right">현재</TableHead><TableHead className="text-right">직전</TableHead><TableHead className="text-right">차이</TableHead></TableRow></TableHeader><TableBody>{metrics.map(({ key, label, unit, href }) => {
        const delta = current.metrics[key] - previous.metrics[key];
        return <TableRow key={key}><TableCell className="min-w-40"><Link href={href} className="underline underline-offset-4">{label}</Link></TableCell><TableCell className="whitespace-nowrap text-right tabular-nums" data-report-metric={key}>{current.availability[key] ? formatMetric(current.metrics[key], unit) : "기록 없음 · 계산 불가"}</TableCell><TableCell className="whitespace-nowrap text-right tabular-nums">{previous.availability[key] ? formatMetric(previous.metrics[key], unit) : "기록 없음 · 계산 불가"}</TableCell><TableCell className="whitespace-nowrap text-right tabular-nums">{current.availability[key] && previous.availability[key] ? `${delta > 0 ? "+" : ""}${formatMetric(delta, unit)}` : "—"}</TableCell></TableRow>;
      })}</TableBody></Table>
      <p className="text-xs text-muted-foreground">가계부의 포함 규칙과 반복·예정 항목을 반영한 금액입니다. 원본 기록이 없는 항목은 계산 불가로 표시합니다. 삭제한 작업·프로젝트·습관은 집계에서 제외합니다. 보관한 습관은 보관 시각 이전의 실천 기록을 포함합니다. 주간 리뷰에 저장된 완료 스냅샷은 그대로 유지됩니다.</p>
    </CardContent></Card>
    <SourceLists title="현재 기간 원본 기록" period={current} />
    <SourceLists title="비교 기간 원본 기록" period={previous} />
  </div>;
}
function SourceLists({ title, period }: { title: string; period: PeriodReport }) {
  const groups = [["tasks", "완료 작업"], ["projects", "프로젝트"], ["study", "학습 기록"], ["habits", "습관 실천"], ["ledger", "수입·지출"]] as const;
  return <Card><CardHeader><CardTitle className="text-base">{title}</CardTitle></CardHeader><CardContent><div className="grid gap-5 lg:grid-cols-3">{groups.map(([key, label]) => <section key={key} aria-label={`${title} ${label}`} className="min-w-0"><h3 className="mb-3 text-sm font-medium">{label} ({period.sources[key].length})</h3>{period.sources[key].length ? <ul className="max-h-72 space-y-3 overflow-y-auto">{period.sources[key].map((source) => <li key={source.id} className="text-sm"><Link href={source.href} className="break-words underline underline-offset-4">{source.title}</Link><p className="text-xs text-muted-foreground">{source.detail}</p></li>)}</ul> : <p className="text-xs text-muted-foreground">이 기간의 기록이 없습니다.</p>}</section>)}</div></CardContent></Card>;
}
