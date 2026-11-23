import { randomUUID } from "node:crypto";
import { devices, expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";

test.use({ serviceWorkers: "block" });

const named = (name: string) => ({ name, exact: true });
const thinkingApi = (projectId: string) => `/api/v1/projects/${projectId}/thinking`;
const explorer = (page: Page) => page.getByRole("region", named("생각의 관계"));
const tolerance = 1.5;

async function seedThought(page: Page, projectId: string, title: string) {
  const response = await page.request.post(thinkingApi(projectId), {
    headers: { origin: new URL(page.url()).origin },
    data: { title, kind: "note", body: { version: 1, blocks: [{ type: "paragraph", content: title }] } },
  });
  expect(response.status()).toBe(201);
  return (await response.json()).thought as { id: string };
}

async function bounds(locator: Locator, allowZeroHeight = false) {
  if (allowZeroHeight) await expect(locator).toHaveCount(1);
  else await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  return box!;
}

function near(actual: number, expected: number, message: string) {
  expect(Math.abs(actual - expected), message).toBeLessThanOrEqual(tolerance);
}

async function capture(page: Page, testInfo: TestInfo, name: string) {
  const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  expect(viewport).toEqual(page.viewportSize());
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width + 1);
  await testInfo.attach(`${name}-viewport`, { body: JSON.stringify(viewport), contentType: "application/json" });
  await page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true, scale: "css", animations: "disabled" });
}

async function centerOn(page: Page, title: string) {
  await page.getByLabel("탐색의 중심 생각", { exact: true }).click();
  await page.getByRole("option").filter({ has: page.getByText(title, { exact: true }) }).click();
  await expect(explorer(page).locator("[data-thinking-anchor]")).toContainText(title);
}

async function assertConnectedTree(page: Page, expectedDirections: Map<string, "outgoing" | "incoming">) {
  const tree = explorer(page);
  const anchor = await bounds(tree.locator("[data-thinking-anchor]"));
  const root = await bounds(tree.locator("[data-thinking-root-connector]"));
  const branches = tree.locator("[data-thinking-branch]");
  await expect(branches).toHaveCount(expectedDirections.size);
  const first = await bounds(branches.first());
  const desktop = first.x >= anchor.x + anchor.width - tolerance;
  const containerWidth = await tree.locator("[data-thinking-anchor]").evaluate((element) => {
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      const style = getComputedStyle(parent);
      if (style.containerName.split(" ").includes("thinking")) {
        return parent.clientWidth - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight);
      }
    }
    return null;
  });
  expect(containerWidth, "The measured thinking container controls the layout breakpoint").not.toBeNull();
  expect(desktop, `Measured thinking container: ${containerWidth}px`).toBe(containerWidth! >= 640);
  const segments = [];
  const heights = [];
  for (const branch of await branches.all()) {
    const card = await bounds(branch.getByRole("button"));
    const row = await bounds(branch);
    const arrowLocator = branch.locator("[data-thinking-branch-arrow]");
    const arrow = await bounds(arrowLocator);
    const stem = await bounds(branch.locator("[data-thinking-branch-stem]"), true);
    const content = await branch.textContent();
    const title = [...expectedDirections.keys()].find((candidate) => content?.includes(candidate));
    expect(title, "Every branch belongs to one seeded relationship").toBeDefined();
    await expect(arrowLocator).toHaveAttribute("data-direction", expectedDirections.get(title!)!);
    // Labels sit above cards; connection points belong to the card itself, including wrapped titles.
    near(row.y, card.y, "The branch starts at the card, excluding its relationship label");
    near(row.height, card.height, "The branch follows the actual card height");
    near(arrow.x + arrow.width, card.x, "The horizontal arrow meets the card edge");
    near(arrow.y + arrow.height / 2, card.y + card.height / 2, "The arrow meets the card's vertical center");
    near(arrow.x, stem.x, "The arrow starts on the continuous vertical stem");
    near(stem.x, root.x + (desktop ? root.width : 0), "Every branch uses the root connector's stem axis");
    segments.push(stem);
    heights.push(card.height);
  }
  const firstStem = segments[0];
  const lastStem = segments.at(-1)!;
  if (desktop) {
    near(root.x, anchor.x + anchor.width, "The root connector touches the anchor's right edge");
    near(root.y + root.height / 2, anchor.y + anchor.height / 2, "The root connector exits the anchor's center");
    near(firstStem.y, first.y + first.height / 2, "The vertical stem starts at the first arrow without an upper tail");
    expect(root.y + root.height / 2).toBeGreaterThanOrEqual(firstStem.y - tolerance);
    expect(root.y + root.height / 2).toBeLessThanOrEqual(lastStem.y + lastStem.height + tolerance);
  } else {
    near(root.y, anchor.y + anchor.height, "The mobile root connector touches the anchor's bottom edge");
    expect(root.x).toBeGreaterThanOrEqual(anchor.x);
    expect(root.x + root.width).toBeLessThanOrEqual(anchor.x + anchor.width);
    near(root.y + root.height, firstStem.y, "The mobile root connector joins the first stem without a gap");
  }
  for (let index = 1; index < segments.length; index += 1) {
    near(segments[index - 1].y + segments[index - 1].height, segments[index].y, "Adjacent vertical stems touch across card gaps");
  }
  const lastCard = await bounds(branches.last().getByRole("button"));
  near(lastStem.y + lastStem.height, lastCard.y + lastCard.height / 2, "The final branch stops at the last arrow without a dangling tail");
  if (heights.length > 1) expect(Math.max(...heights) - Math.min(...heights), "The fixture exercises different card heights").toBeGreaterThan(8);
  return { containerWidth, layout: desktop ? "horizontal" : "vertical", anchor, root, segments };
}

