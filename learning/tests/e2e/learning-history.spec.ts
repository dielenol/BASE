import { devices, expect, test } from "@playwright/test";
import pg from "pg";

import { requireLocalTestDatabaseUrl } from "../helpers/local-database";

test("filters every assignment and compares historical submission evidence without rewriting it", async ({ page, browser, baseURL }, testInfo) => {
  test.setTimeout(90_000);
  await page.goto("/learning");
  const connectionString = process.env.TEST_DATABASE_URL;
  const email = process.env.AUTH_DEV_EMAIL;
  if (!connectionString || !email) throw new Error("A dedicated TEST_DATABASE_URL and explicit E2E identity are required");
  const db = new pg.Client({ connectionString: requireLocalTestDatabaseUrl(connectionString) });
  const marker = `제출 이력 ${crypto.randomUUID()}`;
  const assignmentIds: string[] = [];
  await db.connect();
  try {
    const { rows: owners } = await db.query<{ id: string }>("select id from users where lower(email)=lower($1)", [email]);
    if (owners.length !== 1) throw new Error("The E2E owner must already exist");
    const owner = owners[0].id;
    const spec = { title: marker, brief: "제출 전후의 증거를 비교하는 브라우저 검증 과제입니다.", objectives: ["검증"], constraints: ["이력 보존"], acceptanceCriteria: ["다시 열기"], testPlan: ["과거 기록 확인"], reflectionQuestions: ["어떤 증거가 바뀌었나요?"], estimatedMinutes: 30 };
    for (let index = 0; index < 12; index += 1) {
      const { rows } = await db.query<{ id: string }>("insert into learning_assignment_instances(user_id,lesson_id,source,difficulty,spec,status) values($1,$2,'template','standard',$3,$4) returning id", [owner, "week-01-02", { ...spec, title: `${marker} ${index}` }, index === 11 ? "verified" : "needs_revision"]);
      assignmentIds.push(rows[0].id);
    }
    const versionIds: string[] = [];
    for (let index = 0; index < 12; index += 1) {
      const feedback = { summary: `피드백 버전 ${index}`, criteria: [], strengths: [], gaps: [], nextActions: [], recommendation: "revise" };
      const { rows } = await db.query<{ id: string }>("insert into learning_submissions(user_id,assignment_instance_id,implementation_summary,test_evidence,reflection,criteria_checks,ai_feedback,created_at) values($1,$2,$3,$4,$5,'[]'::jsonb,$6,$7) returning id", [owner, assignmentIds[0], `구현 버전 ${index}`, `테스트 증거 버전 ${index}`, `학습 회고 버전 ${index}`, feedback, new Date(Date.UTC(2025, 0, index + 1))]);
      versionIds.push(rows[0].id);
    }

    await page.goto("/learning/assignments?status=needs_revision");
    await expect(page.getByRole("combobox", { name: "과제 상태" })).toContainText("수정 필요");
    await page.getByRole("navigation", { name: "과제 페이지 탐색" }).getByRole("link", { name: "다음 페이지" }).click();
    await expect(page).toHaveURL(/page=2.*status=needs_revision/);
    await page.getByRole("combobox", { name: "과제 상태" }).click();
    await page.getByRole("option", { name: "검증 완료", exact: true }).click();
    await page.getByRole("button", { name: "상태 적용" }).click();
    await expect(page.getByRole("link").filter({ hasText: `${marker} 11` })).toBeVisible();

    await page.goto(`/learning/assignments/${assignmentIds[0]}`);
    await page.getByRole("navigation", { name: "제출 이력 페이지 탐색" }).getByRole("link", { name: "다음 페이지" }).click();
    await expect(page).toHaveURL(/submissionPage=2/);
    await page.getByRole("combobox", { name: "제출 버전", exact: true }).click();
    await page.getByRole("option", { name: new RegExp(versionIds[0].slice(0, 6)) }).click();
    await page.getByRole("combobox", { name: "비교할 제출" }).click();
    await page.getByRole("option", { name: new RegExp(versionIds[11].slice(0, 6)) }).click();
    await page.getByRole("button", { name: "제출 이력 보기" }).click();
    const comparison = page.getByRole("region", { name: "제출 증거와 피드백 비교" });
    await expect(comparison).toContainText("구현 버전 0");
    await expect(comparison).toContainText("구현 버전 11");
    await expect(comparison).toContainText("피드백 버전 0");
    await expect(comparison).toContainText("피드백 버전 11");
    await expect(page.getByRole("button", { name: "피드백 다시 받기" })).toHaveCount(0);

    if (testInfo.project.name === "desktop-chromium") {
      for (const profile of ["Galaxy Z Fold 7 Cover", "Galaxy Z Fold 7"] as const) {
        const context = await browser.newContext({ ...devices[profile], baseURL, storageState: testInfo.project.use.storageState });
        try {
          const foldedPage = await context.newPage();
          await foldedPage.goto(page.url());
          const versionPicker = foldedPage.getByRole("combobox", { name: "제출 버전", exact: true });
          await expect(versionPicker).toBeVisible();
          await versionPicker.focus();
          await expect(versionPicker).toBeFocused();
          await expect(foldedPage.getByRole("region", { name: "제출 증거와 피드백 비교" })).toContainText("피드백 버전 0");
          expect(await foldedPage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
        } finally {
          await context.close();
        }
      }
    }
    const { rows } = await db.query<{ count: number }>("select count(*)::int as count from learning_submissions where assignment_instance_id=$1", [assignmentIds[0]]);
    expect(rows[0].count).toBe(12);
  } finally {
    if (assignmentIds.length) await db.query("delete from learning_assignment_instances where id=any($1::uuid[])", [assignmentIds]);
    await db.end();
  }
});
