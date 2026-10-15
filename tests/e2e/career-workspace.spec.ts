import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { Client } from "pg";
import type { CareerWorkspace } from "../../src/modules/career/repository";

async function choose(page: Page, field: Locator, label: string) {
  await field.click();
  const option = page.getByRole("option", { name: label, exact: true });
  await option.click();
  await expect(field).toHaveText(label);
  await expect(field).toHaveAttribute("aria-expanded", "false");
  // Closing animation and focus restoration can still move a mobile viewport.
  await expect(option).toBeHidden();
  await expect(field).toBeFocused();
}
async function noOverflow(page: Page) { expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); }

test("authors career evidence, freezes a resume submission, and links the next task from the UI", async ({ page }, testInfo) => {
  test.setTimeout(150_000);
  const suffix = `${testInfo.project.name}-${randomUUID()}`;
  const caseTitle = `사례-${suffix}`;
  const resumeName = `이력서-${suffix}`;
  const company = `회사-${suffix}`;
  const activityName = `면접 준비-${suffix}`;
  const initial = await (await page.request.get("/api/v1/career")).json() as CareerWorkspace;
  let caseId = "", resumeId = "", versionId = "", applicationId = "", taskId = "";
  try {
    await page.goto("/career?tab=profile");
    await expect(page.getByRole("heading", { name: "커리어", exact: true })).toBeVisible();
    const profile = page.getByRole("tabpanel", { name: "경력 자료", exact: true });
    await profile.getByLabel("이름", { exact: true }).fill(`지원자-${suffix}`);
    await profile.getByLabel("직무 / 한 줄 소개", { exact: true }).fill("웹 엔지니어");
    await profile.getByLabel("비공개 메모", { exact: true }).fill("공개하면 안 되는 희망 조건");
    await page.route("**/api/v1/career/profile", (route) => route.fulfill({ status: 500, json: { error: "temporary failure" } }));
    await profile.getByRole("button", { name: "경력 자료 저장", exact: true }).click();
    await expect(profile.getByRole("alert")).toBeVisible();
    await expect(profile.getByLabel("이름", { exact: true })).toHaveValue(`지원자-${suffix}`);
    await page.unroute("**/api/v1/career/profile");
    const profileSave = page.waitForResponse((r) => r.url().endsWith("/api/v1/career/profile") && r.request().method() === "PATCH");
    await profile.getByRole("button", { name: "경력 자료 저장", exact: true }).click(); expect((await profileSave).ok()).toBe(true);
    await expect(profile.getByRole("status")).toHaveText("저장했습니다.");
    await page.getByRole("tab", { name: "포트폴리오", exact: true }).click();
    const portfolio = page.getByRole("tabpanel", { name: "포트폴리오", exact: true });
    await portfolio.getByRole("button", { name: "새 기술 사례", exact: true }).click();
    await portfolio.getByLabel("사례 제목", { exact: true }).fill(caseTitle);
    await portfolio.getByLabel("사례 주소 이름", { exact: true }).fill(`case-${suffix.toLowerCase()}`);
    await portfolio.getByLabel("문제와 배경", { exact: true }).fill("느린 조회 응답의 원인을 측정했습니다.");
    await portfolio.getByLabel("검토한 대안과 선택 이유", { exact: true }).fill("캐시와 인덱스 대안을 비교했습니다.");
    await portfolio.getByLabel("결과와 검증 근거", { exact: true }).fill("부하 테스트로 응답 시간 개선을 확인했습니다.");
    const caseSave = page.waitForResponse((r) => r.url().endsWith("/api/v1/career/cases") && r.request().method() === "POST");
    await portfolio.getByRole("button", { name: "기술 사례 저장", exact: true }).click(); const caseResponse = await caseSave; expect(caseResponse.status()).toBe(201); caseId = (await caseResponse.json()).case.id;
    await expect(portfolio.getByRole("heading", { name: caseTitle, exact: true })).toBeVisible();
    await portfolio.getByRole("checkbox", { name: `${caseTitle} 대표 사례`, exact: true }).check();
    const portfolioPreviewPromise = page.waitForEvent("popup");
    await portfolio.getByRole("link", { name: "선택 사례 미리보기", exact: true }).click();
    const portfolioPreview = await portfolioPreviewPromise;
    await expect(portfolioPreview.getByRole("heading", { name: caseTitle, exact: true, level: 2 })).toBeVisible();
    await expect(portfolioPreview.getByText("캐시와 인덱스 대안을 비교했습니다.", { exact: true })).toBeVisible();
    await expect(portfolioPreview.getByRole("link", { name: "사례 읽기", exact: true })).toHaveAttribute("href", `#case-case-${suffix.toLowerCase()}`);
    await portfolioPreview.close();
    await page.getByRole("tab", { name: "이력서", exact: true }).click();
    const resumes = page.getByRole("tabpanel", { name: "이력서", exact: true });
    await resumes.getByRole("button", { name: "새 이력서", exact: true }).click();
    await resumes.getByLabel("이력서 이름", { exact: true }).fill(resumeName);
    await expect(resumes.getByLabel("이름", { exact: true })).toHaveValue(`지원자-${suffix}`);
    await resumes.getByRole("checkbox", { name: caseTitle, exact: true }).check();
    await resumes.getByRole("button", { name: "선택 사례 추가", exact: true }).click();
    await resumes.getByLabel("저장할 버전 이름", { exact: true }).fill(`${resumeName}-제출본`);
    const versionSave = page.waitForResponse((r) => /\/api\/v1\/career\/resumes\/[^/]+\/versions$/.test(r.url()) && r.request().method() === "POST");
    await resumes.getByRole("button", { name: "저장하고 버전 만들기", exact: true }).click(); const versionResponse = await versionSave; expect(versionResponse.status()).toBe(201); const version = (await versionResponse.json()).version; versionId = version.id; resumeId = version.resumeId;
    await expect(resumes.getByText(`${resumeName}-제출본`, { exact: true })).toBeVisible();
    const popupPromise = page.waitForEvent("popup");
    await resumes.locator(`a[href="/career/resumes/${versionId}/preview"]`).click();
    const preview = await popupPromise; await expect(preview.getByRole("heading", { name: `지원자-${suffix}`, exact: true })).toBeVisible(); await expect(preview.getByRole("button", { name: "인쇄 · PDF로 저장", exact: true })).toBeVisible(); await expect(preview.getByText("공개하면 안 되는 희망 조건", { exact: true })).toHaveCount(0); await preview.emulateMedia({ media: "print" }); await expect(preview.locator("[data-quick-add]")).toBeHidden(); await expect(preview.locator(".safe-bottom")).toBeHidden(); const pdfPath = testInfo.outputPath("private-resume-a4.pdf"); await preview.pdf({ path: pdfPath, format: "A4", printBackground: false }); await testInfo.attach("private-resume-a4.pdf", { path: pdfPath, contentType: "application/pdf" }); await preview.close();
    await page.getByRole("tab", { name: "지원 현황", exact: true }).click();
    const applications = page.getByRole("tabpanel", { name: "지원 현황", exact: true });
    await applications.getByRole("button", { name: "공고 추가", exact: true }).click();
    await applications.getByLabel("회사", { exact: true }).fill(company); await applications.getByLabel("직무", { exact: true }).fill("프론트엔드 엔지니어");
    const appSave = page.waitForResponse((r) => r.url().endsWith("/api/v1/career/applications") && r.request().method() === "POST");
    await applications.getByRole("button", { name: "공고 정보 저장", exact: true }).click(); const appResponse = await appSave; expect(appResponse.status()).toBe(201); applicationId = (await appResponse.json()).application.id;
    await page.goto(`/career?tab=applications&applicationId=${applicationId}`);
    const apps = page.getByRole("tabpanel", { name: "지원 현황", exact: true });
    await expect(apps.getByRole("heading", { name: `${company} 지원 관리`, exact: true })).toBeVisible();
    await choose(page, apps.getByLabel("제출한 이력서 버전", { exact: true }), `${resumeName}-제출본`);
    await apps.getByRole("checkbox", { name: caseTitle, exact: true }).check();
    await apps.getByLabel("제출 파일 이름 (기록용)", { exact: true }).fill("submitted.pdf");
    const submitted = page.waitForResponse((r) => r.url().endsWith(`/applications/${applicationId}/submission`) && r.request().method() === "POST");
    await apps.getByRole("button", { name: "제출 자료 기록", exact: true }).click(); expect((await submitted).status()).toBe(201);
    await expect(apps.getByLabel("지원 진행 상태", { exact: true })).toHaveText("지원 완료");
    const activityForm = apps.locator("form").filter({ has: page.getByText("새 활동", { exact: true }) });
    await activityForm.getByLabel("활동 이름", { exact: true }).fill(`초안-${activityName}`);
    const activitySave = page.waitForResponse((r) => r.url().endsWith(`/applications/${applicationId}/activities`) && r.request().method() === "POST");
    await activityForm.getByRole("button", { name: "활동 추가", exact: true }).click(); expect((await activitySave).status()).toBe(201);
    const savedActivity = apps.locator("form").filter({ has: page.getByRole("button", { name: "활동 수정", exact: true }) });
    await savedActivity.getByLabel("활동 이름", { exact: true }).fill(activityName);
    await savedActivity.getByLabel("활동 메모", { exact: true }).fill("수정한 준비 내용을 할 일에도 사용합니다.");
    await expect(savedActivity.getByRole("button", { name: "할 일 만들고 연결", exact: true })).toBeDisabled();
    const unsavedActivityImage = testInfo.outputPath("unsaved-activity-links.png");
    await savedActivity.screenshot({ path: unsavedActivityImage });
    await testInfo.attach("unsaved-activity-links.png", { path: unsavedActivityImage, contentType: "image/png" });
    const activityUpdate = page.waitForResponse((r) => /\/activities\/[^/]+$/.test(r.url()) && r.request().method() === "PATCH");
    await savedActivity.getByRole("button", { name: "활동 수정", exact: true }).click(); expect((await activityUpdate).ok()).toBe(true);
    await expect(savedActivity.getByRole("button", { name: "할 일 만들고 연결", exact: true })).toBeEnabled();
    const createdTask = page.waitForResponse((r) => /\/activities\/[^/]+\/task$/.test(r.url()) && r.request().method() === "POST");
    await apps.getByRole("button", { name: "할 일 만들고 연결", exact: true }).click(); expect((await createdTask).status()).toBe(201);
    const fresh = await (await page.request.get("/api/v1/career")).json() as CareerWorkspace;
    await expect(savedActivity.getByLabel("활동 이름", { exact: true })).toHaveValue(activityName);
    await expect(savedActivity.getByLabel("활동 메모", { exact: true })).toHaveValue("수정한 준비 내용을 할 일에도 사용합니다.");
    taskId = fresh.activities.find((a) => a.applicationId === applicationId && a.title === activityName)?.taskId ?? "";
    expect(taskId).not.toBe(""); expect(fresh.applications.find((a) => a.id === applicationId)?.submission?.resume.projects[0].title).toBe(caseTitle);
    const currentCase = fresh.cases.find((c) => c.id === caseId)!;
    expect((await page.request.patch(`/api/v1/career/cases/${caseId}`, { data: { content: { ...currentCase.content, problem: "CHANGED_CASE_AFTER_SUBMISSION" } } })).ok()).toBe(true);
    const currentResume = fresh.resumes.find((r) => r.id === resumeId)!;
    expect((await page.request.patch(`/api/v1/career/resumes/${resumeId}`, { data: { name: currentResume.name, content: { ...currentResume.content, name: "CHANGED_RESUME_AFTER_SUBMISSION" } } })).ok()).toBe(true);
    const submissionPreviewPromise = page.waitForEvent("popup");
    await apps.getByRole("link", { name: "제출 당시 자료 확인", exact: true }).click();
    const submissionPreview = await submissionPreviewPromise;
    await expect(submissionPreview.locator(".career-resume").getByRole("heading", { name: `지원자-${suffix}`, exact: true })).toBeVisible();
    await expect(submissionPreview.getByText("느린 조회 응답의 원인을 측정했습니다.", { exact: true })).toBeVisible();
    await expect(submissionPreview.getByText("submitted.pdf", { exact: true })).toBeVisible();
    await expect(submissionPreview.getByText("CHANGED_CASE_AFTER_SUBMISSION", { exact: true })).toHaveCount(0);
    await expect(submissionPreview.getByText("CHANGED_RESUME_AFTER_SUBMISSION", { exact: true })).toHaveCount(0);
    await submissionPreview.close();
    await noOverflow(page);
    await page.goto("/today");
    await expect(page.locator("#app-main").getByText(activityName, { exact: true })).toBeVisible();
  } finally {
    await page.request.patch("/api/v1/career/profile", { data: { content: initial.profile.content, featuredCaseIds: initial.profile.featuredCaseIds } });
    if (taskId) await page.request.delete(`/api/v1/tasks/${taskId}`);
    const client = new Client({ connectionString: process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL });
    await client.connect();
    try { if (applicationId) await client.query("delete from career_applications where id=$1", [applicationId]); if (versionId) await client.query("delete from career_resume_versions where id=$1", [versionId]); if (resumeId) await client.query("delete from career_resumes where id=$1", [resumeId]); if (caseId) await client.query("delete from career_cases where id=$1", [caseId]); }
    finally { await client.end(); }
  }
});

