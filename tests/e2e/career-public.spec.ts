import { randomUUID } from "node:crypto";
import { devices, expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { Client } from "pg";
import type { CareerCaseContent, CareerProfileContent, ResumeContent } from "../../src/modules/career/types";

test("publishes frozen career snapshots with anonymous access, revocation and Fold print layout", async ({ browser, page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Dedicated Galaxy Fold cover/main contexts provide the mobile scope once.");
  test.setTimeout(120_000);
  const baseURL = testInfo.project.use.baseURL;
  const anonymous = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
  const publicPage = await anonymous.newPage();
  const fixture = `career-${randomUUID()}`;
  const privateMarker = `private-${fixture}`;
  const title = `커리어 공개 사례 ${fixture}`;
  const summary = "서비스의 성능과 데이터 일관성을 개선하며 문제의 원인을 검증하고 설계 결정을 기록했습니다. ".repeat(12);
  const content: CareerCaseContent = { title, slug: fixture, summary, problem: "문제를 재현하고 측정했습니다.", role: "프런트엔드와 API 구현", constraints: "기존 데이터와 사용자 흐름 유지", alternatives: "캐시와 쿼리 최적화 비교", solution: summary, outcome: "응답 시간 개선", lessons: "관측 가능한 근거로 판단", technologies: ["TypeScript", "PostgreSQL"], evidenceLinks: [{ label: "설계 근거", url: "https://example.com/evidence" }], demoUrl: "", repositoryUrl: "https://example.com/repository", imageIds: [] };
  const profile: CareerProfileContent = { name: "공개 이름", headline: "웹 엔지니어", summary, publicEmail: "public-contact@example.com", links: [{ label: "GitHub", url: "https://example.com/profile" }], skills: ["TypeScript", "SQL"], experiences: [], education: [], targetRole: `${privateMarker}-target`, workPreference: `${privateMarker}-preference`, salaryExpectation: `${privateMarker}-salary`, privateNotes: `${privateMarker}-note` };
  const resumeContent: ResumeContent = { name: profile.name, headline: profile.headline, summary, publicEmail: profile.publicEmail, links: profile.links, skills: profile.skills, experiences: [{ company: "회사", role: "엔지니어", startDate: "2024.01", endDate: "", summary }], education: [{ school: "학교", degree: "컴퓨터공학", period: "2018–2022" }], projects: [{ title, summary, url: "https://example.com/project" }] };
  const initial = await (await page.request.get("/api/v1/career")).json();
  const priorPublications = (await (await page.request.get("/api/v1/career/publications")).json()).publications as { id: string; userId: string; active: boolean }[];
  const priorActive = priorPublications.filter((entry) => entry.active);
  let caseId = "";
  let resumeId = "";
  let versionId = "";
  let publicationOwner = "";
  const ownedPublicationIds: string[] = [];
  async function publish(data: unknown) {
    const response = await page.request.post("/api/v1/career/publications", { data });
    expect(response.status()).toBe(201);
    const entry = (await response.json()).publication;
    publicationOwner = entry.userId;
    ownedPublicationIds.push(entry.id);
  }
  async function noPrivatePayload(request: APIRequestContext, path: string) {
    const headerVariants: Record<string, string>[] = [{}, { rsc: "1" }];
    for (const headers of headerVariants) {
      const response = await request.get(path, { headers });
      expect(response.status()).toBe(200);
      const body = await response.text();
      expect(body).not.toContain(privateMarker);
      expect(body).not.toContain(publicationOwner);
      expect(body).not.toContain(process.env.ALLOWED_GOOGLE_EMAIL ?? "ci@life-os.local");
    }
  }
  async function fits(view: Page) {
    expect(await view.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  try {
    expect((await page.request.patch("/api/v1/career/profile", { data: { content: profile, featuredCaseIds: [] } })).status()).toBe(200);
    const caseResponse = await page.request.post("/api/v1/career/cases", { data: { content } });
    expect(caseResponse.status()).toBe(201); caseId = (await caseResponse.json()).case.id;
    const resumeResponse = await page.request.post("/api/v1/career/resumes", { data: { name: fixture, content: resumeContent } });
    expect(resumeResponse.status()).toBe(201); resumeId = (await resumeResponse.json()).resume.id;
    const versionResponse = await page.request.post(`/api/v1/career/resumes/${resumeId}/versions`, { data: { name: `${fixture}-frozen` } });
    expect(versionResponse.status()).toBe(201); versionId = (await versionResponse.json()).version.id;
    await publish({ kind: "portfolio", caseIds: [caseId] });
    await publish({ kind: "resume", resumeVersionId: versionId });

    const requests: string[] = [];
    publicPage.on("request", (request) => requests.push(new URL(request.url()).pathname));
    expect((await publicPage.goto("/portfolio"))?.status()).toBe(200);
    await expect(publicPage.getByRole("heading", { name: profile.name, exact: true })).toBeVisible();
    await expect(publicPage.getByRole("heading", { name: title, exact: true })).toBeVisible();
    await expect(publicPage.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await noPrivatePayload(anonymous.request, "/portfolio");
    expect((await publicPage.goto(`/portfolio/${fixture}`))?.status()).toBe(200);
    await expect(publicPage.getByRole("heading", { name: "해결 과정" })).toBeVisible();
    await noPrivatePayload(anonymous.request, `/portfolio/${fixture}`);
    expect((await publicPage.goto("/resume"))?.status()).toBe(200);
    await expect(publicPage.getByRole("heading", { name: profile.name, exact: true })).toBeVisible();
    await noPrivatePayload(anonymous.request, "/resume");
    expect(requests).not.toContain("/sw.js");
    expect(requests).not.toContain("/api/v1/push/subscriptions");
    expect(await publicPage.evaluate(async () => "serviceWorker" in navigator ? (await navigator.serviceWorker.getRegistrations()).length : 0)).toBe(0);

    await test.step("anonymous management authorization", async () => {
      if (process.env.E2E_SERVER_MODE !== "production") {
        testInfo.annotations.push({ type: "auth-verification-gap", description: "Development AUTH_DEV_BYPASS authenticates anonymous requests; authorization denial requires production mode." });
        return;
      }
      for (const path of ["/api/v1/career", "/api/v1/career/publications", `/api/v1/career/assets/${randomUUID()}`, `/api/v1/knowledge/assets/${randomUUID()}`]) {
        expect((await anonymous.request.get(path)).status()).toBe(401);
      }
      expect((await anonymous.request.post("/api/v1/career/publications", { data: { kind: "portfolio", caseIds: [caseId] } })).status()).toBe(401);
      expect((await anonymous.request.post("/api/v1/career/assets", { data: {} })).status()).toBe(401);
      await publicPage.goto("/career");
      await expect(publicPage).toHaveURL(/\/sign-in/);
    });
    expect((await anonymous.request.get(`/api/v1/career/assets/${randomUUID()}/public`)).status()).toBe(404);

    const changed = { ...content, title: `${title} 수정`, summary: "초안 변경 후 공개 전" };
    expect((await page.request.patch(`/api/v1/career/cases/${caseId}`, { data: { content: changed } })).status()).toBe(200);
    expect((await page.request.patch("/api/v1/career/profile", { data: { content: { ...profile, name: "초안 이름" }, featuredCaseIds: [] } })).status()).toBe(200);
    expect((await page.request.patch(`/api/v1/career/resumes/${resumeId}`, { data: { name: fixture, content: { ...resumeContent, name: "초안 이력서" } } })).status()).toBe(200);
    await publicPage.goto("/portfolio");
    await expect(publicPage.getByRole("heading", { name: title, exact: true })).toBeVisible();
    await expect(publicPage.getByRole("heading", { name: profile.name, exact: true })).toBeVisible();
    await publicPage.goto("/resume");
    await expect(publicPage.getByRole("heading", { name: profile.name, exact: true })).toBeVisible();
    await publish({ kind: "portfolio", caseIds: [caseId] });
    await publicPage.goto("/portfolio");
    await expect(publicPage.getByRole("heading", { name: changed.title, exact: true })).toBeVisible();
    await expect(publicPage.getByRole("heading", { name: "초안 이름", exact: true })).toBeVisible();

    for (const [label, device, viewport] of [
      ["fold-cover", devices["Galaxy Z Fold 7 Cover"], { width: 344, height: 882 }],
      ["fold-main", devices["Galaxy Z Fold 7"], { width: 690, height: 829 }],
    ] as const) {
      const mobile = await browser.newContext({ ...device, viewport, baseURL, storageState: { cookies: [], origins: [] } });
      try {
        const mobilePage = await mobile.newPage();
        for (const path of ["/portfolio", `/portfolio/${fixture}`, "/resume"]) {
          await mobilePage.goto(path); await expect(mobilePage.locator("main h1")).toBeVisible(); await fits(mobilePage);
          await mobilePage.screenshot({ path: testInfo.outputPath(`${label}-${path === "/resume" ? "resume" : path === "/portfolio" ? "portfolio" : "case"}.png`), fullPage: true });
        }
      } finally { await mobile.close(); }
    }
    await publicPage.goto("/resume");
    await publicPage.emulateMedia({ media: "print" });
    await expect(publicPage.getByRole("button", { name: "인쇄 · PDF로 저장" })).toBeHidden();
    await expect(publicPage.locator(".public-career > header")).toBeHidden();
    await expect(publicPage.getByRole("heading", { name: profile.name, exact: true })).toBeVisible();
    expect(await publicPage.locator(".career-resume style").textContent()).toContain("size: A4");
    await fits(publicPage);
    await publicPage.screenshot({ path: testInfo.outputPath("career-resume-print.png"), fullPage: true });
    await publicPage.pdf({ path: testInfo.outputPath("career-resume-print.pdf"), format: "A4", printBackground: true, preferCSSPageSize: true });
    await publicPage.emulateMedia({ media: "screen" });
    expect((await page.request.delete("/api/v1/career/publications/portfolio")).status()).toBe(200);
    expect((await anonymous.request.get("/portfolio")).status()).toBe(404);
    expect((await anonymous.request.get(`/portfolio/${fixture}`)).status()).toBe(404);
    expect((await anonymous.request.get("/resume")).status()).toBe(200);
    expect((await page.request.delete("/api/v1/career/publications/resume")).status()).toBe(200);
    expect((await anonymous.request.get("/resume")).status()).toBe(404);
  } finally {
    await anonymous.close();
    await page.request.delete("/api/v1/career/publications/portfolio");
    await page.request.delete("/api/v1/career/publications/resume");
    if (initial.profile.id) await page.request.patch("/api/v1/career/profile", { data: { content: initial.profile.content, featuredCaseIds: initial.profile.featuredCaseIds } });
    if (caseId) await page.request.delete(`/api/v1/career/cases/${caseId}`);
    // Immutable versions/history have no destructive management API. Remove only this test's exact IDs and restore prior active records.
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    try {
      await client.query("BEGIN");
      if (ownedPublicationIds.length) await client.query("DELETE FROM career_publications WHERE id = ANY($1::uuid[]) AND user_id = $2", [ownedPublicationIds, publicationOwner]);
      if (versionId) await client.query("DELETE FROM career_resume_versions WHERE id = $1", [versionId]);
      if (resumeId) await client.query("DELETE FROM career_resumes WHERE id = $1", [resumeId]);
      if (!initial.profile.id && publicationOwner) await client.query("DELETE FROM career_profiles WHERE user_id = $1", [publicationOwner]);
      for (const entry of priorActive) await client.query("UPDATE career_publications SET active = true WHERE id = $1 AND user_id = $2", [entry.id, entry.userId]);
      await client.query("COMMIT");
    } catch (error) { await client.query("ROLLBACK"); throw error; }
    finally { await client.end(); }
  }
});
