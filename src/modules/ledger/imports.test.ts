import { readFileSync } from "node:fs";

import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";

import { parseHyundaiCardStatement } from "@/modules/ledger/hyundai-card";
import { readLedgerImportForm } from "@/modules/ledger/imports";
import { parseKbBankStatement } from "@/modules/ledger/kb-bank";

describe("ledger statement parsers", () => {
  it("parses Hyundai Card HTML, records canceled rows, and keeps installment data", () => {
    const html = `
      <table>
        <tr><td>2026년 7월 이용내역</td></tr>
        <tr>
          <th>승인일</th><th>승인시각</th><th>카드종류</th><th>가맹점명</th>
          <th>승인금액</th><th>이용구분</th><th>할부개월</th><th>승인번호</th>
          <th>취소일</th><th>승인구분</th>
        </tr>
        <tr>
          <td>2026.07.14</td><td>12:30</td><td>M Edition</td><td>동네 카페</td>
          <td>120,000</td><td>할부</td><td>3</td><td>001234</td><td>-</td><td>승인</td>
        </tr>
        <tr>
          <td>2026.07.13</td><td>09:10</td><td>M Edition</td><td>취소 상점</td>
          <td>10,000</td><td>일시불</td><td>0</td><td>009999</td><td>2026.07.14</td><td>취소</td>
        </tr>
      </table>`;

    const parsed = parseHyundaiCardStatement(Buffer.from(html), "hyundai.xls");
    expect(parsed.entries).toHaveLength(1);
    expect(parsed.entries[0]).toMatchObject({
      title: "동네 카페",
      amount: 120_000,
      category: "개인 식비/카페",
      source: "hyundai-card",
      installment: { totalAmount: 120_000, totalMonths: 3 },
    });
    expect(parsed.entries[0].sourceKey).toContain("hyundai-card:2026-07-14");
    expect(parsed.latestApprovedDate).toBe("2026-07-14");
    expect(parsed.reconciliations).toHaveLength(1);
    expect(parsed.reconciliations[0]).toMatchObject({
      title: "취소 상점",
      reason: "cancelled",
    });
  });

  it("parses anonymized current-format fixtures for both sources", () => {
    const hyundaiBuffer = readFileSync(new URL("../../../tests/fixtures/ledger/hyundai-card-anonymized.html", import.meta.url));
    const hyundai = parseHyundaiCardStatement(hyundaiBuffer, "hyundai-card-anonymized.html");
    expect(hyundai).toMatchObject({ latestApprovedDate: "2026-08-06" });
    expect(hyundai.entries).toHaveLength(2);
    expect(hyundai.reconciliations.map((item) => item.reason)).toEqual([
      "cancelled",
      "refunded",
    ]);

    const fixture = JSON.parse(
      readFileSync(new URL("../../../tests/fixtures/ledger/kb-bank-anonymized.json", import.meta.url), "utf8"),
    ) as { sheetName: string; rows: Array<Array<string>> };
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(fixture.rows), fixture.sheetName);
    const kbBuffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
    const kb = parseKbBankStatement(kbBuffer, "kb-bank-anonymized.xlsx");
    expect(kb.entries).toHaveLength(3);
    expect(kb).toMatchObject({ latestApprovedDate: "2026-08-06" });
    expect(kb.entries[1]).toMatchObject({ aggregationStatus: "excluded" });
  });

  it("parses a binary Hyundai Card XLS workbook", () => {
    const rows = [
      ["2026년 8월 이용내역"],
      [
        "승인일",
        "승인시각",
        "카드종류",
        "가맹점명",
        "승인금액",
        "이용구분",
        "할부개월",
        "승인번호",
        "취소일",
        "승인구분",
      ],
      ["2026.08.07", "10:30", "M Test", "바이너리 테스트 상점", "22,000", "일시불", "0", "800701", "-", "승인"],
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "이용내역");
    const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xls" }) as Buffer;

    const parsed = parseHyundaiCardStatement(buffer, "hyundai-binary.xls");
    expect(parsed.entries).toHaveLength(1);
    expect(parsed.entries[0]).toMatchObject({
      title: "바이너리 테스트 상점",
      amount: 22_000,
      source: "hyundai-card",
    });
  });

  it("decodes a legacy CP949 Hyundai Card HTML export", () => {
    const fixture = Buffer.from(
      "PGh0bWw+PGhlYWQ+PG1ldGEgY2hhcnNldD0iZXVjLWtyIj48L2hlYWQ+PGJvZHk+PHRhYmxlPjx0cj48dGQ+MjAyNrPiIDi/+SDAzL/rs7u/qjwvdGQ+PC90cj48dHI+PHRoPr3CwM7AzzwvdGg+PHRoPr3CwM69w7CiPC90aD48dGg+xKu15cG+t/k8L3RoPjx0aD6wobjNwaG47TwvdGg+PHRoPr3CwM6x3b7XPC90aD48dGg+wMy/67G4utA8L3RoPjx0aD7H0rrOsLO/+TwvdGg+PHRoPr3CwM65+MijPC90aD48dGg+w+u80sDPPC90aD48dGg+vcLAzrG4utA8L3RoPjwvdHI+PHRyPjx0ZD4yMDI2LjA4LjA3PC90ZD48dGQ+MTE6MzA8L3RkPjx0ZD5NIFRlc3Q8L3RkPjx0ZD7AzsTatfkgxde9usauILvzwaE8L3RkPjx0ZD4xNSwwMDA8L3RkPjx0ZD7Az73DutI8L3RkPjx0ZD4wPC90ZD48dGQ+ODAwNzAyPC90ZD48dGQ+LTwvdGQ+PHRkPr3CwM48L3RkPjwvdHI+PC90YWJsZT48L2JvZHk+PC9odG1sPg==",
      "base64",
    );

    const parsed = parseHyundaiCardStatement(fixture, "hyundai-cp949.xls");
    expect(parsed.entries).toHaveLength(1);
    expect(parsed.entries[0]).toMatchObject({
      title: "인코딩 테스트 상점",
      amount: 15_000,
      source: "hyundai-card",
    });
  });

  it("parses KB workbook rows and flags card payment duplication", () => {
    const rows = [
      ["계좌번호", "123-456"],
      [],
      ["거래일시", "적요", "보낸분/받는분", "송금메모", "출금액", "입금액", "잔액", "거래점"],
      ["2026.07.14 08:00", "카드대금", "현대카드", "", "300,000", "", "1,000,000", "인터넷"],
      ["2026.07.14 09:00", "급여", "회사", "7월 급여", "", "4,000,000", "5,000,000", "본점"],
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "거래내역");
    const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;

    const parsed = parseKbBankStatement(buffer, "kb.xlsx");
    expect(parsed.entries).toHaveLength(2);
    expect(parsed.entries[0]).toMatchObject({
      kind: "expense",
      aggregationStatus: "excluded",
      source: "kb-bank",
    });
    expect(parsed.entries[1]).toMatchObject({
      kind: "income",
      aggregationStatus: "included",
      title: "회사",
      amount: 4_000_000,
    });
    expect(parsed.statementName).toContain("123-456");
  });

  it("keeps same-second KB transactions distinct when their balances differ", () => {
    const rows = [
      ["계좌번호", "123-456"],
      [],
      ["거래일시", "적요", "보낸분/받는분", "송금메모", "출금액", "입금액", "잔액", "거래점"],
      ["2026.07.14 08:00:00", "체크카드", "동일 상점", "", "10,000", "", "990,000", "모바일"],
      ["2026.07.14 08:00:00", "체크카드", "동일 상점", "", "10,000", "", "980,000", "모바일"],
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "거래내역");
    const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;

    const parsed = parseKbBankStatement(buffer, "kb-same-second.xlsx");
    expect(parsed.entries).toHaveLength(2);
    expect(parsed.entries[0].sourceKey).not.toBe(parsed.entries[1].sourceKey);
    expect(parsed.entries[0].fingerprint).not.toBe(parsed.entries[1].fingerprint);
  });

  it("preserves Korean KB transactions and import identities across binary XLS and XLSX", () => {
    const rows = [
      ["계좌번호", "KB-BINARY-TEST"],
      ["거래일시", "적요", "보낸분/받는분", "송금메모", "출금액", "입금액", "잔액", "거래점"],
      ["2026.08.07 09:00:00", "체크카드", "한글 카페", "아침 식사", "15,000", "", "985,000", "모바일"],
      ["2026.08.07 09:00:00", "체크카드", "한글 카페", "아침 식사", "15,000", "", "970,000", "모바일"],
      ["2026.08.07 10:00:00", "급여", "한글 회사", "8월 급여", "", "4,000,000", "4,970,000", "본점"],
      ["2026.08.07 11:00:00", "카드대금", "현대카드", "", "300,000", "", "4,670,000", "인터넷"],
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "거래내역");
    const binaryBuffer = XLSX.write(workbook, { type: "buffer", bookType: "xls" }) as Buffer;
    const xlsxBuffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
    // An OLE compound-file signature proves this exercises binary XLS, not HTML with an .xls name.
    expect(binaryBuffer.subarray(0, 8).toString("hex")).toBe("d0cf11e0a1b11ae1");

    const binary = parseKbBankStatement(binaryBuffer, "kb-binary.xls");
    const modern = parseKbBankStatement(xlsxBuffer, "kb-modern.xlsx");
    expect(binary).toMatchObject({
      statementName: "KB국민은행 거래내역 / KB-BINARY-TEST",
      latestApprovedDate: "2026-08-07",
    });
    expect(binary.entries).toMatchObject([
      { title: "한글 카페", amount: 15_000, kind: "expense", aggregationStatus: "included" },
      { title: "한글 카페", amount: 15_000, kind: "expense", aggregationStatus: "included" },
      { title: "한글 회사", amount: 4_000_000, kind: "income", aggregationStatus: "included" },
      { title: "현대카드", amount: 300_000, kind: "expense", aggregationStatus: "excluded" },
    ]);
    expect(binary.entries[0].memo).toContain("송금메모 아침 식사");
    expect(binary.entries[2].memo).toContain("송금메모 8월 급여");
    for (const [index, entry] of binary.entries.entries()) {
      expect(entry.source).toBe("kb-bank");
      expect(entry.sourceFileName).toBe("kb-binary.xls");
      expect(entry.account).toBe("KB국민은행 KB-BINARY-TEST");
      expect(entry.fingerprint).toMatch(/^[a-f0-9]{64}$/);
      expect(entry).toMatchObject({
        id: modern.entries[index].id,
        sourceKey: modern.entries[index].sourceKey,
        fingerprint: modern.entries[index].fingerprint,
        duplicateKey: modern.entries[index].duplicateKey,
      });
    }
    expect(new Set(binary.entries.map((entry) => entry.sourceKey)).size).toBe(4);
    expect(new Set(binary.entries.map((entry) => entry.fingerprint)).size).toBe(4);
    expect(binary.entries[0].duplicateKey).toBe(binary.entries[1].duplicateKey);
  });

  it("decodes fixed CP949 BIFF5 KB bytes without test-side codepage initialization", () => {
    // Synthetic BIFF5 workbook stream: CodePage record 949 and CP949-encoded LABEL records.
    // Keep the bytes fixed: generating them with the active XLSX writer or installing its
    // codepage table here would conceal the production reader's legacy decoding regression.
    const fixture = Buffer.from(
      readFileSync(new URL("../../../tests/fixtures/ledger/kb-bank-cp949-biff5.base64", import.meta.url), "utf8"),
      "base64",
    );

    const parsed = parseKbBankStatement(fixture, "kb-cp949-biff5.xls");
    expect(parsed.statementName).toBe("KB국민은행 거래내역 / CP949-TEST");
    expect(parsed.entries).toMatchObject([
      { title: "한글 카페", amount: 15_000, kind: "expense", aggregationStatus: "included" },
      { title: "한글 회사", amount: 4_000_000, kind: "income", aggregationStatus: "included" },
    ]);
    expect(parsed.entries[0].sourceKey).toBe(
      "kb-bank:CP949-TEST:2026.08.07 09:00:00:체크카드:한글 카페::15000:0:985,000",
    );
    expect(parsed.entries[1].memo).toContain("송금메모 8월 급여");
    expect(parsed.entries[0].fingerprint).not.toBe(parsed.entries[1].fingerprint);
  });
});

