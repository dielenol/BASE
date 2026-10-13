import { expect, test } from "@playwright/test";

test("career evidence survives server validation and persists after a corrected retry", async ({
  page,
}) => {
  await page.goto("/learning/career/evidence-bank");
  const main = page.getByRole("main");
  const form = main.locator("form").filter({
    has: page.locator(
      'input[name="promptId"][value="career-prompt-hardest-problem"]',
    ),
  });
  const values = {
    situation:
      "오류 응답 이후 작성하던 경력 증거가 초기화되는 상황을 재현했습니다.",
    alternatives:
      "서버 저장 임시본과 클라이언트 입력 보존을 비교하고 실패 복구 범위를 검토했습니다.",
    decision:
      "서버 검증을 유지하면서 입력을 보존하고 수정 후 다시 저장하는 방식을 선택했습니다.",
    evidence:
      "브라우저에서 실제 서버 검증 오류와 수정 후 저장, 새로고침 결과를 확인했습니다.",
    outcome:
      "저장하지 못한 입력이 그대로 남아서 사용자가 필요한 항목만 고칠 수 있습니다.",
    remainingRisk: "          짧음          ",
    sourceNote: "로컬 브라우저 회귀 검증",
  };
  for (const [name, value] of Object.entries(values)) {
    await form.locator(`[name="${name}"]`).fill(value);
  }
  await form
    .getByRole("button", { name: "증거 카드 저장", exact: true })
    .click();
  await expect(form.getByRole("alert")).toContainText(
    "입력한 내용을 다시 확인해 주세요.",
  );
  for (const [name, value] of Object.entries(values)) {
    await expect(form.locator(`[name="${name}"]`)).toHaveValue(value);
  }
  await expect(form.locator('[name="remainingRisk"]')).toHaveAttribute(
    "aria-invalid",
    "true",
  );

  values.remainingRisk =
    "외부 인증과 운영 환경의 저장 장애는 별도 환경에서 추가 검증해야 합니다.";
  await form.locator('[name="remainingRisk"]').fill(values.remainingRisk);
  await form
    .getByRole("button", { name: "증거 카드 저장", exact: true })
    .click();
  await expect(form.getByRole("alert")).toContainText(
    "증거 카드를 저장했습니다.",
  );
  for (const [name, value] of Object.entries(values)) {
    await expect(form.locator(`[name="${name}"]`)).toHaveValue(value);
  }
  await page.reload();
  for (const [name, value] of Object.entries(values)) {
    await expect(form.locator(`[name="${name}"]`)).toHaveValue(value);
  }
});

test("weekly review keeps saved text and energy through revalidation and reload", async ({
  page,
}) => {
  await page.goto("/learning/review");
  const main = page.getByRole("main");
  const values = {
    wins: "폼 저장 오류의 재현 조건을 작성하고 입력 보존과 재시도 동작을 브라우저에서 확인했습니다.",
    blockers:
      "입력 초기화 시점이 서버 응답 이후라서 단순 클릭 테스트만으로 찾기 어려웠습니다.",
    nextPlan:
      "저장 실패부터 수정과 재시도까지 연결한 회귀 테스트를 실행하고 다음 기능에도 적용합니다.",
  };
  for (const [name, value] of Object.entries(values)) {
    await main.locator(`[name="${name}"]`).fill(value);
  }
  const energy = main
    .getByRole("radiogroup", { name: "이번 주 에너지" })
    .getByRole("radio", { name: /^4\s*점$/ });
  await energy.check();
  await expect(energy).toBeChecked();
  await main
    .getByRole("button", { name: "이번 주 회고 저장", exact: true })
    .click();
  await expect(main.getByText("이번 주 회고를 저장했습니다.")).toBeVisible();
  for (const [name, value] of Object.entries(values)) {
    await expect(main.locator(`[name="${name}"]`)).toHaveValue(value);
  }
  await expect(energy).toBeChecked();
  await page.reload();
  for (const [name, value] of Object.entries(values)) {
    await expect(main.locator(`[name="${name}"]`)).toHaveValue(value);
  }
  await expect(energy).toBeChecked();
});
