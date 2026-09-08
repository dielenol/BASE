import { mkdir } from "node:fs/promises";
import path from "node:path";

import { chromium, type Page } from "@playwright/test";

const baseUrl = process.env.VISUAL_BASE_URL ?? "http://127.0.0.1:3216";
const outputDirectory = path.join(process.cwd(), "test-results", "visual");

type CheckResult = {
  route: string;
  bodyCharacters: number;
  overlay: boolean;
  heading: string | null;
  interactiveElements: number;
  horizontalOverflow: boolean;
};

async function inspectPage(page: Page, route: string, screenshotName: string) {
  const target = new URL(route, baseUrl);
  const response = await page.goto(target.href, { waitUntil: "networkidle" });
  if (!response?.ok() || new URL(page.url()).pathname !== target.pathname) {
    throw new Error(
      `화면 접근 실패: ${route} (HTTP ${response?.status() ?? "없음"}, 실제 경로 ${new URL(page.url()).pathname})`,
    );
  }
  const result = await page.evaluate<CheckResult, string>((currentRoute) => {
    const bodyText = document.body.innerText.trim();
    return {
      route: currentRoute,
      bodyCharacters: bodyText.length,
      overlay: Boolean(
        document.querySelector(
          "[data-nextjs-dialog], .vite-error-overlay, #webpack-dev-server-client-overlay",
        ),
      ),
      heading: document.querySelector("h1")?.textContent?.trim() ?? null,
      interactiveElements: document.querySelectorAll(
        "a, button, input, textarea, select",
      ).length,
      horizontalOverflow:
        document.documentElement.scrollWidth > window.innerWidth + 1,
    };
  }, route);

  await page.screenshot({
    path: path.join(outputDirectory, screenshotName),
    fullPage: true,
  });

  if (
    !result.bodyCharacters ||
    result.overlay ||
    !result.heading ||
    result.horizontalOverflow
  ) {
    throw new Error(`화면 검증 실패: ${JSON.stringify(result)}`);
  }
  return result;
}

async function main() {
  await mkdir(outputDirectory, { recursive: true });
  const browser = await chromium.launch();
  const browserErrors: string[] = [];

  try {
    const desktop = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      colorScheme: "dark",
    });
    const desktopPage = await desktop.newPage();
    desktopPage.on("console", (message) => {
      if (message.type() === "error") browserErrors.push(message.text());
    });
    desktopPage.on("pageerror", (error) => browserErrors.push(error.message));

    const landing = await inspectPage(desktopPage, "/", "landing-desktop.png");
    await desktopPage.keyboard.press("Tab");
    const focusedTag = await desktopPage.evaluate(
      () => document.activeElement?.tagName ?? "NONE",
    );
    if (focusedTag === "BODY" || focusedTag === "NONE") {
      throw new Error(
        "첫 Tab 입력에서 focus 가능한 요소로 이동하지 못했습니다.",
      );
    }

    const dashboard = await inspectPage(
      desktopPage,
      "/learning",
      "dashboard-desktop.png",
    );
    const lesson = await inspectPage(
      desktopPage,
      "/learning/learn/semantic-html",
      "lesson-desktop.png",
    );
    const codingTests = await inspectPage(
      desktopPage,
      "/learning/coding-tests",
      "coding-tests-desktop.png",
    );

    const mobile = await browser.newContext({
      viewport: { width: 390, height: 844 },
      colorScheme: "dark",
      isMobile: true,
    });
    const mobilePage = await mobile.newPage();
    mobilePage.on("console", (message) => {
      if (message.type() === "error") browserErrors.push(message.text());
    });
    mobilePage.on("pageerror", (error) => browserErrors.push(error.message));
    const mobileRoadmap = await inspectPage(
      mobilePage,
      "/learning/roadmap",
      "roadmap-mobile.png",
    );
    const mobileCodingProblem = await inspectPage(
      mobilePage,
      "/learning/coding-tests/complexity-and-problem-solving/closest-temperature",
      "coding-test-problem-mobile.png",
    );

    if (browserErrors.length) {
      throw new Error(`브라우저 오류: ${browserErrors.join(" | ")}`);
    }

    console.log(
      JSON.stringify(
        {
          landing,
          dashboard,
          lesson,
          codingTests,
          mobileRoadmap,
          mobileCodingProblem,
          focusedTag,
        },
        null,
        2,
      ),
    );
  } finally {
    await browser.close();
  }
}

void main();
