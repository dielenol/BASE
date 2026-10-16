import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";
import type { PublicationRow } from "../../src/components/career/portfolio-manager";
import type { CareerWorkspace } from "../../src/modules/career/repository";
import type { CareerProfileContent, ResumeContent } from "../../src/modules/career/types";

const metricTabs = [
  ["진행 중 지원", "지원 현황"],
  ["작성한 사례", "포트폴리오"],
  ["이력서 버전", "이력서"],
  ["공개 자료", "포트폴리오"],
] as const;
const tabs = ["개요", "경력 자료", "이력서", "포트폴리오", "지원 현황"] as const;
const profiles = [
  { name: "desktop-639", viewport: { width: 639, height: 1000 }, mobile: false, full: false },
  { name: "desktop-640", viewport: { width: 640, height: 1000 }, mobile: false, full: false },
  { name: "desktop-split-734", viewport: { width: 734, height: 1000 }, mobile: false, full: true },
  { name: "desktop-table-768", viewport: { width: 768, height: 1000 }, mobile: false, full: true },
  { name: "desktop-1440", viewport: { width: 1440, height: 1000 }, mobile: false, full: true },
  { name: "galaxy-fold-cover", viewport: { width: 344, height: 882 }, mobile: true, full: true },
  { name: "galaxy-fold-main", viewport: { width: 690, height: 829 }, mobile: true, full: true },
] as const;
const galaxyUserAgent = "Mozilla/5.0 (Linux; Android 14; SM-F956B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";
const koreanTitle = "대규모 서비스의 접근성과 반응형 사용자 경험을 개선한 기술 사례 ".repeat(3).trim();
const unbrokenTitle = "ResponsiveCareerWorkspace".repeat(6);
const stamp = "2099-01-01T00:00:00.000Z";
const uuid = (value: number) => `00000000-0000-4000-8000-${String(value).padStart(12, "0")}`;
const emptyProfile: CareerProfileContent = {
  name: "", headline: "", summary: "", publicEmail: "", links: [], skills: [], experiences: [], education: [],
  targetRole: "", workPreference: "", salaryExpectation: "", privateNotes: "",
};

function fixture(populated: boolean): CareerWorkspace {
  const content: ResumeContent = { name: "반응형 지원자", headline: koreanTitle, summary: koreanTitle, publicEmail: "", links: [], skills: [], experiences: [], education: [], projects: [] };
  const row = { userId: uuid(1), createdAt: stamp, updatedAt: stamp };
  const data: CareerWorkspace = {
    profile: { ...row, id: uuid(2), content: emptyProfile, featuredCaseIds: [] },
    cases: [], resumes: [], versions: [], applications: [], activities: [], tasks: [], events: [], calendars: [], sources: [], googleConnected: false,
  };
  if (!populated) return data;
  for (const [index, title] of [koreanTitle, unbrokenTitle].entries()) {
    data.cases.push({ ...row, id: uuid(10 + index), source: null, content: {
      title, slug: `responsive-case-${index}`, summary: koreanTitle, problem: koreanTitle, role: "프론트엔드 개발", constraints: "", alternatives: "", solution: koreanTitle, outcome: koreanTitle, lessons: "", technologies: ["TypeScript", "접근성", "ResponsiveArchitecture".repeat(4)], evidenceLinks: [], demoUrl: "", repositoryUrl: "", imageIds: [],
    } });
    data.resumes.push({ ...row, id: uuid(20 + index), name: title, content });
    data.versions.push({ id: uuid(30 + index), userId: row.userId, resumeId: uuid(20 + index), name: title, content, createdAt: stamp });
    data.applications.push({ ...row, id: uuid(40 + index), company: title, role: title, jobUrl: "", jobDescription: koreanTitle, deadline: "2099-12-31", interest: koreanTitle, stage: "preparing", outcome: null, contactName: "", contactEmail: "", notes: koreanTitle, submission: index === 1 ? { submittedAt: stamp, resumeVersionId: uuid(30 + index), resumeName: title, resume: content, portfolio: null, submittedUrl: "", fileName: `${title}.pdf` } : null });
    data.tasks.push({ id: uuid(50 + index), title, status: "active" });
    data.events.push({ id: uuid(60 + index), title, startsAt: "2099-12-01T01:00:00.000Z", endsAt: "2099-12-01T02:00:00.000Z", syncState: "synced", syncError: null, deletedAt: null });
    data.activities.push({ ...row, id: uuid(70 + index), applicationId: uuid(40 + index), kind: "interview", title, notes: koreanTitle, occurredOn: "2099-12-01", taskId: uuid(50 + index), eventId: uuid(60 + index) });
    data.sources.push({ id: uuid(80 + index), type: "project", title });
  }
  data.profile.featuredCaseIds = data.cases.map((entry) => entry.id);
  return data;
}