test("connects tree branches to the anchor and card centers across desktop and Galaxy Fold layouts", async ({ page, browser }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "This spec owns its desktop and Galaxy Fold viewport matrix.");
  test.setTimeout(120_000);
  await page.goto("/projects");
  const response = await page.request.post("/api/v1/projects", {
    data: { name: `생각 트리 연결 ${randomUUID().slice(0, 8)}`, color: "#2563eb", reviewIntervalDays: 7 },
  });
  expect(response.status()).toBe(201);
  const project = (await response.json()).project as { id: string };
  const documentIds: string[] = [];
  try {
    const titles = [
      "연결의 기준이 되는 중심 생각",
      "짧은 관찰",
      "서로 다른 높이의 카드에서도 가지가 카드의 정확한 중앙을 향하도록 긴 제목과 관찰 내용을 충분히 기록한 생각",
      "다음에 확인할 질문",
      "아직 관계가 없는 생각",
    ];
    const thoughts = [];
    for (const title of titles) {
      const thought = await seedThought(page, project.id, title);
      thoughts.push(thought);
      documentIds.push(thought.id);
    }
    for (const [from, to, kind] of [[0, 1, "supports"], [2, 0, "questions"], [0, 3, "supports"]] as const) {
      const relation = await page.request.post(`${thinkingApi(project.id)}/relations`, {
        headers: { origin: new URL(page.url()).origin },
        data: { fromThoughtId: thoughts[from].id, toThoughtId: thoughts[to].id, kind },
      });
      expect(relation.ok()).toBe(true);
    }
    const storageState = await page.context().storageState();
    const profiles = [
      { name: "desktop", options: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
      { name: "split-670", options: { ...devices["Desktop Chrome"], viewport: { width: 670, height: 900 } } },
      { name: "split-690", options: { ...devices["Desktop Chrome"], viewport: { width: 690, height: 900 } } },
      { name: "fold-cover", options: { ...devices["Galaxy Z Fold 7 Cover"], viewport: { width: 344, height: 882 } } },
      { name: "fold-main", options: { ...devices["Galaxy Z Fold 7"], viewport: { width: 690, height: 829 } } },
    ];
    for (const { name, options } of profiles) {
      const context = await browser.newContext({ ...options, baseURL: testInfo.project.use.baseURL, storageState, serviceWorkers: "block" });
      try {
        const device = await context.newPage();
        await device.addInitScript((theme) => localStorage.setItem("theme", theme), name === "desktop" || name === "fold-main" ? "dark" : "light");
        await device.goto(`/projects/${project.id}/thinking`);
        expect(await device.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual(options.viewport);
        await centerOn(device, titles[0]);
        const geometry = await assertConnectedTree(device, new Map([[titles[1], "outgoing"], [titles[2], "incoming"], [titles[3], "outgoing"]]));
        await testInfo.attach(`thinking-tree-${name}-geometry`, { body: JSON.stringify(geometry), contentType: "application/json" });
        await capture(device, testInfo, `thinking-tree-${name}-multiple`);
        if (name === "fold-cover") {
          const lastCard = explorer(device).locator("[data-thinking-branch]").last().getByRole("button");
          await lastCard.evaluate((element) => element.scrollIntoView({ block: "center" }));
          const card = await bounds(lastCard);
          const navigation = await bounds(device.getByRole("navigation", named("모바일 주 내비게이션")));
          expect(card.y).toBeGreaterThanOrEqual(0);
          expect(card.y + card.height).toBeLessThanOrEqual(navigation.y);
          await device.screenshot({ path: testInfo.outputPath("thinking-tree-fold-cover-scrolled.png"), scale: "css", animations: "disabled" });
        }
        if (name === "desktop" || name === "fold-cover") {
          await centerOn(device, titles[1]);
          await assertConnectedTree(device, new Map([[titles[0], "incoming"]]));
          await capture(device, testInfo, `thinking-tree-${name}-single`);
          await centerOn(device, titles[4]);
          await expect(explorer(device).locator("[data-thinking-branch]")).toHaveCount(0);
          await expect(explorer(device).locator("[data-thinking-root-connector]")).toHaveCount(0);
          await capture(device, testInfo, `thinking-tree-${name}-empty`);
        }
      } finally {
        await context.close();
      }
    }
  } finally {
    for (const id of documentIds) await page.request.delete(`/api/v1/knowledge/documents/${id}`).catch(() => undefined);
    await page.request.delete(`/api/v1/projects/${project.id}`).catch(() => undefined);
  }
});
