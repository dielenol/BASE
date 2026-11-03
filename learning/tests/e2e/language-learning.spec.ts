import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test, type Page } from "@playwright/test";

async function expectHeaderControlsToFit(page: Page) {
  const header = page.locator("#app-shell-content > header");
  const boundary = (await header.boundingBox())!;
  const controls = await header.locator("a:visible, button:visible").all();
  const rectangles = await Promise.all(controls.map(async (control) => (await control.boundingBox())!));
  for (const [index, box] of rectangles.entries()) {
    expect(box.x).toBeGreaterThanOrEqual(boundary.x);
    expect(box.y).toBeGreaterThanOrEqual(boundary.y);
    expect(box.x + box.width).toBeLessThanOrEqual(boundary.x + boundary.width);
    expect(box.y + box.height).toBeLessThanOrEqual(boundary.y + boundary.height);
    for (const other of rectangles.slice(index + 1)) {
      const horizontalOverlap = Math.min(box.x + box.width, other.x + other.width) - Math.max(box.x, other.x);
      const verticalOverlap = Math.min(box.y + box.height, other.y + other.height) - Math.max(box.y, other.y);
      expect(horizontalOverlap > 1 && verticalOverlap > 1).toBe(false);
    }
  }
}

for (const [language, name] of [["english", "영어"], ["japanese", "일본어"]] as const) {
  test(`${name}: follows the weekly course and saves a study record`, async ({ page }) => {
    await page.goto("/learning/languages");
    const main = page.getByRole("main");
    await main.getByRole("link", { name: `${name} 24주 로드맵`, exact: true }).click();
    await expect(page).toHaveURL(`/learning/languages/${language}`);
    const weeks = main.locator(`[aria-label="주차별 학습"] a[href^="/learning/languages/${language}/"]`);
    await expect(weeks).toHaveCount(24);
    for (let index = 0; index < 24; index += 1) {
      await expect(weeks.nth(index)).toHaveAttribute("href", `/learning/languages/${language}/${index + 1}`);
    }
    await weeks.first().click();
    await expect(main.getByRole("heading", { level: 1 })).toContainText("1주차");
    await expect(main.getByRole("heading", { name: "문법·언어 규칙", exact: true })).toBeVisible();
    await expect(main.getByRole("heading", { name: "숙어·자주 쓰는 표현", exact: true })).toBeVisible();
    await expect(main.getByRole("heading", { name: "5일 학습 순서", exact: true })).toBeVisible();
    await expect(main.getByRole("heading", { name: "이번 주 결과물", exact: true })).toBeVisible();
    await expect(main.getByLabel("한 줄 기록")).toHaveValue(new RegExp(`${name}.*1주차`));
    await expect(main.getByRole("link", { name: /^이전 주차:/ })).toHaveCount(0);
    await main.getByRole("link", { name: /^다음 주차:/ }).click();
    await expect(page).toHaveURL(`/learning/languages/${language}/2`);
    await main.getByRole("link", { name: /^이전 주차:/ }).click();
    await expect(page).toHaveURL(`/learning/languages/${language}/1`);

    const note = `${name} 1주차: 예문을 읽고 내 소개를 쓰고 소리 내어 읽었습니다. ${crypto.randomUUID()}`;
    await main.getByLabel("학습 시간", { exact: true }).fill("31");
    await main.getByLabel("한 줄 기록").fill(note);
    await main.getByRole("button", { name: "학습 시간 기록", exact: true }).click();
    await expect(main.getByRole("alert")).toContainText("학습 시간을 기록했습니다.");
    await page.goto("/learning#study-history");
    const record = main.locator("article[data-study-session-id]").filter({ hasText: note });
    await expect(record).toContainText("31분");
    await page.reload();
    await expect(record).toContainText(note);
    // Keep the shared test account's history available for subsequent tests.
    await record.getByRole("button", { name: /기록 삭제/ }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "학습 기록 삭제", exact: true }).click();
    await expect(record).toHaveCount(0);

    await page.goto(`/learning/languages/${language}/24`);
    await expect(main.getByRole("link", { name: /^다음 주차:/ })).toHaveCount(0);
    await expect(main.getByRole("link", { name: /^이전 주차:/ })).toHaveAttribute("href", `/learning/languages/${language}/23`);
  });
}

test("unknown language and malformed week show the learning not-found screen", async ({ page }) => {
  for (const path of ["unknown", "english/25", "japanese/01", "english/1abc"]) {
    await page.goto(`/learning/languages/${path}`);
    await expect(page.getByRole("heading", { name: "학습 페이지를 찾을 수 없습니다", exact: true })).toBeVisible();
  }
});