for (const profile of profiles) {
  test.describe(profile.name, () => {
    test.use({ viewport: profile.viewport, isMobile: profile.mobile, hasTouch: profile.mobile, deviceScaleFactor: profile.mobile ? 2 : 1, serviceWorkers: "block", ...(profile.mobile ? { userAgent: galaxyUserAgent } : {}) });

    test("contains overview metric labels and counts and activates the intended tabs", async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== "desktop-chromium", "Explicit responsive contexts run once.");
      await page.goto("/career");
      await expect(page.getByRole("tabpanel", { name: "개요", exact: true })).toBeVisible();
      expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(profile.mobile);
      await assertMetrics(page);
      for (const [label, tab] of metricTabs) {
        const card = page.getByRole("tabpanel", { name: "개요", exact: true }).getByRole("button", { name: new RegExp(`^${label}`) });
        await card.focus();
        await expect(card).toBeFocused();
        await card.press("Enter");
        await expect(page.getByRole("tab", { name: tab, exact: true })).toHaveAttribute("aria-selected", "true");
        await expect(page.getByRole("tabpanel", { name: tab, exact: true })).toBeVisible();
        await page.getByRole("tab", { name: "개요", exact: true }).click();
        await card.click();
        await expect(page.getByRole("tabpanel", { name: tab, exact: true })).toBeVisible();
        await page.getByRole("tab", { name: "개요", exact: true }).click();
      }
    });

    if (profile.full) test("keeps empty and long populated career tabs and editors within their sections", async ({ page }, testInfo) => {
      test.setTimeout(150_000);
      test.skip(testInfo.project.name !== "desktop-chromium", "Explicit responsive contexts run once.");
      let data = fixture(false);
      let publications: PublicationRow[] = [];
      // The page's first payload is rendered on the server. Feed deterministic fixtures
      // through its normal client reload after intercepting the profile save: no DB writes.
      await page.route("**/api/v1/career**", async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (route.request().method() === "GET" && path === "/api/v1/career") return route.fulfill({ json: data });
        if (route.request().method() === "GET" && path === "/api/v1/career/publications") return route.fulfill({ json: { publications } });
        if (route.request().method() === "PATCH" && path === "/api/v1/career/profile") return route.fulfill({ json: { profile: data.profile } });
        if (route.request().method() !== "GET") return route.fulfill({ status: 503, json: { error: "Layout fixtures must not persist mutations." } });
        return route.continue();
      });
      await page.goto("/career?tab=profile");
      for (const populated of [false, true]) {
        const state = populated ? "populated" : "empty";
        data = fixture(populated);
        publications = populated ? [{ id: uuid(90), kind: "resume", active: true, publishedAt: stamp, snapshot: { kind: "resume", resume: data.resumes[0].content, versionName: unbrokenTitle } }] : [];
        await page.getByRole("tab", { name: "경력 자료", exact: true }).click();
        await prepareProfile(page, populated);
        const reloaded = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/v1/career" && response.request().method() === "GET");
        await page.getByRole("tabpanel", { name: "경력 자료", exact: true }).getByRole("button", { name: "경력 자료 저장", exact: true }).click();
        expect((await reloaded).ok()).toBe(true);
        await page.getByRole("tab", { name: "개요", exact: true }).click();
        await expect(page.getByRole("tabpanel", { name: "개요", exact: true }).getByRole("button", { name: /^진행 중 지원/ }).locator("strong")).toHaveText(populated ? "2" : "0");
        for (const tab of tabs) {
          await page.getByRole("tab", { name: tab, exact: true }).click();
          const panel = page.getByRole("tabpanel", { name: tab, exact: true });
          await expect(panel).toBeVisible();
          if (tab === "개요") await assertMetrics(page);
          if (tab === "이력서") await panel.getByRole("button", { name: populated ? "편집" : "새 이력서", exact: true }).first().click();
          if (tab === "포트폴리오") {
            // forceMount preserves the manager's local selection across fixture reloads.
            // Select the seeded featured cases through the UI to expose their reorder rows.
            if (populated) for (const entry of data.cases) await panel.getByRole("checkbox", { name: `${entry.content.title} 대표 사례`, exact: true }).check();
            await panel.getByRole("button", { name: populated ? "사례 편집" : "새 기술 사례", exact: true }).first().click();
          }
          if (tab === "지원 현황") await panel.getByRole("button", { name: populated ? "지원 관리" : "공고 추가", exact: true }).first().click();
          if (profile.viewport.width < 640 && tab === "이력서") await assertStackedActionField(panel.getByLabel("저장할 버전 이름", { exact: true }), ["이력서 초안 저장", "저장하고 버전 만들기"]);
          if (profile.viewport.width < 640 && tab === "포트폴리오") await assertStackedActionField(panel.getByLabel("기존 자료에서 사례 초안 가져오기", { exact: true }), ["사례 초안 가져오기"]);
          await assertPanelLayout(page, panel);
          await attachScreenshot(page, testInfo, `${profile.name}-${state}-${tab}`);
          if (["이력서", "포트폴리오", "지원 현황"].includes(tab)) await panel.getByRole("button", { name: "닫기", exact: true }).click();
        }
      }
    });
  });
}

