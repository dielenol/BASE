import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("Week 0 connects the table of contents to explained, runnable practice", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("/learning/start");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "뜻을 이해하고, 한 단계씩 직접 해 봅니다",
  );
  const contents = page.getByRole("navigation", { name: "Week 0 수업 목차" });
  await contents.getByRole("link", { name: /2\.Git/ }).click();
  const git = page.locator("#app-main #week0-git");
  await expect(git).toBeVisible();
  await expect(
    git.getByRole("heading", { name: /먼저 이해할 말/ }),
  ).toBeVisible();
  await expect(
    git.getByRole("heading", { name: /충돌 표시 읽기/ }),
  ).toBeVisible();
  await expect(
    git.getByText(/CONFLICT \(content\).*both modified/),
  ).toBeVisible();

  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await git.getByRole("button", { name: "2-1 명령 복사" }).click();
  await expect(
    git.getByRole("status").filter({ hasText: "복사했습니다." }),
  ).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toContain('cd "$week0_git_dir"');

  const returnStep = page.locator("#app-main #week0-git-return-project");
  await expect(returnStep.getByRole("heading", { name: /프로젝트 폴더로 돌아가기/ })).toBeVisible();
  await returnStep.getByRole("button", { name: "2-6 명령 복사" }).click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toContain('cd "$week0_project_dir"');
  await expect(returnStep.getByText(/새 터미널은 앞 창의 변수를 기억하지 않습니다/)).toBeVisible();

  await git.getByRole("link", { name: "다음 단계로 이동" }).click();
  const database = page.locator("#app-main #week0-database");
  await expect(database).toBeVisible();
  await expect(database.getByText(/no configuration file provided: not found/)).toBeVisible();
  await database.getByRole("button", { name: "3-1 명령 복사" }).click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toContain("Life OS 루트가 아닙니다");
  await expect(database.getByText(/rolled_back이 t\(true\)/)).toBeVisible();
  await expect(
    database.getByText(/이 프로젝트에는 db:rollback 명령이 없습니다/),
  ).toBeVisible();

  await contents.getByRole("link", { name: /4\.앱/ }).click();
  const quality = page.locator("#app-main #week0-quality");
  await expect(quality).toBeVisible();
  await expect(
    quality.getByText("기본 작동 확인(smoke test)", { exact: true }),
  ).toBeVisible();
  await expect(
    quality.getByRole("heading", { name: /코드의 흔한 실수 검사하기/ }),
  ).toBeVisible();

  await quality.getByRole("link", { name: "다음 단계로 이동" }).click();
  const requirements = page.locator("#app-main #week0-requirements");
  await expect(requirements).toBeVisible();
  await expect(
    requirements.getByRole("heading", { name: /완성 예시를 먼저 읽기/ }),
  ).toBeVisible();
  await expect(
    requirements.getByRole("button", { name: "5-2 작성 틀 복사" }),
  ).toBeVisible();
  await requirements
    .getByRole("link", { name: "실습 후 자가 확인으로 이동" })
    .click();
  await expect(page.locator("#app-main #week0-checklist")).toBeVisible();
  await expect(
    page.getByText(/제출 전 체크는 새로고침하면 초기화됩니다/),
  ).toBeVisible();

  const results = await new AxeBuilder({ page }).analyze();
  expect(
    results.violations.filter(
      (item) => item.impact === "critical" || item.impact === "serious",
    ),
  ).toEqual([]);
  expect(errors).toEqual([]);
});

test("Week 0 command examples fit a narrow screen and remain keyboard reachable", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/learning/start#week0-database");
  const database = page.locator("#app-main #week0-database");
  await expect(database).toBeVisible();
  const code = database.getByLabel("3-3 명령", { exact: true });
  await expect(code).toHaveAttribute("tabindex", "0");
  await expect(code).toContainText("ROLLBACK;");
  const width = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
  }));
  expect(width.page).toBeLessThanOrEqual(width.viewport);
  expect(errors).toEqual([]);
});

for (const bookmark of [
  { hash: "#week0-database", heading: "먼저 이해할 말" },
  { hash: "#week0-git-return-project", heading: "2-6. 프로젝트 폴더로 돌아가기" },
]) {
  test(`Week 0 bookmark ${bookmark.hash} opens its lesson and restores its position`, async ({ page }) => {
    await page.goto(`/learning/start${bookmark.hash}`);
    const target = page.locator("#app-main").locator(bookmark.hash);
    const heading = target.getByRole("heading", { name: bookmark.heading, exact: true });
    const lesson = target.locator("xpath=ancestor::details[1]");
    await expect(lesson).toHaveJSProperty("open", true);
    await expect(heading).toBeInViewport({ ratio: 1 });

    await page.reload();
    await expect(lesson).toHaveJSProperty("open", true);
    await expect(heading).toBeInViewport({ ratio: 1 });

    await page.getByRole("navigation", { name: "Week 0 수업 목차" })
      .getByRole("link", { name: /4\.앱/ }).click();
    await expect(page).toHaveURL(/#week0-quality$/);
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${bookmark.hash}$`));
    await expect(heading).toBeInViewport({ ratio: 1 });

    await lesson.locator("summary").click();
    await expect(lesson).toHaveJSProperty("open", false);
    await lesson.locator("summary").click();
    await expect(lesson).toHaveJSProperty("open", true);
  });
}
