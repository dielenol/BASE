import { expect, test } from "@playwright/test";

test("the first glossary activation waits for delayed hydration without losing the click", async ({
  page,
}) => {
  let releaseScripts!: () => void;
  const scriptsReleased = new Promise<void>((resolve) => {
    releaseScripts = resolve;
  });
  let scriptRequests = 0;
  await page.route("**/_next/static/**/*.js*", async (route) => {
    scriptRequests += 1;
    await scriptsReleased;
    await route.continue();
  });

  try {
    // HTML arrives normally. Only the JavaScript needed to attach handlers is
    // held behind an explicit latch, not a timing-dependent sleep.
    await page.goto("/learning/learn/indexes-and-idempotency", {
      waitUntil: "commit",
    });
    const term = page.getByRole("button", {
      name: "쿼리 계획 용어 설명 열기",
    });
    const launcher = page.getByRole("button", { name: "용어 검색하기" });
    await expect(term).toBeVisible();
    await expect.poll(() => scriptRequests).toBeGreaterThan(0);
    const termDisabledBeforeHydration = await term.isDisabled();
    const launcherDisabledBeforeHydration = await launcher.isDisabled();

    const firstActivation = term.click();
    // On the old enabled SSR button, complete that native click while scripts
    // are still held. Releasing them afterwards must not require a second click.
    if (!termDisabledBeforeHydration) await firstActivation;
    releaseScripts();
    await firstActivation;
    const glossary = page.getByRole("dialog", {
      name: "커리큘럼 개념 용어집",
    });
    const heading = glossary.getByRole("heading", { name: "query plan" });
    await expect(heading).toBeVisible();
    await expect(heading).toBeFocused();
    expect(termDisabledBeforeHydration).toBe(true);
    expect(launcherDisabledBeforeHydration).toBe(true);
    await page.keyboard.press("Escape");
    await expect(term).toBeFocused();

    await launcher.click();
    await expect(
      glossary.getByRole("searchbox", { name: "개념 용어 검색" }),
    ).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(launcher).toBeFocused();
    await term.click();
    await expect(heading).toBeVisible();
  } finally {
    releaseScripts();
    await page.unrouteAll({ behavior: "wait" });
  }
});