async function prepareProfile(page: Page, populated: boolean) {
  const panel = page.getByRole("tabpanel", { name: "경력 자료", exact: true });
  for (const row of ["공개 링크", "경력", "학력", "기술"]) {
    const remove = panel.getByRole("button", { name: new RegExp(`^${row} \\d+ 제거$`) });
    while (await remove.count()) await remove.first().click();
    if (populated) await panel.getByRole("button", { name: `${row} 추가`, exact: true }).click();
  }
  for (const input of await panel.locator("input, textarea").all()) {
    const type = await input.getAttribute("type");
    await input.fill(populated ? type === "email" ? "responsive@example.com" : type === "url" ? "https://example.com" : koreanTitle : "");
  }
}

async function assertMetrics(page: Page) {
  const panel = page.getByRole("tabpanel", { name: "개요", exact: true });
  const bounds = [];
  for (const [title] of metricTabs) {
    const button = panel.getByRole("button", { name: new RegExp(`^${title}`) });
    await expect(button).toBeVisible();
    const geometry = await button.evaluate((element) => {
      const box = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const label = element.querySelector("span")!.getBoundingClientRect();
      const count = element.querySelector("strong")!.getBoundingClientRect();
      return {
        outer: { left: box.left, right: box.right, top: box.top, bottom: box.bottom },
        inner: { left: box.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft), right: box.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight), top: box.top + parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop), bottom: box.bottom - parseFloat(style.borderBottomWidth) - parseFloat(style.paddingBottom) },
        label: { left: label.left, right: label.right, top: label.top, bottom: label.bottom },
        count: { left: count.left, right: count.right, top: count.top, bottom: count.bottom },
      };
    });
    for (const [name, child] of [["label", geometry.label], ["count", geometry.count]] as const) {
      expect(child.left, `${title} ${name} left padding`).toBeGreaterThanOrEqual(geometry.inner.left - 1);
      expect(child.right, `${title} ${name} right padding`).toBeLessThanOrEqual(geometry.inner.right + 1);
      expect(child.top, `${title} ${name} top padding`).toBeGreaterThanOrEqual(geometry.inner.top - 1);
      expect(child.bottom, `${title} ${name} bottom padding`).toBeLessThanOrEqual(geometry.inner.bottom + 1);
    }
    expect(geometry.label.bottom, `${title} label overlaps its count`).toBeLessThanOrEqual(geometry.count.top + 1);
    bounds.push(geometry.outer);
  }
  for (const [index, box] of bounds.entries()) for (const other of bounds.slice(index + 1)) {
    const overlapWidth = Math.min(box.right, other.right) - Math.max(box.left, other.left);
    const overlapHeight = Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top);
    expect(overlapWidth > 1 && overlapHeight > 1, "Metric cards overlap").toBe(false);
  }
  const sections = await panel.locator("section").evaluateAll((elements) => elements.map((element) => {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    return { left, right, top, bottom };
  }));
  for (const box of bounds) for (const section of sections) {
    expect(Math.min(box.right, section.right) - Math.max(box.left, section.left) > 1 && Math.min(box.bottom, section.bottom) - Math.max(box.top, section.top) > 1, "Metric card overlaps an overview section").toBe(false);
  }
}

