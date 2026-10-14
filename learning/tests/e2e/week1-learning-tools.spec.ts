import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

async function expectNoSeriousAccessibilityViolations(
  page: import("@playwright/test").Page,
) {
  const results = await new AxeBuilder({ page }).analyze();
  expect(
    results.violations.filter(
      (violation) =>
        violation.impact === "critical" || violation.impact === "serious",
    ),
  ).toEqual([]);
}

test("Week 1 lesson distinguishes activities and keeps glossary context in place", async ({
  page,
}) => {
  await page.goto("/learning/learn/web-request-response");

  const scrollableRegions = page.locator(
    ".lesson-prose pre, .lesson-table-scroll",
  );
  expect(await scrollableRegions.count()).toBeGreaterThan(0);
  await expect
    .poll(() =>
      scrollableRegions.evaluateAll((regions) =>
        regions.every((region) => {
          const overflows = region.scrollWidth > region.clientWidth + 1;
          return overflows === region.hasAttribute("tabindex");
        }),
      ),
    )
    .toBe(true);

  await expect(
    page.getByRole("heading", { name: "이 레슨의 활동 이름" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", {
      name: "따라 하기: 같은 응답을 두 도구에서 읽기",
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", {
      name: "진단 연습: 실패 경계를 하나씩 비교하기",
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", {
      name: "독립 실습: 요청에서 화면까지 증거 지도 만들기",
    }),
  ).toBeVisible();

  const cacheTerm = page.getByRole("button", {
    name: "캐시 용어 설명 열기",
  });
  await cacheTerm.hover();
  const cacheTooltip = page.getByRole("tooltip", { name: /^cache\s/ });
  await expect(cacheTooltip).toBeVisible();
  await expect(cacheTooltip).toContainText(
    "클릭하면 전체 설명과 연결 개념을 볼 수 있습니다.",
  );
  await cacheTerm.click();

  const glossary = page.getByRole("dialog", {
    name: "커리큘럼 개념 용어집",
  });
  await expect(glossary).toBeVisible();
  const cacheHeading = glossary.getByRole("heading", { name: "cache" });
  await expect(cacheHeading).toBeVisible();
  await expect(cacheHeading).toBeFocused();

  const search = glossary.getByRole("searchbox", { name: "개념 용어 검색" });
  await search.fill("존재하지 않는 용어");
  await expect(
    glossary.getByText("0개 검색 결과", { exact: true }),
  ).toBeVisible();
  await expect(
    glossary.getByText("일치하는 용어가 없습니다.", { exact: true }),
  ).toBeVisible();

  await search.fill("DNS");
  await expect(glossary.getByText(/\d+개 검색 결과/)).toBeVisible();
  await glossary.getByRole("button", { name: /^DNS/ }).click();
  const dnsHeading = glossary.getByRole("heading", { name: "DNS" });
  await expect(dnsHeading).toBeVisible();
  await expect(dnsHeading).toBeInViewport();
  await expect(dnsHeading).toBeFocused();

  await glossary.getByRole("button", { name: "host", exact: true }).click();
  const hostHeading = glossary.getByRole("heading", { name: "host" });
  await expect(hostHeading).toBeVisible();
  await expect(hostHeading).toBeInViewport();
  await expect(hostHeading).toBeFocused();

  await glossary.getByRole("button", { name: "전체 용어" }).click();
  await expect(search).toBeFocused();
  await expect(glossary.getByRole("button", { name: /^URL/ })).toBeInViewport();
  await page.keyboard.press("Escape");
  await expect(glossary).not.toBeVisible();
  await expect(cacheTerm).toBeFocused();

  const reveal = page
    .getByRole("button", { name: "실습 후 예시 보기" })
    .first();
  await reveal.click();
  await expect(page.getByText(/좋은 기록은 “빨랐다”가 아니라/)).toBeVisible();

  await page.getByRole("checkbox", { name: /관찰 URL·시각·브라우저/ }).check();
  await expect(page.getByText("1/8", { exact: true })).toBeVisible();
  await expectNoSeriousAccessibilityViolations(page);
});

