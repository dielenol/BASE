import { expect, test } from "@playwright/test";
import { Client } from "pg";

test("opens Today and creates an inbox task", async ({ page }, testInfo) => {
  await page.goto("/today");
  await expect(page.getByRole("heading", { name: /좋은|오늘도/ })).toBeVisible();
  await page.getByRole("button", { name: "인박스에 빠르게 추가" }).click();
  const title = `E2E ${testInfo.project.name} ${Date.now()}`;
  await page.getByLabel("작업 제목").fill(title);
  await page.getByRole("button", { name: "인박스에 추가" }).click();
  await expect(page.getByText("인박스에 추가했습니다.")).toBeVisible();
  await page.goto("/inbox");
  await expect(page.getByText(title)).toBeVisible();
});

test("renders calendar views and mobile navigation", async ({ page }, testInfo) => {
  const hydrationErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && message.text().includes("hydrated")) {
      hydrationErrors.push(message.text());
    }
  });
  await page.goto("/calendar?view=month");
  await expect(page.getByRole("heading", { name: /년.*월/ })).toBeVisible();
  if (testInfo.project.name === "mobile-chromium") {
    await expect(page.getByRole("navigation", { name: "모바일 주 내비게이션" })).toBeVisible();
    await page.getByRole("button", { name: "더보기" }).click();
    await expect(page.getByRole("link", { name: "가계" })).toBeVisible();
    await expect(page.getByRole("link", { name: "설정" })).toBeVisible();
    await expect(page.getByRole("button", { name: "로그아웃" })).toBeVisible();
  } else {
    await expect(page.getByRole("navigation", { name: "주 내비게이션" })).toBeVisible();
  }
  expect(hydrationErrors).toEqual([]);
});

test("organizes inbox work, traverses task details, and completes project review", async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}-${Date.now()}`;
  const projectName = `E2E_FLOW_PROJECT_${stamp}`;
  const taskPrefix = `E2E_FLOW_TASK_${stamp}`;
  const projectResponse = await page.request.post("/api/v1/projects", {
    data: {
      name: projectName,
      description: "상세 정리부터 주간 검토까지 확인합니다.",
      color: "#2563eb",
      reviewIntervalDays: 7,
    },
  });
  expect(projectResponse.status()).toBe(201);
  const { project } = await projectResponse.json() as {
    project: { id: string; userId: string };
  };
  await prepareReviewFixture(project.userId, project.id);

  const firstTitle = `${taskPrefix}_A`;
  const secondTitle = `${taskPrefix}_B`;
  for (const title of [firstTitle, secondTitle]) {
    const response = await page.request.post("/api/v1/tasks", {
      data: { title, status: "inbox" },
    });
    expect(response.status()).toBe(201);
  }

  await page.goto(`/tasks?view=all&sort=title&q=${encodeURIComponent(taskPrefix)}`);
  await page.getByRole("button", { name: `${firstTitle} 상세 열기` }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByLabel("제목")).toHaveValue(firstTitle);
  await page.keyboard.press("Alt+ArrowDown");
  await expect(sheet.getByLabel("제목")).toHaveValue(secondTitle);

  await sheet.getByLabel("상태").click();
  await page.getByRole("option", { name: "진행" }).click();
  await sheet.getByLabel("프로젝트").click();
  await page.getByRole("option", { name: projectName }).click();
  await sheet.getByLabel("계획일").fill("2099-01-01");
  await sheet.getByLabel("예상 시간(분)").fill("30");
  await sheet.getByRole("button", { name: "저장" }).click();
  await expect(page.getByText("작업 상세를 저장했습니다.")).toBeVisible();

  await page.goto(`/projects/${project.id}`);
  await expect(page.getByText(secondTitle, { exact: true })).toBeVisible();
  await page.goto("/review");
  await page.getByRole("button", { name: /프로젝트 점검/ }).click();
  await expect(page.getByText(projectName, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "검토 완료" }).click();
  await expect(page.getByText("검토를 완료하고 다음 프로젝트로 이동했습니다.")).toBeVisible();
  await expect(page.getByText(projectName, { exact: true })).toHaveCount(0);

  await cleanupWorkflowFixture(project.userId, project.id, taskPrefix);
});

async function prepareReviewFixture(userId: string, projectId: string) {
  const client = createTestClient();
  await client.connect();
  try {
    await client.query(
      "delete from tasks where user_id = $1 and title like 'E2E_FLOW_TASK_%'",
      [userId],
    );
    await client.query(
      "delete from projects where user_id = $1 and name like 'E2E_FLOW_PROJECT_%' and id <> $2",
      [userId, projectId],
    );
    await client.query(
      "update projects set created_at = now() - interval '8 days', position = -1000000000 where id = $1 and user_id = $2",
      [projectId, userId],
    );
  } finally {
    await client.end();
  }
}

async function cleanupWorkflowFixture(userId: string, projectId: string, taskPrefix: string) {
  const client = createTestClient();
  await client.connect();
  try {
    await client.query("delete from tasks where user_id = $1 and title like $2", [userId, `${taskPrefix}%`]);
    await client.query("delete from projects where id = $1 and user_id = $2", [projectId, userId]);
  } finally {
    await client.end();
  }
}

function createTestClient() {
  const connectionString = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!connectionString || !new URL(connectionString).pathname.match(/_(test|e2e)$/)) {
    throw new Error("A dedicated E2E database is required.");
  }
  return new Client({ connectionString });
}