async function assertPanelLayout(page: Page, panel: Locator) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  const violations = await panel.evaluate((root) => {
    const errors: string[] = [];
    const visible = (element: Element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden";
    const contentBounds = (element: Element) => {
      const box = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return {
        left: box.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft),
        right: box.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight),
        top: box.top + parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop),
        bottom: box.bottom - parseFloat(style.borderBottomWidth) - parseFloat(style.paddingBottom),
      };
    };
    const nearestContainer = (element: Element) => {
      let parent = element.parentElement;
      while (parent && parent !== root) {
        const style = getComputedStyle(parent);
        if (parent.matches("section, fieldset, li") || parseFloat(style.borderLeftWidth) > 0 || parseFloat(style.borderRightWidth) > 0) return parent;
        parent = parent.parentElement;
      }
      return root;
    };
    const overlaps = (first: DOMRect, second: DOMRect) => Math.min(first.right, second.right) - Math.max(first.left, second.left) > 1 && Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top) > 1;
    for (const element of root.querySelectorAll("section, input, textarea, button, [role=combobox], [data-slot=badge]")) {
      if (!visible(element)) continue;
      const box = element.getBoundingClientRect();
      const section = element.closest("section");
      const parent = element.matches("[data-slot=badge]") ? contentBounds(nearestContainer(element)) : section && section !== element ? section.getBoundingClientRect() : root.getBoundingClientRect();
      if (box.left < parent.left - 1 || box.right > parent.right + 1 || box.left < -1 || box.right > innerWidth + 1) errors.push(`${element.tagName}: ${(element.textContent || element.getAttribute("aria-label") || element.id).slice(0, 70)} crosses its container`);
    }
    for (const element of root.querySelectorAll("h2, h3, p, label, td")) {
      if (!visible(element) || getComputedStyle(element).width === "1px") continue;
      const section = element.closest("section");
      if (!section) continue;
      const parent = element.matches("td") ? element.getBoundingClientRect() : section.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(element);
      for (const box of range.getClientRects()) {
        if (box.width > 1 && (box.left < parent.left - 1 || box.right > parent.right + 1)) {
          errors.push(`${element.tagName}: ${element.textContent?.slice(0, 70)} text crosses its section`);
          break;
        }
      }
    }
    for (const badge of root.querySelectorAll("[data-slot=badge]")) {
      if (!visible(badge)) continue;
      const parent = badge.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(badge);
      if (Array.from(range.getClientRects()).some((box) => box.width > 1 && (box.left < parent.left - 1 || box.right > parent.right + 1 || box.top < parent.top - 1 || box.bottom > parent.bottom + 1))) errors.push(`Badge text is clipped: ${badge.textContent?.slice(0, 70)}`);
    }
    for (const text of root.querySelectorAll("ol > li > span")) {
      if (!visible(text)) continue;
      const row = nearestContainer(text);
      const parent = contentBounds(row);
      const allocated = text.getBoundingClientRect();
      const controls = Array.from(row.querySelectorAll("button"), (button) => button.getBoundingClientRect());
      const range = document.createRange();
      range.selectNodeContents(text);
      for (const box of range.getClientRects()) {
        if (box.width <= 1) continue;
        if (box.left < parent.left - 1 || box.right > parent.right + 1 || box.top < parent.top - 1 || box.bottom > parent.bottom + 1 || box.left < allocated.left - 1 || box.right > allocated.right + 1) errors.push(`Featured case text crosses its row: ${text.textContent?.slice(0, 70)}`);
        if (controls.some((control) => overlaps(box, control))) errors.push(`Featured case text overlaps reorder buttons: ${text.textContent?.slice(0, 70)}`);
      }
    }
    for (const label of root.querySelectorAll("label")) {
      const checkbox = label.querySelector("[role=checkbox]");
      if (!checkbox || !visible(label)) continue;
      const checkboxBounds = checkbox.getBoundingClientRect();
      const parent = contentBounds(label);
      const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim() || node.parentElement?.closest("button, [role=checkbox], [aria-hidden=true]")) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const box of range.getClientRects()) {
          if (box.width <= 1) continue;
          if (box.left < parent.left - 1 || box.right > parent.right + 1 || box.top < parent.top - 1 || box.bottom > parent.bottom + 1) errors.push(`Checkbox label text crosses its label: ${node.textContent.slice(0, 70)}`);
          if (overlaps(box, checkboxBounds)) errors.push(`Checkbox overlaps its label text: ${node.textContent.slice(0, 70)}`);
        }
      }
    }
    return errors;
  });
  expect(violations).toEqual([]);
}

