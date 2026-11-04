import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test, type Locator, type Page } from "@playwright/test";

type SpokenUtterance = { text: string; lang: string; rate: number; voice: string | null };

declare global {
  interface Window { __spokenUtterances?: SpokenUtterance[] }
}

/** A silent speechSynthesis that reports an en-GB and a ja-JP voice and records what the page asks it to say. */
function installFakeSpeechSynthesis() {
  const spoken: SpokenUtterance[] = [];
  window.__spokenUtterances = spoken;
  const voices = [
    { name: "Fake English", lang: "en-GB", voiceURI: "fake-en", default: false, localService: true },
    { name: "Fake Japanese", lang: "ja-JP", voiceURI: "fake-ja", default: false, localService: true },
  ];
  class FakeUtterance {
    text: string;
    lang = "";
    rate = 1;
    voice: { name: string } | null = null;
    onend: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(text: string) { this.text = text; }
  }
  const synth = {
    speaking: false,
    pending: false,
    paused: false,
    getVoices: () => voices,
    speak(utterance: FakeUtterance) { spoken.push({ text: utterance.text, lang: utterance.lang, rate: utterance.rate, voice: utterance.voice?.name ?? null }); },
    cancel() {},
    pause() {},
    resume() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() { return true; },
  };
  Object.defineProperty(window, "speechSynthesis", { configurable: true, value: synth });
  Object.defineProperty(window, "SpeechSynthesisUtterance", { configurable: true, value: FakeUtterance });
}

async function expectHeaderControlsToFit(page: Page) {
  const header = page.locator("#app-shell-content > header");
  const boundary = (await header.boundingBox())!;
  const controls = await header.locator("a:visible, button:visible").all();
  const rectangles = await Promise.all(controls.map(async (control) => (await control.boundingBox())!));
  for (const [index, box] of rectangles.entries()) {
    expect(box.x).toBeGreaterThanOrEqual(boundary.x);
    expect(box.y).toBeGreaterThanOrEqual(boundary.y);
    expect(box.x + box.width).toBeLessThanOrEqual(boundary.x + boundary.width);
    expect(box.y + box.height).toBeLessThanOrEqual(boundary.y + boundary.height);
    for (const other of rectangles.slice(index + 1)) {
      const horizontalOverlap = Math.min(box.x + box.width, other.x + other.width) - Math.max(box.x, other.x);
      const verticalOverlap = Math.min(box.y + box.height, other.y + other.height) - Math.max(box.y, other.y);
      expect(horizontalOverlap > 1 && verticalOverlap > 1).toBe(false);
    }
  }
}

async function expectInsideViewport(locator: Locator, viewportWidth: number) {
  const box = (await locator.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewportWidth + 1);
}

async function expectTouchTarget(locator: Locator) {
  const box = (await locator.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
}

async function deleteStudyRecord(page: Page, record: Locator) {
  await record.getByRole("button", { name: /기록 삭제/ }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "학습 기록 삭제", exact: true }).click();
}

/** Removes study records a failed earlier run may have left linked to the week, so the counts below start from zero. */
async function deleteLeftoverWeekRecords(page: Page, weekLabel: string) {
  await page.goto("/learning#study-history");
  const main = page.getByRole("main");
  const leftovers = main.locator("article[data-study-session-id]").filter({ has: page.getByRole("link", { name: weekLabel, exact: true }) });
  for (let remaining = await leftovers.count(); remaining > 0; remaining = await leftovers.count()) {
    await deleteStudyRecord(page, leftovers.first());
    await expect(leftovers).toHaveCount(remaining - 1);
  }
}