describe("ledger import upload validation", () => {
  it("rejects a file type that does not belong to the selected source", async () => {
    const formData = new FormData();
    formData.set("source", "hyundai-card");
    formData.set("file", new File(["not a statement"], "statement.pdf"));

    await expect(readLedgerImportForm(new Request("http://life-os.local/api/v1/ledger/imports", {
      method: "POST",
      body: formData,
    }))).rejects.toMatchObject({
      status: 400,
      code: "INVALID_LEDGER_FILE_TYPE",
    });
  });

  it("reads a valid multipart upload into the same preview batch", async () => {
    const html = `
      <table>
        <tr><td>2026년 7월 이용내역</td></tr>
        <tr>
          <th>승인일</th><th>승인시각</th><th>카드종류</th><th>가맹점명</th>
          <th>승인금액</th><th>이용구분</th><th>할부개월</th><th>승인번호</th>
          <th>취소일</th><th>승인구분</th>
        </tr>
        <tr>
          <td>2026.07.24</td><td>18:10</td><td>M Edition</td><td>테스트 상점</td>
          <td>25,000</td><td>일시불</td><td>0</td><td>002024</td><td>-</td><td>승인</td>
        </tr>
      </table>`;
    const formData = new FormData();
    formData.set("source", "hyundai-card");
    formData.set("file", new File([html], "statement.xls", { type: "text/html" }));

    const result = await readLedgerImportForm(new Request("http://life-os.local/api/v1/ledger/imports", {
      method: "POST",
      body: formData,
    }));

    expect(result.source).toBe("hyundai-card");
    expect(result.file.name).toBe("statement.xls");
    expect(result.batch.entries).toHaveLength(1);
    expect(result.batch.entries[0]).toMatchObject({
      title: "테스트 상점",
      amount: 25_000,
      source: "hyundai-card",
    });
    expect(result.batch.fileHash).toMatch(/^[a-f0-9]{64}$/);
    expect(result.batch.parserVersion).toBe("2026-08-v4");
  });
});
