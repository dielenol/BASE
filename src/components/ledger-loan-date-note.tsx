/** Keep the contractual installment date visible when cash moves on another day. */
export function LedgerLoanDateNote({
  contractualDate,
  paymentDate,
  scheduledDate = paymentDate,
}: {
  contractualDate?: string;
  paymentDate: string;
  scheduledDate?: string;
}) {
  if (!contractualDate || (contractualDate === paymentDate && contractualDate === scheduledDate)) return null;
  return (
    <span className="mt-1 block text-[11px] font-normal leading-relaxed text-muted-foreground">
      기준 {formatLoanDateWithWeekday(contractualDate)}
      {contractualDate !== scheduledDate ? " · 휴일 조정" : ""}
      {scheduledDate !== paymentDate ? <span className="block">예정 {formatLoanDateWithWeekday(scheduledDate)}</span> : null}
    </span>
  );
}

export function formatLoanDateWithWeekday(date: string) {
  const [, month, day] = date.split("-").map(Number);
  const weekday = new Intl.DateTimeFormat("ko-KR", { weekday: "short", timeZone: "UTC" })
    .format(new Date(`${date}T00:00:00Z`));
  return `${month}월 ${day}일(${weekday})`;
}
