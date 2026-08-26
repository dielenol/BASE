import type { WeeklyReviewSnapshotV1 } from "@/modules/reviews/types";

export function WeeklyReviewSnapshot({
  snapshot,
  compact = false,
}: {
  snapshot: WeeklyReviewSnapshotV1;
  compact?: boolean;
}) {
  return (
    <div className="space-y-3" data-review-snapshot>
      <p className="text-xs text-muted-foreground">
        {formatPeriod(snapshot.period.weekStart, snapshot.period.periodEnd)} · {snapshot.period.timeZone}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <SnapshotSection title="작업">
          <Metric label="생성한 최상위 작업" value={`${snapshot.tasks.createdCount}개`} />
          <Metric label="완료한 최상위 작업" value={`${snapshot.tasks.completedCount}개`} />
          {!compact && (
            <>
              <Metric
                label="완료 작업 예상시간"
                value={formatMinutes(snapshot.tasks.completedEstimatedMinutes)}
              />
              <Metric
                label="예상시간 미입력"
                value={`${snapshot.tasks.completedUnestimatedCount}개`}
              />
            </>
          )}
          <Metric label="정리 대기" value={`${snapshot.tasks.outstandingCount}개`} />
        </SnapshotSection>
        <SnapshotSection title="프로젝트">
          <Metric label="작업 완료로 진전" value={`${snapshot.projects.progressedCount}개`} />
          <Metric label="완료" value={`${snapshot.projects.completedCount}개`} />
          <Metric label="다음 행동 없음" value={`${snapshot.projects.noNextActionCount}개`} />
          {!compact && snapshot.projects.progressedNames.length > 0 && (
            <NameList label="진전된 프로젝트" names={snapshot.projects.progressedNames} />
          )}
          {!compact && snapshot.projects.noNextActionNames.length > 0 && (
            <NameList label="다음 행동이 없는 프로젝트" names={snapshot.projects.noNextActionNames} />
          )}
        </SnapshotSection>
        <SnapshotSection title="캘린더">
          <Metric
            label="08:00~20:00 일정 점유"
            value={snapshot.calendar.status === "available"
              ? formatMinutes(snapshot.calendar.busyMinutes ?? 0)
              : "확인 불가"}
          />
          <Metric label="작업 시간 블록" value={formatMinutes(snapshot.calendar.taskBlockMinutes)} />
        </SnapshotSection>
        <SnapshotSection title="가계">
          <Metric label="수입" value={formatWon(snapshot.ledger.income)} />
          <Metric label="지출" value={formatWon(snapshot.ledger.expense)} />
          {!compact && <Metric label="현금흐름" value={formatSignedWon(snapshot.ledger.cashFlow)} />}
          <Metric
            label="전주 동일 기간 대비"
            value={formatExpenseChange(
              snapshot.ledger.expenseDelta,
              snapshot.ledger.expenseChangeRate,
            )}
          />
        </SnapshotSection>
      </div>
    </div>
  );
}

function SnapshotSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-xl border bg-background p-4">
      <h3 className="mb-3 text-sm font-semibold">{title}</h3>
      <dl className="space-y-2">{children}</dl>
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 items-start justify-between gap-3 text-sm">
      <dt className="min-w-0 text-muted-foreground">{label}</dt>
      <dd className="shrink-0 text-right font-medium tabular-nums">{value}</dd>
    </div>
  );
}

function NameList({ label, names }: { label: string; names: string[] }) {
  return (
    <div className="border-t pt-2 text-xs">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-1 break-words leading-5">{names.join(", ")}</dd>
    </div>
  );
}

function formatPeriod(start: string, end: string) {
  const formatter = new Intl.DateTimeFormat("ko-KR", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  return `${formatter.format(new Date(`${start}T00:00:00Z`))} ~ ${formatter.format(new Date(`${end}T00:00:00Z`))}`;
}

function formatMinutes(minutes: number) {
  if (minutes < 60) return `${minutes}분`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder ? `${hours}시간 ${remainder}분` : `${hours}시간`;
}

function formatWon(amount: number) {
  return `${new Intl.NumberFormat("ko-KR").format(amount)}원`;
}

function formatSignedWon(amount: number) {
  return `${amount > 0 ? "+" : ""}${formatWon(amount)}`;
}

function formatExpenseChange(delta: number, rate: number | null) {
  if (rate === null) return delta === 0 ? "변화 없음" : `${formatSignedWon(delta)} · 비교 기준 없음`;
  return `${formatSignedWon(delta)} · ${rate > 0 ? "+" : ""}${Math.round(rate * 100)}%`;
}
