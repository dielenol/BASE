import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

const PNG = readFileSync(new URL("../../public/life-os-target-logo.png", import.meta.url));

test("connects to loopback and renders the cutout QA workflow", async ({ page }, testInfo) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.route("**/api/health", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: JSON.stringify({ status: "ok" }),
    });
  });
  await page.route("**/api/remove", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "image/png",
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Expose-Headers": "X-Cutout-Manifest",
        "X-Cutout-Manifest": encodeManifest(),
      },
      body: PNG,
    });
  });

  await page.goto("/tools");
  await expect(page.getByRole("heading", { name: "도구" })).toBeVisible();
  await expect(page.getByText("로컬 연결됨")).toBeVisible();
  await page.getByLabel("원본 이미지").setInputFiles({
    name: "sample.png",
    mimeType: "image/png",
    buffer: PNG,
  });
  await page.getByRole("combobox", { name: "이미지 유형" }).click();
  await page.getByRole("option", { name: "캐릭터/일러스트" }).click();
  await page.getByRole("button", { name: "누끼 만들기" }).click();

  await expect(page.getByText("구조 검사 통과")).toBeVisible();
  await expect(page.getByText(/Lucida · 1.2초/)).toBeVisible();
  await expect(page.locator("#app-main").getByRole("alert")).toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
  await expect(page.getByRole("button", { name: "선택 결과 PNG 저장" })).toBeEnabled();
  await expect(page.getByRole("figure")).toHaveCount(4);
  await expect.poll(() => page.getByRole("figure").locator("img").evaluateAll((images) =>
    images.every((image) => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0),
  )).toBe(true);
  await expect(page.locator("[data-nextjs-dialog], .vite-error-overlay, #webpack-dev-server-client-overlay"))
    .toHaveCount(0);
  await expect(page.locator("body")).not.toHaveText("");
  await page.screenshot({ path: testInfo.outputPath("toolbox.png"), fullPage: true });

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

function encodeManifest() {
  return Buffer.from(JSON.stringify({
    version: 1,
    selection_mode: "task",
    requested_task: "character",
    requested_model: null,
    model_name: "lucida",
    model_label: "Lucida",
    fallback_model: "birefnet-hr-matting",
    fallback_model_label: "BiRefNet HR Matting",
    quality_policy: "maximum",
    process_time_ms: 1200,
    quality: {
      width: 1254,
      height: 1254,
      alpha_min: 0,
      alpha_max: 255,
      transparent_ratio: 0.5,
      opaque_ratio: 0.5,
      soft_edge_ratio: 0,
      structurally_valid: true,
      warnings: [],
    },
  }), "utf8").toString("base64url");
}