async function assertStackedActionField(field: Locator, buttonLabels: string[]) {
  const geometry = await field.evaluate((element, labels) => {
    let row = element.parentElement;
    while (row && !labels.every((label) => Array.from(row!.querySelectorAll("button")).some((button) => button.textContent?.trim() === label))) row = row.parentElement;
    if (!row) throw new Error("Could not find the field's action group.");
    const style = getComputedStyle(row);
    const bounds = row.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    const buttons = Array.from(row.querySelectorAll("button")).filter((button) => labels.includes(button.textContent?.trim() ?? "")).map((button) => button.getBoundingClientRect());
    const label = Array.from(row.querySelectorAll("label")).find((candidate) => candidate.htmlFor === element.id);
    const range = document.createRange();
    if (label) range.selectNodeContents(label);
    const text = label ? Array.from(range.getClientRects()) : [];
    const overlaps = (first: DOMRect, second: DOMRect) => Math.min(first.right, second.right) - Math.max(first.left, second.left) > 1 && Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top) > 1;
    return {
      width: box.width,
      availableWidth: bounds.width - parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth) - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
      hasLabel: Boolean(label),
      overlapsButtons: buttons.some((button) => overlaps(box, button) || text.some((fragment) => overlaps(fragment, button))),
    };
  }, buttonLabels);
  expect(geometry.hasLabel, "The action field keeps its visible label").toBe(true);
  expect(geometry.width, "The narrow-screen action field uses its row's full inner width").toBeGreaterThanOrEqual(geometry.availableWidth - 1);
  expect(geometry.overlapsButtons, "The action field and its label must not overlap the adjacent buttons").toBe(false);
}

async function attachScreenshot(page: Page, testInfo: TestInfo, name: string) {
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path, fullPage: true, animations: "disabled" });
  await testInfo.attach(name, { path, contentType: "image/png" });
}
