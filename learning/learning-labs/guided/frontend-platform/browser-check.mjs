import assert from "node:assert/strict";
import { once } from "node:events";
import { chromium, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createLabServer } from "./server.mjs";

for (const pageSize of [2, 3]) {
  const server = createLabServer({ pageSize });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 1100, height: 900 },
    });
    const page = await context.newPage();
    await page.goto(origin);
    const status = page.getByRole("status");
    const search = page.getByRole("searchbox", { name: "수업 검색" });
    const results = page.getByRole("list", { name: "수업 검색 결과" });
    await expect(status).toHaveText("4개 결과");
    const wide = await results.evaluate(
      (element) =>
        getComputedStyle(element).gridTemplateColumns.split(" ").length,
    );
    assert.equal(wide, 2);
    await page.getByRole("button", { name: "좁은 컨테이너" }).click();
    assert.equal(
      await results.evaluate(
        (element) =>
          getComputedStyle(element).gridTemplateColumns.split(" ").length,
      ),
      1,
    );
    await page.getByRole("button", { name: "다음 페이지" }).click();
    await expect(results).toContainText(
      pageSize === 2 ? "CSS 배치" : "JavaScript 상태",
    );
    if (pageSize === 3) await expect(results).not.toContainText("CSS 배치");
    await page.goBack();
    await expect(results).toContainText("HTTP 요청");
    await search.fill("H");
    await search.fill("HTML");
    await expect(status).toHaveText("1개 결과");
    await expect(results).toContainText("HTML 구조");
    await expect(page.getByLabel("요청과 이벤트 기록")).toContainText(
      "aborted",
    );
    await page.waitForTimeout(400); // Wait past the controlled old response's 350 ms to expose regressions.
    await expect(results).not.toContainText("HTTP 요청");
    await search.press("Enter");
    assert.equal(
      await page.evaluate(() => localStorage.getItem("lab:last-search")),
      "HTML",
    );
    await search.selectText();
    await search.pressSequentially("CSS");
    await search.press("Enter");
    await expect(status).toHaveText("1개 결과");
    await page.goBack();
    await expect(search).toHaveValue("HTML");
    await expect(results).toContainText("HTML 구조");
    await page.goForward();
    await expect(search).toHaveValue("CSS");
    await expect(results).toContainText("CSS 배치");
    await search.fill("absent");
    await expect(status).toHaveText("검색 결과 없음");
    await search.fill("error");
    await expect(status).toContainText("HTTP 503");
    await search.fill("");
    await search.press("Enter");
    await expect(status).toHaveText("4개 결과");
    await page.getByLabel("저장 실패 주입").check();
    const save = page.getByRole("button", { name: "HTTP 완료 상태 바꾸기" });
    await save.focus();
    await page.keyboard.press("Enter");
    await expect(status).toContainText("이전 상태로 복구");
    await expect(results.getByRole("listitem").first()).toContainText(
      "학습 전",
    );
    await page.getByLabel("저장 실패 주입").uncheck();
    await save.click();
    await expect(status).toHaveText("4개 결과");
    await expect(results.getByRole("listitem").first()).toContainText("완료");
    await expect(page.getByLabel("요청과 이벤트 기록")).toContainText(
      "invalidated",
    );
    await page.reload();
    await expect(status).toHaveText("4개 결과");
    await expect(results.getByRole("listitem").first()).toContainText("완료");
    await page.context().setOffline(true);
    await page.getByRole("button", { name: "다시 조회" }).click();
    await expect(status).toContainText("조회 실패");
    await page.context().setOffline(false);
    await page.getByRole("button", { name: "다시 조회" }).click();
    await expect(status).toHaveText("4개 결과");
    await page.setViewportSize({ width: 375, height: 812 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      true,
    );
    await page.getByLabel("긴 제목 콘텐츠").check();
    for (const width of [375, 1100]) {
      await page.setViewportSize({ width, height: 900 });
      for (const dark of [true, false]) {
        await page.getByRole("button", { name: "어두운 테마" }).click();
        await expect(
          page.getByRole("button", { name: "어두운 테마" }),
        ).toHaveAttribute("aria-pressed", String(dark));
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          true,
        );
        const axe = await new AxeBuilder({ page }).analyze();
        assert.deepEqual(
          axe.violations
            .filter((v) => ["serious", "critical"].includes(v.impact))
            .map((v) => v.id),
          [],
        );
      }
    }
    const axe = await new AxeBuilder({ page }).analyze();
    assert.deepEqual(
      axe.violations
        .filter((violation) =>
          ["serious", "critical"].includes(violation.impact),
        )
        .map((violation) => violation.id),
      [],
    );
    console.log(
      `PASS pageSize=${pageSize}: typed search Back/Forward, long content/light-dark themes, container layout, pagination/history, abort/race, storage, empty/error/offline recovery, optimistic rollback, persisted success, keyboard, narrow viewport, axe serious/critical=0`,
    );
  } finally {
    await browser.close();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}
