import { randomUUID } from "node:crypto";
import { devices, expect, test, type Page, type TestInfo } from "@playwright/test";

test.use({ serviceWorkers: "block" });

const named = (name: string) => ({ name, exact: true });
const icon = (page: Page, value: string) => page.locator(`svg[data-knowledge-icon="${value}"]`);

async function capture(page: Page, testInfo: TestInfo, name: string) {
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path, fullPage: true, scale: "css" });
  await testInfo.attach(name, { path, contentType: "image/png" });
}

async function chooseIcon(page: Page, documentId: string, label: string, value: string | null) {
  const saved = page.waitForResponse((response) => response.request().method() === "PATCH"
    && new URL(response.url()).pathname === `/api/v1/knowledge/documents/${documentId}`
    && response.request().postDataJSON().icon === value);
  await page.getByRole("button", named(label)).click();
  expect((await saved).ok()).toBe(true);
}

test("document icons persist across knowledge and shared thinking originals at desktop and Fold sizes", async ({ browser, page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "This test includes both Galaxy Fold profiles.");
  test.setTimeout(120_000);
  const projectIds: string[] = [];
  let documentId: string | undefined;
  const title = `공부와 이직 준비 ${randomUUID().slice(0, 8)}`;
  try {
    for (const name of ["아이콘 공부 기록", "아이콘 이직 준비"]) {
      const response = await page.request.post("/api/v1/projects", { data: { name, color: "#2563eb", reviewIntervalDays: 7 } });
      expect(response.status()).toBe(201);
      projectIds.push((await response.json()).project.id);
    }
    const origin = new URL(testInfo.project.use.baseURL!).origin;
    const created = await page.request.post(`/api/v1/projects/${projectIds[0]}/thinking`, {
      headers: { origin },
      data: { title, kind: "decision", body: { version: 1, blocks: [{ type: "paragraph", content: "공부한 내용과 다음에 해볼 일을 여기에 적는다." }] } },
    });
    expect(created.status()).toBe(201);
    documentId = (await created.json()).thought.id;
    const linked = await page.request.post(`/api/v1/projects/${projectIds[1]}/thinking/links`, {
      headers: { origin }, data: { documentId },
    });
    expect(linked.ok()).toBe(true);
    const storageState = await page.context().storageState();
    const profiles = [
      { name: "desktop", options: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } }, value: "svg:book", label: "독서" },
      { name: "fold-cover", options: { ...devices["Galaxy Z Fold 7 Cover"], viewport: { width: 344, height: 882 } }, value: "svg:dumbbell", label: "운동" },
      { name: "fold-main", options: { ...devices["Galaxy Z Fold 7"], viewport: { width: 690, height: 829 } }, value: "svg:bot", label: "AI" },
    ];
    for (const profile of profiles) {
      const context = await browser.newContext({ ...profile.options, baseURL: testInfo.project.use.baseURL, storageState, serviceWorkers: "block" });
      try {
        const device = await context.newPage();
        await device.addInitScript((theme) => localStorage.setItem("theme", theme), profile.name === "fold-main" ? "dark" : "light");
        await device.goto(`/knowledge/pages/${documentId}`);
        expect(await device.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual(profile.options.viewport);
        const trigger = device.getByRole("button", named("페이지 아이콘 선택"));
        await trigger.click();
        const picker = device.getByRole("dialog", named("페이지 아이콘 선택"));
        await expect(picker).toBeVisible();
        const pickerBounds = await picker.boundingBox();
        expect(pickerBounds!.x).toBeGreaterThanOrEqual(0);
        expect(pickerBounds!.x + pickerBounds!.width).toBeLessThanOrEqual(profile.options.viewport.width);
        expect(pickerBounds!.height).toBeLessThanOrEqual(profile.options.viewport.height);
        const choices = picker.getByRole("group", named("아이콘")).getByRole("button");
        await expect(choices).toHaveCount(32);
        expect(await choices.evaluateAll((buttons) => buttons.every((button) => {
          const bounds = button.getBoundingClientRect();
          const label = Array.from(button.childNodes).find((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
          if (!label) return false;
          const range = document.createRange();
          range.selectNodeContents(label);
          const text = range.getBoundingClientRect();
          return bounds.height >= 44 && bounds.width >= 44 && text.left >= bounds.left && text.right <= bounds.right;
        }))).toBe(true);
        await capture(device, testInfo, `icons-${profile.name}-picker`);
        await chooseIcon(device, documentId!, `${profile.label} 아이콘 선택`, profile.value);
        await expect(trigger.locator("svg[data-knowledge-icon]")).toHaveAttribute("data-knowledge-icon", profile.value);
        await trigger.click();
        await expect(picker.getByRole("button", named(`${profile.label} 아이콘 선택`))).toHaveAttribute("aria-pressed", "true");
        await expect(picker.getByRole("textbox", named("아이콘 직접 입력"))).toHaveValue("");
        await picker.getByRole("textbox", named("아이콘 직접 입력")).scrollIntoViewIfNeeded();
        await expect(picker.getByRole("button", named("아이콘 지우기"))).toBeInViewport();
        await capture(device, testInfo, `icons-${profile.name}-picker-bottom`);
        await device.keyboard.press("Escape");
        await expect(trigger).toBeFocused();
        await device.reload();
        await expect(trigger.locator("svg[data-knowledge-icon]")).toHaveAttribute("data-knowledge-icon", profile.value);
        await capture(device, testInfo, `icons-${profile.name}-knowledge`);

        await device.goto(`/projects/${projectIds[1]}/thinking`);
        const explorer = device.getByRole("region", named("생각의 관계"));
        await expect(explorer.locator("svg[data-knowledge-icon]")).toHaveAttribute("data-knowledge-icon", profile.value);
        await expect(device.getByRole("region", named("선택한 생각")).locator("svg[data-knowledge-icon]")).toHaveAttribute("data-knowledge-icon", profile.value);
        await capture(device, testInfo, `icons-${profile.name}-explorer`);
        await device.getByRole("tab", named("목록")).click();
        const index = device.getByRole("region", named("생각 목록"));
        await expect(index.locator("svg[data-knowledge-icon]")).toHaveAttribute("data-knowledge-icon", profile.value);
        if (profile.name === "fold-cover") await capture(device, testInfo, "icons-fold-cover-list");
        await index.getByRole("button", { name: new RegExp(title) }).click();
        const article = device.getByRole("article", named(title));
        await expect(article.locator("header svg[data-knowledge-icon]")).toHaveAttribute("data-knowledge-icon", profile.value);
        await expect(article.getByLabel("생각 원문", { exact: true }).getByText("공부한 내용과 다음에 해볼 일을 여기에 적는다.", { exact: true })).toBeVisible();
        await capture(device, testInfo, `icons-${profile.name}-thinking`);
        expect(await device.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      } finally {
        await context.close();
      }
    }

    // The embedded editor uses the same picker, including legacy emoji and removal.
    await page.goto(`/projects/${projectIds[0]}/thinking?thought=${documentId}`);
    const article = page.getByRole("article", named(title));
    await article.getByRole("button", named("원문 편집")).click();
    await page.getByRole("button", named("페이지 아이콘 선택")).click();
    await chooseIcon(page, documentId!, "📚 아이콘 선택", "📚");
    await page.getByRole("button", named("페이지 아이콘 선택")).click();
    await chooseIcon(page, documentId!, "아이콘 지우기", null);
    await page.keyboard.press("Escape");
    await article.getByRole("button", named("편집 완료")).click();
    await expect(icon(page, "svg:bot")).toHaveCount(0);
    const detail = await page.request.get(`/api/v1/projects/${projectIds[1]}/thinking/thoughts/${documentId}`);
    const savedDocument = (await detail.json()).document;
    expect(savedDocument).toMatchObject({ icon: null, iconAssetId: null });

    const longIcon = "WWWWWWWWWWWWWWWW";
    const updated = await page.request.patch(`/api/v1/knowledge/documents/${documentId}`, {
      data: { icon: longIcon, baseUpdatedAt: savedDocument.updatedAt },
    });
    expect(updated.ok()).toBe(true);
    for (const width of [670, 690]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/projects/${projectIds[1]}/thinking`);
      expect(await page.evaluate(() => innerWidth)).toBe(width);
      const preview = page.getByRole("region", named("선택한 생각"));
      const bounds = await preview.boundingBox();
      const explorerBounds = await page.getByRole("region", named("생각의 관계")).boundingBox();
      expect(width === 670
        ? bounds!.y >= explorerBounds!.y + explorerBounds!.height
        : bounds!.x >= explorerBounds!.x + explorerBounds!.width).toBe(true);
      for (const label of [longIcon, "결정", "· 미확정"]) {
        const text = preview.getByText(label, { exact: true });
        await expect(text).toBeVisible();
        const labelBounds = await text.boundingBox();
        expect(labelBounds!.x).toBeGreaterThanOrEqual(bounds!.x);
        expect(labelBounds!.x + labelBounds!.width).toBeLessThanOrEqual(bounds!.x + bounds!.width);
        expect(await text.evaluate((node) => {
          const bounds = node.getBoundingClientRect();
          const target = document.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
          if (!target || !node.contains(target)) return false;
          for (let parent = node.parentElement; parent; parent = parent.parentElement) {
            const style = getComputedStyle(parent);
            const clip = parent.getBoundingClientRect();
            if (["hidden", "clip"].includes(style.overflowY) && (bounds.top < clip.top || bounds.bottom > clip.bottom)) return false;
            if (["hidden", "clip"].includes(style.overflowX) && (bounds.left < clip.left || bounds.right > clip.right)) return false;
            if (parent.getAttribute("aria-label") === "선택한 생각") break;
          }
          return true;
        })).toBe(true);
      }
      await capture(page, testInfo, `icons-long-text-${width}`);
    }
  } finally {
    if (documentId) await page.request.delete(`/api/v1/knowledge/documents/${documentId}`);
    for (const id of projectIds) await page.request.delete(`/api/v1/projects/${id}`);
  }
});
