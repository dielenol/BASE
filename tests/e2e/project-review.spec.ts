import { devices, expect, test, type Locator, type Page } from "@playwright/test";
import { Client } from "pg";

test("marks only projects due for review and clears the badge after review", async ({ page }, testInfo) => {
  const client = createTestClient();
  await client.connect();
  const ids: string[] = [];
  const cases = [
    { status: "active", age: 30, reviewed: null, due: true },
    { status: "on_hold", age: 30, reviewed: 8, due: true },
    { status: "active", age: 30, reviewed: 0, due: false },
    { status: "active", age: 0, reviewed: null, due: false },
    { status: "completed", age: 30, reviewed: null, due: false },
    { status: "archived", age: 30, reviewed: null, due: false },
  ];

  try {
    for (const [index, scenario] of cases.entries()) {
      const response = await page.request.post("/api/v1/projects", {
        data: {
          name: `검토 상태를 확인하는 긴 이름의 프로젝트 ${testInfo.project.name} ${Date.now()} ${index}`,
          reviewIntervalDays: 7,
        },
      });
      expect(response.status()).toBe(201);
      const { project } = await response.json() as { project: { id: string } };
      ids.push(project.id);
      await client.query(
        `update projects set created_at = now() - $2 * interval '1 day',
          last_reviewed_at = case when $3::int is null then null else now() - $3 * interval '1 day' end,
          position = $4, status = $5 where id = $1`,
        [project.id, scenario.age, scenario.reviewed, index - 100, scenario.status],
      );
    }

    await page.goto("/projects");
    for (const [index, scenario] of cases.entries()) {
      const card = projectCard(page, ids[index]);
      await expect(card).toHaveCount(1);
      await expect(card).toBeVisible();
      await expect(card.locator("[data-project-status-badge]")).toHaveAttribute("data-project-status-badge", scenario.status);
      const badge = card.locator("[data-project-review-due]");
      if (scenario.due) {
        await expect(badge).toHaveText("검토 필요");
        await expect(badge.locator("svg")).toHaveAttribute("aria-hidden", "true");
        await assertBadgeLayout(card);
      } else {
        await expect(badge).toHaveCount(0);
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("project-review-badge.png") });

    const dueCard = projectCard(page, ids[0]);
    await dueCard.focus();
    await expect(dueCard).toBeFocused();
    await dueCard.press("Enter");
    await expect(page.getByRole("button", { name: "지금 검토 완료" })).toBeVisible();
    await page.getByRole("button", { name: "지금 검토 완료" }).click();
    await expect(page.getByText("프로젝트 검토를 완료했습니다.")).toBeVisible();
    await page.getByRole("link", { name: "목록", exact: true }).click();
    await expect(dueCard).toHaveCount(1);
    await expect(dueCard).toBeVisible();
    await expect(dueCard.locator("[data-project-review-due]")).toHaveCount(0);
    await expect(projectCard(page, ids[1]).locator("[data-project-review-due]")).toBeVisible();
  } finally {
    try {
      await client.query("delete from projects where id = any($1::uuid[])", [ids]);
    } finally {
      await client.end();
    }
  }
});

test("keeps review badges inside project cards on Galaxy Fold screens", async ({ page, browser }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Uses its own Fold device contexts.");
  const client = createTestClient();
  await client.connect();
  let projectId: string | undefined;

  try {
    const response = await page.request.post("/api/v1/projects", {
      data: { name: `검토가 필요한 긴 프로젝트 이름도 라벨과 겹치지 않습니다 ${Date.now()}`, reviewIntervalDays: 7 },
    });
    expect(response.status()).toBe(201);
    const { project } = await response.json() as { project: { id: string } };
    projectId = project.id;
    await client.query("update projects set created_at = now() - interval '8 days', position = -100 where id = $1", [projectId]);

    for (const [profile, device] of [
      ["cover", devices["Galaxy Z Fold 7 Cover"]],
      ["main", devices["Galaxy Z Fold 7"]],
    ] as const) {
      const context = await browser.newContext({ ...device, colorScheme: "dark", baseURL: testInfo.project.use.baseURL });
      try {
        const devicePage = await context.newPage();
        await devicePage.goto("/projects");
        const card = projectCard(devicePage, projectId);
        await expect(card).toHaveCount(1);
        await expect(card.getByText("검토 필요", { exact: true })).toBeVisible();
        await assertBadgeLayout(card);
        expect(await devicePage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        await devicePage.screenshot({ path: testInfo.outputPath(`project-review-${profile}.png`) });
      } finally {
        await context.close();
      }
    }
  } finally {
    try {
      if (projectId) await client.query("delete from projects where id = $1", [projectId]);
    } finally {
      await client.end();
    }
  }
});

function projectCard(page: Page, projectId: string) {
  // Streamed HTML can retain an inert copy outside the displayed main content.
  return page.getByRole("main").locator(`a[href="/projects/${projectId}"]`).filter({ visible: true });
}

async function assertBadgeLayout(card: Locator) {
  const layout = await card.evaluate((element) => {
    const cardBounds = element.getBoundingClientRect();
    const review = element.querySelector("[data-project-review-due]")!.getBoundingClientRect();
    const status = element.querySelector("[data-project-status-badge]")!.getBoundingClientRect();
    const title = element.querySelector('[data-slot="card-title"]')!.getBoundingClientRect();
    return {
      cardLeft: cardBounds.left, cardRight: cardBounds.right,
      reviewLeft: review.left, reviewRight: review.right, reviewBottom: review.bottom,
      statusRight: status.right, statusTop: status.top, titleRight: title.right,
    };
  });
  expect(layout.reviewLeft).toBeGreaterThanOrEqual(layout.cardLeft);
  expect(layout.reviewRight).toBeLessThanOrEqual(layout.cardRight);
  expect(layout.titleRight).toBeLessThanOrEqual(layout.reviewLeft);
  expect(layout.reviewBottom).toBeLessThanOrEqual(layout.statusTop);
  expect(Math.abs(layout.reviewRight - layout.statusRight)).toBeLessThan(1);
}

function createTestClient() {
  const connectionString = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!connectionString || !new URL(connectionString).pathname.match(/_(test|e2e)$/)) {
    throw new Error("A dedicated E2E database is required.");
  }
  return new Client({ connectionString });
}