test("language pages fit desktop and Fold screens and expose readable lesson controls", async ({ browser, baseURL }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Fold and desktop contexts are checked once");
  test.setTimeout(180_000);
  const profiles = [
    { name: "desktop", options: { viewport: { width: 1280, height: 900 } } },
    { name: "fold-cover", options: devices["Galaxy Z Fold 7 Cover"] },
    { name: "fold-main", options: devices["Galaxy Z Fold 7"] },
  ];
  for (const profile of profiles) {
    const context = await browser.newContext({ ...profile.options, baseURL, storageState: testInfo.project.use.storageState });
    const page = await context.newPage();
    try {
      const suffixes = ["", "/english", "/japanese", "/english/1", "/japanese/1", "/japanese/24"];
      if (profile.name === "fold-cover") suffixes.push("/english/4", "/japanese/5", "/japanese/12");
      for (const suffix of suffixes) {
        await page.goto(`/learning/languages${suffix}`);
        const main = page.getByRole("main");
        await expect(main.getByRole("heading", { level: 1 })).toBeVisible();
        const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight, overflow: document.documentElement.scrollWidth - innerWidth }));
        expect(viewport.width).toBe(profile.options.viewport!.width);
        expect(viewport.height).toBe(profile.options.viewport!.height);
        expect(viewport.overflow).toBeLessThanOrEqual(1);
        for (const label of ["BASE와 대화 열기", "인박스에 빠르게 추가"]) {
          const shortcut = page.getByRole("button", { name: label, exact: true });
          await expect(shortcut).toBeVisible();
        }
        await expectHeaderControlsToFit(page);
        if (!suffix) {
          await page.getByRole("button", { name: "BASE와 대화 열기", exact: true }).click();
          await expect(page.getByRole("dialog", { name: "BASE와 대화", exact: true })).toBeVisible();
          await page.getByRole("button", { name: "대화 닫기", exact: true }).click();
          await page.getByRole("button", { name: "인박스에 빠르게 추가", exact: true }).click();
          const dialog = page.getByRole("dialog", { name: "인박스 빠른 추가", exact: true });
          await expect(dialog).toBeVisible();
          await page.keyboard.press("Escape");
          await expect(dialog).not.toBeVisible();
        }
        const label = `${profile.name}-${suffix.replaceAll("/", "-") || "hub"}`;
        await testInfo.attach(`${label}-viewport`, { body: JSON.stringify(viewport), contentType: "application/json" });
        await page.screenshot({ path: testInfo.outputPath(`${label}.png`) });
        if (/^\/(english|japanese)\/\d+$/.test(suffix)) {
          const wordCards = main.locator('[aria-labelledby="language-vocabulary"] dl > div');
          await expect(wordCards).not.toHaveCount(0);
          const wordOverflow = await wordCards.evaluateAll((cards) => cards.some((card) => {
            const boundary = card.getBoundingClientRect();
            return [...card.querySelectorAll("dt, dd")].some((entry) => {
              const box = entry.getBoundingClientRect();
              return box.left < boundary.left || box.right > boundary.right
                || box.top < boundary.top || box.bottom > boundary.bottom;
            });
          }));
          expect(wordOverflow).toBe(false);
          const next = main.getByRole("link", { name: /^다음 주차:/ });
          if (await next.count()) {
            await next.focus();
            await expect(next).toBeFocused();
          }
          const inspectSections = (profile.name === "desktop" && suffix === "/english/1")
            || (profile.name === "fold-cover" && suffix === "/japanese/1")
            || (profile.name === "fold-main" && suffix === "/japanese/24");
          const inspectFoundation = profile.name === "fold-cover"
            && ["/english/4", "/japanese/5", "/japanese/12"].includes(suffix);
          if (inspectSections || inspectFoundation) {
            const sections = inspectFoundation
              ? ["문법·언어 규칙", "이번 주 어휘", "5일 학습 순서"]
              : ["문법·언어 규칙", "이번 주 어휘", "숙어·자주 쓰는 표현", "5일 학습 순서", "이번 주 결과물", "학습 기록"];
            for (const title of sections) {
              const heading = main.getByRole("heading", { name: title, exact: true });
              await heading.evaluate((element) => element.scrollIntoView({ block: "start" }));
              await page.screenshot({ path: testInfo.outputPath(`${label}-${title}.png`) });
            }
          }
          const result = await new AxeBuilder({ page }).include("main").analyze();
          expect(result.violations.filter((item) => ["serious", "critical"].includes(item.impact ?? ""))).toEqual([]);
        }
      }
      if (profile.name === "fold-cover") {
        // A legacy local draft exposes RecoveryIndicator without creating server data.
        await page.evaluate(() => new Promise<void>((resolve, reject) => {
          const request = indexedDB.open("life-os-offline", 2);
          request.onerror = () => reject(request.error);
          request.onsuccess = () => {
            const database = request.result;
            const transaction = database.transaction("outbox", "readwrite");
            transaction.objectStore("outbox").put({ id: "language-header-layout", type: "task", createdAt: new Date().toISOString(), payload: { title: "언어 화면 복구함 배치 검사", status: "inbox" } });
            transaction.oncomplete = () => { database.close(); resolve(); };
            transaction.onerror = () => { database.close(); reject(transaction.error); };
          };
        }));
        await page.goto("/learning/languages");
        await expect(page.getByRole("link", { name: "복구함: 조치 필요 1개", exact: true })).toBeVisible();
        await expectHeaderControlsToFit(page);
        await page.screenshot({ path: testInfo.outputPath("fold-cover-recovery-header.png") });
      }
    } finally { await context.close(); }
  }
});