for (const [language, name, lang] of [["english", "영어", "en-GB"], ["japanese", "일본어", "ja-JP"]] as const) {
  test(`${name}: follows the weekly course and saves a study record`, async ({ page }) => {
    await page.addInitScript(installFakeSpeechSynthesis);
    await deleteLeftoverWeekRecords(page, `${name} 1주차`);
    await page.goto("/learning/languages");
    const main = page.getByRole("main");
    await main.getByRole("link", { name: `${name} 24주 로드맵`, exact: true }).click();
    await expect(page).toHaveURL(`/learning/languages/${language}`);
    const weeks = main.locator(`[aria-label="주차별 학습"] a[href^="/learning/languages/${language}/"]`);
    await expect(weeks).toHaveCount(24);
    for (let index = 0; index < 24; index += 1) {
      await expect(weeks.nth(index)).toHaveAttribute("href", `/learning/languages/${language}/${index + 1}`);
    }
    await weeks.first().click();
    await expect(main.getByRole("heading", { level: 1 })).toContainText("1주차");
    await expect(main.getByRole("heading", { name: "문법·언어 규칙", exact: true })).toBeVisible();
    await expect(main.getByRole("heading", { name: "숙어·자주 쓰는 표현", exact: true })).toBeVisible();
    await expect(main.getByRole("heading", { name: "5일 학습 순서", exact: true })).toBeVisible();
    await expect(main.getByRole("heading", { name: "이번 주 결과물", exact: true })).toBeVisible();
    await expect(main.getByLabel("한 줄 기록")).toHaveValue(new RegExp(`${name}.*1주차`));

    // The first folded answer belongs to a foundation check (English week 1) or the grammar change (Japanese
    // week 1); either way it stays out of the page until asked for. Radix keeps an empty hidden wrapper while
    // closed, so check that it is hidden and holds no answer text.
    const concepts = main.locator('[aria-labelledby="language-concepts"]');
    if (language === "english") {
      await expect(concepts.getByText(/^확인 문제 ·/).first()).toBeVisible();
      await expect(concepts).not.toContainText("확인: M의 소문자");
    }
    // Every "정답·이유 보기" button on the page is described by a unique, non-empty prompt.
    const describedTriggers = await main.locator('[data-slot="collapsible-trigger"]').evaluateAll((triggers) => triggers.map((trigger) => {
      const id = trigger.getAttribute("aria-describedby");
      return { id, text: id ? document.getElementById(id)?.textContent?.trim() ?? "" : "" };
    }));
    expect(describedTriggers.length).toBeGreaterThan(0);
    expect(describedTriggers.every((trigger) => trigger.id && trigger.text)).toBe(true);
    expect(new Set(describedTriggers.map((trigger) => trigger.id)).size).toBe(describedTriggers.length);
    const answer = concepts.locator('[data-slot="collapsible-content"]').first();
    await expect(answer).toBeHidden();
    await expect(answer).toBeEmpty();
    await concepts.getByRole("button", { name: "정답·이유 보기" }).first().click();
    await expect(answer).toBeVisible();
    await expect(answer).not.toBeEmpty();
    await concepts.getByRole("button", { name: "정답 숨기기" }).click();
    await expect(answer).toBeHidden();
    await expect(answer).toBeEmpty();

    // Hiding meanings turns the word list into a recall exercise.
    const vocabulary = main.locator('[aria-labelledby="language-vocabulary"]');
    const firstWord = vocabulary.locator("dl > div").first();
    const meaning = (await firstWord.locator("dd").last().innerText()).trim();
    expect(meaning).not.toBe("");
    await vocabulary.getByRole("tab", { name: "뜻 가리기" }).click();
    await expect(firstWord).not.toContainText(meaning);
    await expect(vocabulary).toContainText("확인 0/");
    await firstWord.getByRole("button", { name: /뜻 보기$/ }).click();
    await expect(firstWord).toContainText(meaning);
    await expect(vocabulary).toContainText("확인 1/");
    await vocabulary.getByRole("button", { name: "모두 다시 가리기" }).click();
    await expect(firstWord).not.toContainText(meaning);

    // Listen buttons hand the original text and language to the browser voice.
    const firstExample = main.locator('[aria-labelledby="language-examples"] li').first();
    const exampleText = (await firstExample.locator("[lang]").first().innerText()).trim();
    await firstExample.getByRole("button", { name: "예문 1 듣기", exact: true }).click();
    await expect(firstExample.getByRole("button", { name: "예문 1 듣기 멈추기", exact: true })).toBeVisible();
    const spoken = await page.evaluate(() => window.__spokenUtterances ?? []);
    expect(spoken).toHaveLength(1);
    expect(spoken[0]).toMatchObject({ text: exampleText, lang, rate: 0.95 });

    // The section index jumps within the page.
    await main.getByRole("navigation", { name: "이번 주 학습 순서" }).getByRole("link", { name: "학습 기록", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/learning/languages/${language}/1#language-study-record$`));
    const recordHeading = main.getByRole("heading", { name: "학습 기록", exact: true });
    await expect.poll(async () => {
      const box = await recordHeading.boundingBox();
      const height = await page.evaluate(() => innerHeight);
      return box !== null && box.y >= 0 && box.y + box.height <= height;
    }).toBe(true);
    await expect(main.getByText("아직 이 주차에 남긴 기록이 없습니다.")).toBeVisible();

    await expect(main.getByRole("link", { name: /^이전 주차:/ })).toHaveCount(0);
    await main.getByRole("link", { name: /^다음 주차:/ }).click();
    await expect(page).toHaveURL(`/learning/languages/${language}/2`);
    await main.getByRole("link", { name: /^이전 주차:/ }).click();
    await expect(page).toHaveURL(`/learning/languages/${language}/1`);

    const note = `${name} 1주차: 예문을 읽고 내 소개를 쓰고 소리 내어 읽었습니다. ${crypto.randomUUID()}`;
    await main.getByLabel("학습 시간", { exact: true }).fill("31");
    await main.getByLabel("한 줄 기록").fill(note);
    await main.getByRole("button", { name: "학습 시간 기록", exact: true }).click();
    await expect(main.getByRole("alert")).toContainText("학습 시간을 기록했습니다.");
    const weekOne = main.locator('[aria-label="주차별 학습"] li').first();
    const record = main.locator("article[data-study-session-id]").filter({ hasText: note });
    try {
      // The action's revalidation re-renders the current week page before any navigation.
      await expect(main.getByText(/이 주차 기록 1회 · 총 31분/)).toBeVisible();

      // The record is linked to the week and surfaces on the roadmap, the hub and the history list.
      await page.goto(`/learning/languages/${language}`);
      await expect(weekOne).toContainText("기록 1회 · 31분");
      await expect(main.getByRole("link", { name: "1주차 이어서 학습", exact: true })).toHaveAttribute("href", `/learning/languages/${language}/1`);
      await page.goto("/learning/languages");
      await expect(main.getByRole("link", { name: `${name} 1주차 이어서 학습`, exact: true })).toHaveAttribute("href", `/learning/languages/${language}/1`);
      await page.goto(`/learning/languages/${language}/1`);
      await expect(main.getByText(/이 주차 기록 1회 · 총 31분 · 마지막 \d{4}-\d{2}-\d{2}/)).toBeVisible();
      await page.goto("/learning#study-history");
      await expect(record).toContainText("31분");
      await expect(record.getByRole("link", { name: `${name} 1주차`, exact: true })).toHaveAttribute("href", `/learning/languages/${language}/1`);
      await page.reload();
      await expect(record).toContainText(note);
    } finally {
      // Keep the shared test account's history available for retries and subsequent tests even after a failed assertion.
      await page.goto("/learning#study-history");
      if (await record.count()) await deleteStudyRecord(page, record);
      await expect(record).toHaveCount(0);
    }
    await page.goto(`/learning/languages/${language}`);
    await expect(weekOne).not.toContainText("기록 1회 · 31분");

    await page.goto(`/learning/languages/${language}/24`);
    await expect(main.getByRole("link", { name: /^다음 주차:/ })).toHaveCount(0);
    await expect(main.getByRole("link", { name: /^이전 주차:/ })).toHaveAttribute("href", `/learning/languages/${language}/23`);
  });
}

test("unknown language and malformed week show the learning not-found screen", async ({ page }) => {
  for (const path of ["unknown", "english/25", "japanese/01", "english/1abc"]) {
    await page.goto(`/learning/languages/${path}`);
    await expect(page.getByRole("heading", { name: "학습 페이지를 찾을 수 없습니다", exact: true })).toBeVisible();
  }
});

test("language pages fit desktop and Fold screens and expose readable lesson controls", async ({ browser, baseURL }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Fold and desktop contexts are checked once");
  test.setTimeout(240_000);
  const profiles = [
    { name: "desktop", options: { viewport: { width: 1280, height: 900 } } },
    { name: "fold-cover", options: devices["Galaxy Z Fold 7 Cover"] },
    { name: "fold-main", options: devices["Galaxy Z Fold 7"] },
  ];
  for (const profile of profiles) {
    const context = await browser.newContext({ ...profile.options, baseURL, storageState: testInfo.project.use.storageState });
    await context.addInitScript(installFakeSpeechSynthesis);
    const page = await context.newPage();
    try {
      const suffixes = ["", "/english", "/japanese", "/english/1", "/japanese/1", "/japanese/24"];
      if (profile.name === "fold-cover") suffixes.push("/english/4", "/japanese/5", "/japanese/12");
      for (const suffix of suffixes) {
        await page.goto(`/learning/languages${suffix}`);
        const main = page.getByRole("main");
        await expect(main.getByRole("heading", { level: 1 })).toBeVisible();
        const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight, overflow: document.documentElement.scrollWidth - innerWidth }));
        expect(viewport.width).toBe(profile.options.viewport!.width);
        expect(viewport.height).toBe(profile.options.viewport!.height);
        expect(viewport.overflow).toBeLessThanOrEqual(1);
        for (const label of ["BASE와 대화 열기", "인박스에 빠르게 추가"]) {
          const shortcut = page.getByRole("button", { name: label, exact: true });
          await expect(shortcut).toBeVisible();
        }
        await expectHeaderControlsToFit(page);
        if (!suffix) {
          await page.getByRole("button", { name: "BASE와 대화 열기", exact: true }).click();
          await expect(page.getByRole("dialog", { name: "BASE와 대화", exact: true })).toBeVisible();
          await page.getByRole("button", { name: "대화 닫기", exact: true }).click();
          await page.getByRole("button", { name: "인박스에 빠르게 추가", exact: true }).click();
          const dialog = page.getByRole("dialog", { name: "인박스 빠른 추가", exact: true });
          await expect(dialog).toBeVisible();
          await page.keyboard.press("Escape");
          await expect(dialog).not.toBeVisible();
        }
        const label = `${profile.name}-${suffix.replaceAll("/", "-") || "hub"}`;
        await testInfo.attach(`${label}-viewport`, { body: JSON.stringify(viewport), contentType: "application/json" });
        await page.screenshot({ path: testInfo.outputPath(`${label}.png`) });
        if (/^\/(english|japanese)\/\d+$/.test(suffix)) {
          const wordCards = main.locator('[aria-labelledby="language-vocabulary"] dl > div');
          await expect(wordCards).not.toHaveCount(0);
          const wordOverflow = await wordCards.evaluateAll((cards) => cards.some((card) => {
            const boundary = card.getBoundingClientRect();
            return [...card.querySelectorAll("dt, dd")].some((entry) => {
              const box = entry.getBoundingClientRect();
              return box.left < boundary.left || box.right > boundary.right
                || box.top < boundary.top || box.bottom > boundary.bottom;
            });
          }));
          expect(wordOverflow).toBe(false);
          const next = main.getByRole("link", { name: /^다음 주차:/ });
          if (await next.count()) {
            await next.focus();
            await expect(next).toBeFocused();
          }
          const inspectSections = (profile.name === "desktop" && suffix === "/english/1")
            || (profile.name === "fold-cover" && suffix === "/japanese/1")
            || (profile.name === "fold-main" && suffix === "/japanese/24");
          const inspectFoundation = profile.name === "fold-cover"
            && ["/english/4", "/japanese/5", "/japanese/12"].includes(suffix);
          if (inspectSections || inspectFoundation) {
            const sections = inspectFoundation
              ? ["문법·언어 규칙", "이번 주 어휘", "5일 학습 순서"]
              : ["문법·언어 규칙", "이번 주 어휘", "숙어·자주 쓰는 표현", "5일 학습 순서", "이번 주 결과물", "학습 기록"];
            for (const title of sections) {
              const heading = main.getByRole("heading", { name: title, exact: true });
              await heading.evaluate((element) => element.scrollIntoView({ block: "start" }));
              await page.screenshot({ path: testInfo.outputPath(`${label}-${title}.png`) });
            }
          }
          const vocabularyTabs = main.getByRole("tablist", { name: "어휘 연습 방식" });
          const sectionIndex = main.getByRole("navigation", { name: "이번 주 학습 순서" });
          if (profile.name === "fold-cover") {
            await expectInsideViewport(vocabularyTabs, viewport.width);
            await expectInsideViewport(main.getByRole("tablist", { name: "예문 연습 방식" }), viewport.width);
            await expectInsideViewport(sectionIndex, viewport.width);
            for (const link of await sectionIndex.getByRole("link").all()) await expectInsideViewport(link, viewport.width);
          }
          const inspectPractice = (profile.name === "desktop" && suffix === "/english/1")
            || (profile.name === "fold-cover" && suffix === "/japanese/1");
          if (profile.name !== "desktop" || inspectPractice) {
            await vocabularyTabs.getByRole("tab", { name: "뜻 가리기" }).click();
            const reveal = wordCards.first().getByRole("button", { name: /뜻 보기$/ });
            await expect(reveal).toBeVisible();
            const listen = main.getByRole("button", { name: "예문 1 듣기", exact: true });
            await expect(listen).toBeVisible();
            if (profile.name !== "desktop") {
              // Fold profiles emulate a coarse pointer, so recall and listen controls must reach 44px.
              await expectTouchTarget(reveal);
              await expectTouchTarget(listen);
            }
          }
          if (inspectPractice) {
            await vocabularyTabs.evaluate((element) => element.scrollIntoView({ block: "start" }));
            await page.screenshot({ path: testInfo.outputPath(`${label}-뜻 가리기.png`) });
            const answerTrigger = main.getByRole("button", { name: "정답·이유 보기" }).first();
            await answerTrigger.click();
            await expect(main.locator('[data-slot="collapsible-content"]').first()).toBeVisible();
            await main.getByRole("button", { name: "정답 숨기기" }).evaluate((element) => element.scrollIntoView({ block: "start" }));
            await page.screenshot({ path: testInfo.outputPath(`${label}-정답 열림.png`) });
          }
          const result = await new AxeBuilder({ page }).include("main").analyze();
          expect(result.violations.filter((item) => ["serious", "critical"].includes(item.impact ?? ""))).toEqual([]);
        }
      }
      if (profile.name === "fold-cover") {
        // A legacy local draft exposes RecoveryIndicator without creating server data.
        await page.evaluate(() => new Promise<void>((resolve, reject) => {
          const request = indexedDB.open("life-os-offline", 2);
          request.onerror = () => reject(request.error);
          request.onsuccess = () => {
            const database = request.result;
            const transaction = database.transaction("outbox", "readwrite");
            transaction.objectStore("outbox").put({ id: "language-header-layout", type: "task", createdAt: new Date().toISOString(), payload: { title: "언어 화면 복구함 배치 검사", status: "inbox" } });
            transaction.oncomplete = () => { database.close(); resolve(); };
            transaction.onerror = () => { database.close(); reject(transaction.error); };
          };
        }));
        await page.goto("/learning/languages");
        await expect(page.getByRole("link", { name: "복구함: 조치 필요 1개", exact: true })).toBeVisible();
        await expectHeaderControlsToFit(page);
        await page.screenshot({ path: testInfo.outputPath("fold-cover-recovery-header.png") });
      }
    } finally { await context.close(); }
  }
});
