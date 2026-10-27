import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { resetLearningTestProfile } from "./test-database";
import { openRoadmapRequirement } from "./roadmap-navigation";

async function expectNoCriticalAccessibilityViolations(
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

test("Life OS opens its native learning workspace", async ({ page }) => {
  await page.goto("/learning");
  await expect(page.getByRole("navigation", { name: "학습 메뉴" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /학습 현황/, level: 1 })).toBeVisible();
  await expect(page.locator("main")).toHaveCount(1);
  await expectNoCriticalAccessibilityViolations(page);
});

test("owner completes the evidence-driven assignment loop", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await resetLearningTestProfile();
  await page.goto("/learning/start");
  const onboardingChecks = page.getByRole("checkbox");
  await expect(onboardingChecks).toHaveCount(4);
  for (let index = 0; index < 4; index += 1) {
    await onboardingChecks.nth(index).check();
    await expect(onboardingChecks.nth(index)).toBeChecked();
  }
  await page.getByRole("button", { name: "Week 0 완료 기록" }).click();
  await expect(page.getByText(/Week 0 준비가 완료되었습니다/)).toBeVisible();
  await page.goto("/learning");
  await expect(
    page.getByText("Week 0 환경 준비부터 시작하세요"),
  ).not.toBeVisible();

  await page.goto("/learning/learn/semantic-html");
  await expect(
    page.getByRole("heading", { name: "시맨틱 HTML과 접근 가능한 문서" }),
  ).toBeVisible();
  await expectNoCriticalAccessibilityViolations(page);

  await page
    .getByRole("radio", {
      name: '같은 문구의 button type="button"으로 바꾼다',
    })
    .check();
  await page
    .getByRole("radio", {
      name: "보이는 열림 상태와 aria-expanded를 함께 갱신하고 동작 전후 accessibility tree를 다시 확인한다",
    })
    .check();
  await page.getByRole("button", { name: "확인 문제 제출" }).click();
  await expect(page.getByText(/확인 문제를 통과했습니다/)).toBeVisible();

  await page.getByRole("button", { name: /기본 과제 시작/ }).click();
  await expect(page).toHaveURL(/\/learning\/assignments\/[a-f0-9-]+/, {
    timeout: 15_000,
  });
  await expect(page.getByText("진행 중", { exact: true })).toBeVisible();

  for (const checkbox of await page
    .getByRole("checkbox", { name: /합격 기준/ })
    .all()) {
    await checkbox.check();
  }
  await page
    .getByLabel("GitHub 저장소 URL")
    .fill("https://github.com/example/ax-learning-os");
  await page
    .getByLabel("Commit URL")
    .fill("https://github.com/example/ax-learning-os/commit/abcdef1234");
  await page
    .getByLabel("구현 요약")
    .fill(
      "시맨틱 landmark와 명확한 heading 구조를 사용해 공개 랜딩 페이지를 구현했습니다.",
    );
  await page
    .getByLabel("테스트 증거")
    .fill(
      "pnpm test와 키보드 Tab 순회를 실행했고 모든 확인 항목이 통과했습니다.",
    );
  await page
    .getByRole("textbox", { name: "회고", exact: true })
    .fill(
      "보이는 레이아웃보다 문서의 의미와 키보드 탐색 순서를 먼저 설계해야 함을 배웠습니다.",
    );
  await page.getByRole("button", { name: "제출 증거 저장" }).click();
  await expect(page.getByText("제출됨", { exact: true })).toBeVisible();

  const feedbackResponse = page.waitForResponse((response) => response.url().endsWith("/api/learning/ai/feedback") && response.request().method() === "POST");
  await page.getByRole("button", { name: "AI 피드백 요청" }).click();
  const feedbackResult = await feedbackResponse;
  expect(feedbackResult.status(), await feedbackResult.text()).toBe(200);
  await expect(page.getByText(/AI 피드백을 생성하지 못했습니다/)).toBeVisible();
  await expect(page.getByText("수정 제안", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "수정 필요", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "제출 증거 저장" }),
  ).toBeVisible();
  const revisedSummary =
    "키보드 탐색과 disclosure 상태를 재검증하고 누락된 경계 조건을 수정했습니다.";
  const revisedEvidence =
    "Tab, Enter, Space와 aria-expanded의 일치 여부를 수동으로 재현해 확인했습니다.";
  const revisedReflection =
    "이전 제출의 AI 점수는 새 증거의 판정이 될 수 없으므로 제출별로 평가를 분리해야 합니다.";
  await page
    .getByLabel("GitHub 저장소 URL")
    .fill("https://example.com/wrong-host");
  await page.getByLabel("구현 요약").fill(revisedSummary);
  await page.getByLabel("테스트 증거").fill(revisedEvidence);
  await page
    .getByRole("textbox", { name: "회고", exact: true })
    .fill(revisedReflection);
  const criteria = page.getByRole("checkbox", { name: /합격 기준/ });
  for (const checkbox of await criteria.all()) await checkbox.check();
  await page.getByRole("button", { name: "제출 증거 저장" }).click();
  await expect(
    page.getByText("입력한 내용을 다시 확인해 주세요."),
  ).toBeVisible();
  await expect(page.getByLabel("GitHub 저장소 URL")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.getByLabel("구현 요약")).toHaveValue(revisedSummary);
  await expect(page.getByLabel("테스트 증거")).toHaveValue(revisedEvidence);
  await expect(
    page.getByRole("textbox", { name: "회고", exact: true }),
  ).toHaveValue(revisedReflection);
  for (const checkbox of await criteria.all())
    await expect(checkbox).toBeChecked();

  await page
    .getByLabel("GitHub 저장소 URL")
    .fill("https://github.com/example/ax-learning-os");
  await page.getByRole("button", { name: "제출 증거 저장" }).click();
  await expect(page.getByText("제출됨", { exact: true })).toBeVisible();
  await expect(page.getByText(revisedSummary, { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "AI 피드백 요청", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(/AI 피드백을 생성하지 못했습니다/),
  ).not.toBeVisible();

  await page.getByRole("button", { name: "직접 검증 완료" }).click();
  await expect(page.getByText("검증 완료", { exact: true })).toBeVisible();
  await expect(
    page.getByText(/체크리스트와 테스트 증거를 직접 확인해 완료/),
  ).toBeVisible();
});

test("owner links coding-test concepts, practice evidence, and review", async ({
  page,
}) => {
  const main = page.locator("#app-main");
  await page.goto("/learning/coding-tests");
  await expect(
    page.getByRole("heading", {
      name: "개념을 풀이 증거로 바꾸는 코딩 테스트",
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "10개 개념 단원" }),
  ).toBeVisible();
  await expectNoCriticalAccessibilityViolations(page);

  await page
    .getByRole("link", { name: /개념과 문제 열기/ })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: "복잡도와 문제 분해" }),
  ).toBeVisible();
  await expect(page.getByText("관련 lesson", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await page
    .getByRole("link", { name: /^(문제 풀기|다시 풀기)$/ })
    .and(page.locator('a[href="/learning/coding-tests/complexity-and-problem-solving/closest-temperature"]'))
    .click();

  await expect(
    page.getByRole("heading", { name: "0도에 가장 가까운 온도" }),
  ).toBeVisible();
  // Draft loading enables the controls before their disabled-opacity transition finishes.
  const judge = page.getByRole("button", { name: "전체 테스트 채점", exact: true });
  await expect(judge).toBeEnabled();
  await expect(judge).toHaveCSS("opacity", "1");
  await expectNoCriticalAccessibilityViolations(page);
  await page.getByRole("combobox", { name: "풀이 결과" }).click();
  await page.getByRole("option", { name: "해결함", exact: true }).click();
  await page.getByRole("combobox", { name: "언어", exact: true }).click();
  await page.getByRole("option", { name: "TypeScript", exact: true }).click();
  await main.getByLabel("풀이 시간(분)").fill("35");
  await main
    .getByLabel("풀이 또는 제출 URL (선택)")
    .fill("https://github.com/example/ax-learning-os/tree/main/coding-tests");
  await main
    .getByLabel("풀이 전략")
    .fill(
      "배열을 한 번 순회하며 현재 최선의 절댓값 거리와 값을 함께 관리하고 동률이면 큰 값을 선택합니다.",
    );
  await main.getByLabel("시간 복잡도").fill("linear");
  await main.getByLabel("공간 복잡도").fill("O(1)");
  await main
    .getByLabel("테스트 증거")
    .fill(
      "빈 배열, 0 포함, 양수와 음수의 절댓값 동률 입력을 Vitest로 실행해 모두 통과했습니다.",
    );
  await page
    .getByRole("textbox", { name: "회고", exact: true })
    .fill(
      "동률 규칙을 구현 전에 반례로 작성하면 조건문의 우선순위를 더 명확하게 설계할 수 있습니다.",
    );
  await page.getByRole("button", { name: "풀이 증거 저장" }).click();

  await expect(
    page.getByRole("region", { name: "풀이 증거 저장" }).getByRole("alert"),
  ).toContainText("입력한 내용을 다시 확인해 주세요.");
  await expect(page.getByRole("combobox", { name: "풀이 결과" })).toContainText("해결함");
  await expect(main.getByLabel("풀이 시간(분)")).toHaveValue("35");
  await expect(main.getByLabel("풀이 전략")).toHaveValue(
    "배열을 한 번 순회하며 현재 최선의 절댓값 거리와 값을 함께 관리하고 동률이면 큰 값을 선택합니다.",
  );
  await expect(main.getByLabel("시간 복잡도")).toHaveValue("linear");
  await expect(main.getByLabel("시간 복잡도")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await main.getByLabel("시간 복잡도").fill("O(n)");
  await page.getByRole("button", { name: "풀이 증거 저장" }).click();

  await expect(page.getByText(/풀이 증거를 저장했습니다/)).toBeVisible();
  await expect(page.getByText("해결함", { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/다음 복습/).first()).toBeVisible();

  await page.reload();
  await expect(page.getByRole("combobox", { name: "풀이 결과" })).toContainText("해결함");
  await expect(main.getByLabel("시간 복잡도")).toHaveValue("O(n)");
  await expect(main.getByLabel("풀이 시간(분)")).toHaveValue("35");

  await page.goto("/learning");
  await expect(page.getByRole("main").getByText(/해결 1 \/ 20/)).toBeVisible();
});

test("owner explicitly switches and persists the primary route", async ({
  page,
}) => {
  await page.goto("/learning/settings");
  await page
    .getByRole("radiogroup", { name: "주력 커리큘럼" })
    .getByRole("radio", { name: /^단기 이직/ })
    .check();
  await page.getByRole("button", { name: "주력 루트 저장" }).click();
  await expect(
    page.getByText("단기 이직을 주력 루트로 설정했습니다."),
  ).toBeVisible();

  await page.goto("/learning/roadmap?route=fullstack-ax");
  await expect(
    page.getByRole("heading", { name: "Fullstack + AX", level: 2 }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "장기 생존을 주력으로 설정" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "장기 생존을 주력으로 설정" }).click();
  await expect(
    page
      .getByRole("region", { name: "Fullstack + AX" })
      .getByText("대시보드 추천에 사용 중"),
  ).toBeVisible();

  await page.goto("/learning/settings");
  await expect(
    page
      .getByRole("radiogroup", { name: "주력 커리큘럼" })
      .getByRole("radio", { name: /^장기 생존/ }),
  ).toBeChecked();
  await page.goto("/learning/roadmap?route=frontend-career");
  await expect(
    page.getByRole("button", { name: "단기 이직을 주력으로 설정" }),
  ).toBeVisible();
});

test("owner preserves duplicate evidence input and saves a distinct revision", async ({ page }) => {
  // The route is explicit: this scenario also runs without the route-switch test.
  await openRoadmapRequirement(page, "frontend-career", "requirement-fe-target-jd-matrix");
  await expect(
    page.getByRole("heading", { name: "Frontend Career", level: 2 }),
  ).toBeVisible();

  const requirement = page.getByRole("main").locator("#requirement-fe-target-jd-matrix");
  await requirement.scrollIntoViewIfNeeded();
  const evidencePanel = requirement.locator("details");
  if (
    !(await evidencePanel.evaluate((element) => element.hasAttribute("open")))
  ) {
    await evidencePanel.locator("summary").click();
  }

  const attemptMarker = crypto.randomUUID();
  const summary = `JD 표본의 반복 요구를 분석하고 보유 증거와 공백, 다음 2주 우선 행동을 비식별 형태로 연결했습니다. 검증 ${attemptMarker}`;
  await requirement.getByLabel("비식별 증거 요약").fill(summary);
  await requirement
    .getByLabel("외부 증거 링크 (선택)")
    .fill(`https://example.com/private-evidence-index/${attemptMarker}`);
  await requirement.getByRole("checkbox", { name: /^D1\s/ }).check();
  await requirement.getByRole("checkbox", { name: /^D2\s/ }).check();
  await requirement.getByRole("checkbox", { name: /자기검증 루브릭/ }).check();
  await requirement.getByRole("button", { name: "증거 시도 저장" }).click();
  await expect(page.getByText("자기검증 증거를 저장했습니다.")).toBeVisible();
  await expect(page).toHaveURL(/stage=c0-target-baseline/);
  await expect(page.getByRole("main").locator("[data-roadmap-stage]")).toHaveAttribute("data-roadmap-stage", "c0-target-baseline");

  const refreshedRequirement = page.getByRole("main").locator("#requirement-fe-target-jd-matrix");
  const refreshedPanel = refreshedRequirement.locator("details");
  if (
    !(await refreshedPanel.evaluate((element) => element.hasAttribute("open")))
  ) {
    await refreshedPanel.locator("summary").click();
  }
  await refreshedRequirement.getByLabel("비식별 증거 요약").fill(summary);
  await refreshedRequirement
    .getByLabel("외부 증거 링크 (선택)")
    .fill(`https://example.com/private-evidence-index/${attemptMarker}`);
  await refreshedRequirement
    .getByRole("checkbox", { name: /^D1\s/ })
    .check();
  await refreshedRequirement
    .getByRole("checkbox", { name: /^D2\s/ })
    .check();
  await refreshedRequirement
    .getByRole("checkbox", { name: /자기검증 루브릭/ })
    .check();
  await refreshedRequirement
    .getByRole("button", { name: "증거 시도 저장" })
    .click();
  await expect(
    page.getByText(/같은 상태·요약·링크의 증거가 이미 있습니다/),
  ).toBeVisible();
  await expect(refreshedRequirement.getByLabel("비식별 증거 요약")).toHaveValue(
    summary,
  );
  await expect(
    refreshedRequirement.getByLabel("외부 증거 링크 (선택)"),
  ).toHaveValue(`https://example.com/private-evidence-index/${attemptMarker}`);
  await expect(
    refreshedRequirement.getByRole("checkbox", { name: /^D2\s/ }),
  ).toBeChecked();
  await expect(
    refreshedRequirement.getByRole("checkbox", { name: /자기검증 루브릭/ }),
  ).toBeChecked();

  await refreshedPanel.locator("summary").click();
  await expect(refreshedRequirement.getByLabel("비식별 증거 요약")).toHaveCount(
    0,
  );
  await refreshedPanel.locator("summary").click();
  await expect(refreshedRequirement.getByLabel("비식별 증거 요약")).toHaveValue(
    summary,
  );
  const revisedSummary = `${summary} 추가 표본의 접근성 요구를 분류하고 검증 결과를 보완했습니다.`;
  await refreshedRequirement
    .getByLabel("비식별 증거 요약")
    .fill(revisedSummary);
  await refreshedRequirement
    .getByRole("button", { name: "증거 시도 저장" })
    .click();
  await expect(page.getByText("자기검증 증거를 저장했습니다.")).toBeVisible();
  await expect(refreshedRequirement.getByLabel("비식별 증거 요약")).toHaveValue(
    "",
  );
  await expect(
    refreshedRequirement.getByText(revisedSummary, { exact: true }),
  ).toBeVisible();
});

test("owner activates and clears the real-offer conditional requirement", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openRoadmapRequirement(page, "frontend-career", "requirement-fe-offer-reference");

  const routeSummary = page.getByRole("article", {
    name: "Frontend Career 루트 요약",
  });
  const requiredEvidenceCount = routeSummary
    .locator("p")
    .filter({ hasText: /^\d+\s*\/\s*\d+$/ })
    .first();
  const requiredTotal = async () => {
    const count = await requiredEvidenceCount.innerText();
    return Number(count.split("/")[1]?.trim());
  };

  const offerRequirement = page.getByRole("main").locator("#requirement-fe-offer-reference");
  await offerRequirement.scrollIntoViewIfNeeded();
  const existingDeactivateButton = offerRequirement.getByRole("button", {
    name: "상황 종료로 조건부 항목 해제",
  });
  if ((await existingDeactivateButton.count()) > 0) {
    await existingDeactivateButton.click();
    await expect(
      offerRequirement.getByRole("button", {
        name: "실제 오퍼 발생—판단 시작",
      }),
    ).toBeVisible();
  }
  const initialRequiredTotal = await requiredTotal();

  await expect(
    offerRequirement.getByText("조건부 비활성", { exact: true }).first(),
  ).toBeVisible();
  await expect(offerRequirement.getByLabel("비식별 증거 요약")).toHaveCount(0);

  await offerRequirement
    .getByRole("button", { name: "실제 오퍼 발생—판단 시작" })
    .click();

  await expect(
    offerRequirement.getByText("조건부 활성", { exact: true }).first(),
  ).toBeVisible();
  await expect(offerRequirement.getByRole("alert")).toContainText(
    "조건부 항목을 활성화했습니다.",
  );
  await expect(offerRequirement.getByLabel("비식별 증거 요약")).toBeVisible();
  await expect.poll(requiredTotal).toBe(initialRequiredTotal + 1);
  // Inspect the final badge colors after the state-change transition completes.
  await offerRequirement.locator('[data-slot="badge"]').evaluateAll(async (badges) => {
    await Promise.all(badges.flatMap((badge) => badge.getAnimations())
      .map((animation) => animation.finished.catch(() => undefined)));
  });
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    )
    .toBe(true);
  await expectNoCriticalAccessibilityViolations(page);

  await offerRequirement
    .getByRole("button", { name: "상황 종료로 조건부 항목 해제" })
    .click();

  await expect(
    offerRequirement.getByText("조건부 비활성", { exact: true }).first(),
  ).toBeVisible();
  await expect(offerRequirement.getByRole("alert")).toContainText(
    "조건부 항목을 해제했습니다. 기존 증거 기록은 유지됩니다.",
  );
  await expect(offerRequirement.getByLabel("비식별 증거 요약")).toHaveCount(0);
  await expect.poll(requiredTotal).toBe(initialRequiredTotal);
});
