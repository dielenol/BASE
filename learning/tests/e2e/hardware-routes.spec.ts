import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { getHardwareGlossaryEntry } from "../../src/lib/hardware/glossary";

const hardwareDirectory = path.join(process.cwd(), "learning/content/hardware");
const hardwareUnits = readdirSync(hardwareDirectory)
  .filter((fileName) => /^\d{2}-.+\.mdx$/.test(fileName))
  .sort()
  .map((fileName) => {
    const source = readFileSync(path.join(hardwareDirectory, fileName), "utf8");
    const slug = source.match(/slug:\s*["']([^"']+)["']/)?.[1];
    const title = source.match(/title:\s*["']([^"']+)["']/)?.[1];

    if (!slug || !title) {
      throw new Error(
        `${fileName}에서 hardware unit slug 또는 title을 읽지 못했습니다.`,
      );
    }

    return { fileName, slug, title };
  });

test("hardware route inventory contains every unit", () => {
  expect(hardwareUnits).toHaveLength(14);
});

test("hardware index links every unit", async ({ page }) => {
  const response = await page.goto("/learning/hardware");

  expect(response?.ok(), "hardware index response").toBe(true);
  for (const unit of hardwareUnits) {
    await expect(
      page.getByRole("heading", { name: unit.title, level: 3 }),
    ).toBeVisible();
  }
});

test("hardware glossary defers the full catalog until opened and keeps search and related terms", async ({
  page,
}) => {
  const remoteEntry = getHardwareGlossaryEntry("binary-search-diagnosis")!;
  const marker = remoteEntry.definition.slice(0, 40);
  const glossaryChunks: string[] = [];
  const responseReads: Promise<void>[] = [];
  page.on("response", (response) => {
    if (response.request().resourceType() !== "script") return;
    responseReads.push(
      response.text().then((body) => {
        if (body.includes(marker)) glossaryChunks.push(response.url());
      }),
    );
  });
  const response = await page.goto("/learning/hardware/computer-abstraction-stack", {
    waitUntil: "networkidle",
  });
  expect(response?.ok()).toBe(true);
  expect(await response!.text()).not.toContain(marker);
  await Promise.all(responseReads);
  expect(glossaryChunks).toEqual([]);

  await page
    .getByRole("button", { name: "폰노이만 구조 용어 설명 열기", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "하드웨어 용어집" });
  await expect(
    dialog.getByRole("heading", { name: "폰노이만 구조", exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "메모리 대역폭", exact: true }),
  ).toBeVisible();
  await expect.poll(() => glossaryChunks.length).toBe(1);
  await dialog
    .getByRole("button", { name: "메모리 대역폭", exact: true })
    .click();
  await expect(
    dialog.getByRole("heading", { name: "메모리 대역폭", exact: true }),
  ).toBeVisible();
  await dialog.getByLabel("개념 용어 검색").fill(remoteEntry.term);
  await dialog
    .getByRole("button", { name: new RegExp(remoteEntry.term) })
    .click();
  await expect(
    dialog.getByRole("heading", { name: remoteEntry.term, exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByText(remoteEntry.definition, { exact: true }),
  ).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await page
    .getByRole("button", { name: "용어 검색하기", exact: true })
    .last()
    .click();
  await expect(
    dialog.getByText("하드웨어 용어 217개", { exact: true }),
  ).toBeVisible();
  await Promise.all(responseReads);
  expect(glossaryChunks).toHaveLength(1);
});

for (const unit of hardwareUnits) {
  test(`${unit.fileName} renders the complete unit flow`, async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    const response = await page.goto(`/learning/hardware/${unit.slug}`);

    expect(response?.ok(), `${unit.slug}: route response`).toBe(true);
    await expect(
      page.getByRole("heading", { name: unit.title, level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "이 레슨의 활동 이름" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /^따라 하기:/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /^진단 연습:/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /^독립 실습:/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "용어 검색하기" }).last(),
    ).toBeVisible();
    expect(await page.getByRole("checkbox").count()).toBeGreaterThanOrEqual(6);
    expect(pageErrors, `${unit.slug}: uncaught page errors`).toEqual([]);
  });
}
