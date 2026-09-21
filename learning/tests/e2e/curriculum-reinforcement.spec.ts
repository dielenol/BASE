import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { openRoadmapRequirement } from "./roadmap-navigation";

const cases = [
  {
    id: "company-interview-pack",
    route: "frontend-career",
    prefix: "fe",
    title: "Frontend Career",
    purpose: "먼저 이해하기",
    practice: "순서대로 수행",
    evidence: "직접 작성할 빈 양식 — 회사 별칭별로 하나씩",
  },
  {
    id: "agent-runtime",
    route: "fullstack-ax",
    prefix: "fs",
    title: "Fullstack + AX",
    purpose: "목적과 개념",
    practice: "개인 사본에서 직접 구현하기",
    evidence: "완료 증거",
  },
  {
    id: "ai-release-lifecycle",
    route: "fullstack-ax",
    prefix: "fs",
    title: "Fullstack + AX",
    purpose: "목적과 개념",
    practice: "순서 — 관찰한 실패를 평가 데이터로 되돌리기",
    evidence: "데이터 정책·시스템 위험 카드",
  },
  {
    id: "product-collaboration",
    route: "fullstack-ax",
    prefix: "fs",
    title: "Fullstack + AX",
    purpose: "목적과 개념",
    practice: "순서 2: 지표 정의와 작은 실험",
    evidence: "직접 작성할 양식",
  },
  {
    id: "security-data-lifecycle",
    route: "fullstack-ax",
    prefix: "fs",
    title: "Fullstack + AX",
    purpose: "목적과 개념",
    practice: "직접 바꾸고 실패에서 복구",
    evidence: "데이터 정책 예시와 빈 양식",
  },
  {
    id: "distributed-failure-semantics",
    route: "fullstack-ax",
    prefix: "fs",
    title: "Fullstack + AX",
    purpose: "목적과 개념",
    practice: "직접 수정·반례·복구",
    evidence: "완성 예시·작성 양식·완료",
  },
] as const;

for (const activity of cases) {
  test(`${activity.id}: route teaches practice and returns to its own evidence`, async ({
    page,
  }, testInfo) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    await openRoadmapRequirement(page, activity.route, `requirement-${activity.prefix}-${activity.id}`);
    const requirement = page.locator(
      `#requirement-${activity.prefix}-${activity.id}`,
    );
    await requirement
      .getByRole("link", { name: "개념·예시·단계별 실습 가이드 열기" })
      .click();
    await expect(page).toHaveURL(
      new RegExp(`/learning/workshops/guided-activity-${activity.id}$`),
    );
    for (const name of [
      activity.purpose,
      activity.practice,
      activity.evidence,
    ]) {
      await expect(
        page.getByRole("heading", { name, exact: true }),
      ).toBeVisible();
    }
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(
      page.locator("[data-nextjs-dialog], .vite-error-overlay"),
    ).toHaveCount(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    const result = await new AxeBuilder({ page }).analyze();
    expect(
      result.violations.filter((issue) =>
        ["serious", "critical"].includes(issue.impact ?? ""),
      ),
    ).toEqual([]);
    if (
      ["company-interview-pack", "ai-release-lifecycle"].includes(activity.id)
    ) {
      await page.getByRole("heading", { level: 1 }).scrollIntoViewIfNeeded();
      await page.screenshot({
        path: testInfo.outputPath("learning-guide.png"),
      });
    }
    await page
      .getByRole("region", { name: "실습 후 기록" })
      .getByRole("link", {
        name: `${activity.title} · 이 활동에 실습 증거 저장`,
        exact: true,
      })
      .click();
    await expect(page).toHaveURL(
      new RegExp(
        `route=${activity.route}&stage=[^#]+#requirement-${activity.prefix}-${activity.id}$`,
      ),
    );
    await requirement.locator("summary").click();
    await expect(
      requirement.getByLabel("비식별 증거 요약", { exact: true }),
    ).toBeVisible();
    await expect(
      requirement.getByRole("button", { name: "증거 시도 저장", exact: true }),
    ).toBeVisible();
    expect(errors).toEqual([]);
  });
}