test("Week 1 semantic fixture exposes a reproducible accessibility target", async ({
  page,
}) => {
  await page.goto("/learning/practice/week-1-semantics");

  await expect(
    page.getByRole("heading", { name: "시맨틱 HTML 관찰 실습", level: 1 }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "학습 개요" })).toBeVisible();

  // Scope text queries to the visible landmarks, excluding streamed hidden copies.
  const structure = page.getByRole("region", { name: "관찰할 문서 구조", exact: true });
  const criteria = structure.getByText("검증 기준 보기", { exact: true });
  await expect(criteria).toBeVisible();
  await criteria.click();
  await expect(
    structure.getByText("Tab 순서가 시각적 읽기 순서와 일치합니다."),
  ).toBeVisible();

  const email = page.getByRole("textbox", { name: "관찰자 이메일" });
  const submit = page.getByRole("button", { name: "관찰 기록 보내기" });
  await expect(email).toBeVisible();
  await expect(submit).toBeVisible();

  await page.getByRole("region", { name: "관찰 양식", exact: true })
    .getByText("관찰자 이메일", { exact: true }).click();
  await expect(email).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(submit).toBeFocused();
  await expectNoSeriousAccessibilityViolations(page);
});

test("Week 1 glossary and practice controls fit a mobile viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/learning/learn/semantic-html");

  const glossaryLauncher = page.getByRole("button", {
    name: "용어 검색하기",
  });
  await expect(glossaryLauncher).toBeVisible();
  await expect(glossaryLauncher).toBeInViewport();
  await glossaryLauncher.click();
  const glossary = page.getByRole("dialog", {
    name: "커리큘럼 개념 용어집",
  });
  await expect(glossary).toBeVisible();

  const dialogBox = await glossary.boundingBox();
  expect(dialogBox).not.toBeNull();
  expect(dialogBox!.x).toBeGreaterThanOrEqual(0);
  expect(dialogBox!.width).toBeGreaterThanOrEqual(350);
  expect(dialogBox!.width).toBeLessThanOrEqual(390);

  await glossary
    .getByRole("searchbox", { name: "개념 용어 검색" })
    .fill("accessible name");
  await expect(glossary.getByText(/\d+개 검색 결과/)).toBeVisible();
  await expectNoSeriousAccessibilityViolations(page);

  await page.keyboard.press("Escape");
  const documentWidth = await page.evaluate(
    () => document.documentElement.scrollWidth,
  );
  expect(documentWidth).toBeLessThanOrEqual(390);
});

const representativeLessons = [
  {
    path: "/learning/learn/responsive-layout",
    trigger: "CSS Grid",
    heading: "CSS Grid",
  },
  {
    path: "/learning/learn/rsc-and-client-boundaries",
    trigger: "Server Component",
    heading: "Server Component",
  },
  {
    path: "/learning/learn/indexes-and-idempotency",
    trigger: "쿼리 계획",
    heading: "query plan",
  },
  {
    path: "/learning/learn/structured-output-and-evals",
    trigger: "구조화 출력",
    heading: "structured output",
  },
  {
    path: "/learning/learn/release-and-technical-storytelling",
    trigger: "기술 스토리텔링",
    heading: "technical storytelling",
  },
] as const;

for (const lesson of representativeLessons) {
  test(`representative lesson keeps the full contract: ${lesson.path}`, async ({
    page,
  }) => {
    await page.goto(lesson.path);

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

    const glossaryTerm = page.getByRole("button", {
      name: `${lesson.trigger} 용어 설명 열기`,
    });
    await glossaryTerm.click();
    const glossary = page.getByRole("dialog", {
      name: "커리큘럼 개념 용어집",
    });
    const termHeading = glossary.getByRole("heading", {
      name: lesson.heading,
    });
    await expect(termHeading).toBeVisible();
    await expect(termHeading).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(glossaryTerm).toBeFocused();

    const reveal = page.getByRole("region", {
      name: "관찰 기록 비교 예시",
    });
    await reveal.getByRole("button", { name: "실습 후 예시 보기" }).click();
    await expect(
      reveal.getByRole("button", { name: "다시 접기" }),
    ).toHaveAttribute("aria-expanded", "true");

    const selfCheck = page.getByRole("checkbox").first();
    await selfCheck.check();
    await expect(selfCheck).toBeChecked();
    await expectNoSeriousAccessibilityViolations(page);
  });
}
