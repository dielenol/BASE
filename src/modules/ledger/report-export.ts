import { getReportTotals } from "@/modules/ledger/report-domain";
import type { MonthlyLedgerReportContent } from "@/modules/ledger/report-types";

type ExportRow = [label: string, amount: number, details: string];

// Only the fields visible in the sharing preview belong in downloaded files.
export function getReportExportRows(report: MonthlyLedgerReportContent): ExportRow[] {
  const { expense, balance } = getReportTotals(report);
  return [
    [`${Number(report.month.slice(5))}월 월급`, report.salary, ""],
    ...report.rows.map((row): ExportRow => [row.label, row.amount, row.details]),
    ["지출 합계", expense, ""],
    ["잔액", balance, ""],
  ];
}

function reportTitle(report: MonthlyLedgerReportContent) {
  return `${report.month.slice(0, 4)}년 ${Number(report.month.slice(5))}월 가계부`;
}

export function getReportText(report: MonthlyLedgerReportContent) {
  const cleanCell = (value: string) => value.replace(/[\t\r\n]+/g, " ");
  return [
    reportTitle(report),
    `${report.periodStart} ~ ${report.periodEnd}`,
    "항목\t금액\t상세내역",
    ...getReportExportRows(report).map(([label, amount, details]) =>
      [cleanCell(label), amount.toLocaleString("ko-KR"), cleanCell(details)].join("\t")),
  ].join("\n");
}

export async function copyReportText(report: MonthlyLedgerReportContent) {
  if (!navigator.clipboard) throw new Error("이 브라우저에서는 텍스트 복사를 지원하지 않습니다. 이미지 또는 엑셀로 저장해주세요.");
  await navigator.clipboard.writeText(getReportText(report));
}

export async function downloadReportSpreadsheet(report: MonthlyLedgerReportContent) {
  const XLSX = await import("xlsx");
  const sheet = XLSX.utils.aoa_to_sheet([
    [reportTitle(report)],
    [`${report.periodStart} ~ ${report.periodEnd}`],
    ["항목", "금액", "상세내역"],
    ...getReportExportRows(report),
  ]);
  sheet["!cols"] = [{ wch: 26 }, { wch: 18 }, { wch: 70 }];
  sheet["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 2 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 2 } },
  ];
  for (let row = 3; row < report.rows.length + 6; row += 1) {
    const cell = sheet[XLSX.utils.encode_cell({ r: row, c: 1 })];
    if (cell) cell.z = "#,##0";
  }
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, `${Number(report.month.slice(5))}월`);
  const bytes = XLSX.write(workbook, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
  downloadBlob(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `가계부-${report.month}.xlsx`);
}

export async function downloadReportImage(report: MonthlyLedgerReportContent) {
  await document.fonts.ready;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("이미지를 만들 수 없습니다. 엑셀 저장을 이용해주세요.");
  const font = '21px "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  const padding = 28;
  const columns = [290, 230, 624];
  const lineHeight = 30;
  context.font = font;
  const rows = getReportExportRows(report).map(([label, amount, details]) => {
    const labels = wrapText(context, label, columns[0] - 32);
    const notes = wrapText(context, details, columns[2] - 32);
    return { labels, amount, notes, height: Math.max(60, Math.max(labels.length, notes.length) * lineHeight + 26) };
  });
  const height = 176 + rows.reduce((sum, row) => sum + row.height, 0) + padding;
  if (height > 32_000) throw new Error("이미지로 저장하기에 내용이 너무 깁니다. 엑셀 저장을 이용해주세요.");
  canvas.width = 1200;
  canvas.height = height;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.textBaseline = "middle";
  context.fillStyle = "#171717";
  context.font = `bold ${font.replace("21px", "32px")}`;
  context.fillText(reportTitle(report), padding, 45);
  context.font = font;
  context.fillStyle = "#525252";
  context.fillText(`${report.periodStart} ~ ${report.periodEnd}`, padding, 88);
  let top = 116;
  const drawCell = (left: number, width: number, height: number, fill: string) => {
    context.fillStyle = fill;
    context.fillRect(left, top, width, height);
    context.strokeStyle = "#a3a3a3";
    context.lineWidth = 1;
    context.strokeRect(left, top, width, height);
  };
  let left = padding;
  ["항목", "금액", "상세내역"].forEach((label, index) => {
    drawCell(left, columns[index], 60, "#f4df5b");
    context.fillStyle = "#171717";
    context.font = `bold ${font}`;
    context.textAlign = "center";
    context.fillText(label, left + columns[index] / 2, top + 30);
    left += columns[index];
  });
  top += 60;
  rows.forEach((row, index) => {
    const total = index >= rows.length - 2;
    left = padding;
    columns.forEach((width) => {
      drawCell(left, width, row.height, total ? "#faf6dd" : "#ffffff");
      left += width;
    });
    context.fillStyle = "#171717";
    context.font = total || index === 0 ? `bold ${font}` : font;
    context.textAlign = "left";
    row.labels.forEach((line, lineIndex) => context.fillText(line, padding + 16, top + 28 + lineIndex * lineHeight));
    context.textAlign = "right";
    context.fillText(row.amount.toLocaleString("ko-KR"), padding + columns[0] + columns[1] - 16, top + 28);
    context.textAlign = "left";
    context.font = font;
    row.notes.forEach((line, lineIndex) => context.fillText(line, padding + columns[0] + columns[1] + 16, top + 28 + lineIndex * lineHeight));
    top += row.height;
  });
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
    (value) => value ? resolve(value) : reject(new Error("이미지를 저장하지 못했습니다. 다시 시도해주세요.")), "image/png",
  ));
  downloadBlob(blob, `가계부-${report.month}.png`);
}

function wrapText(context: CanvasRenderingContext2D, text: string, width: number) {
  return text.split(/\r?\n/).flatMap((paragraph) => {
    const lines: string[] = [];
    let current = "";
    for (const character of paragraph) {
      if (current && context.measureText(current + character).width > width) {
        lines.push(current);
        current = "";
      }
      current += character;
    }
    lines.push(current);
    return lines;
  });
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  // Allow the browser to start reading the download before releasing it.
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