for (const [name, viewport] of [["Galaxy Fold cover", { width: 344, height: 882 }], ["Galaxy Fold main", { width: 690, height: 829 }]] as const) {
  test.describe(name, () => {
    test.use({ viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    test("fits all career tabs and keeps unsaved profile changes while switching", async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== "desktop-chromium", "Dedicated Fold contexts run once.");
      await page.goto("/career?tab=profile");
      const profile = page.getByRole("tabpanel", { name: "경력 자료", exact: true });
      await profile.getByLabel("희망 직무", { exact: true }).fill("아직 저장하지 않은 입력");
      await noOverflow(page);
      for (const tab of ["개요", "이력서", "포트폴리오", "지원 현황", "경력 자료"]) {
        await page.getByRole("tab", { name: tab, exact: true }).click(); await noOverflow(page);
        const file = `${name.toLowerCase().replaceAll(" ", "-")}-${tab}.png`;
        const path = testInfo.outputPath(file);
        await page.screenshot({ path, fullPage: true });
        await testInfo.attach(file, { path, contentType: "image/png" });
      }
      await expect(profile.getByLabel("희망 직무", { exact: true })).toHaveValue("아직 저장하지 않은 입력");
      await expect(profile.getByRole("button", { name: "경력 자료 저장", exact: true })).toBeVisible();
      await profile.getByRole("button", { name: "경력 자료 저장", exact: true }).focus();
      await expect(profile.getByRole("button", { name: "경력 자료 저장", exact: true })).toBeFocused();
    });
  });
}
