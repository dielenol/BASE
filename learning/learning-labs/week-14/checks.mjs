import test from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { startStreamServer } from "./stream.mjs";
import {
  collectEvidence,
  feedback,
  gradeReport,
  validReport,
} from "./feedback.mjs";

test("HTTP stream: 첫 조각 뒤 취소하면 서버 생산도 멈춘다", async (t) => {
  const app = await startStreamServer();
  t.after(app.close);
  const controller = new AbortController();
  const response = await fetch(app.url + "/hints?level=1", {
    signal: controller.signal,
  });
  const reader = response.body.getReader();
  const first = await reader.read();
  assert.ok(new TextDecoder().decode(first.value).includes("먼저"));
  assert.equal(app.state.finished, 0);
  controller.abort();
  await assert.rejects(reader.read());
  await delay(220);
  assert.equal(app.state.cancelled, 1);
  assert.equal(app.state.active, 0);
  assert.equal(app.state.sent, 1);
});
test("HTTP stream: 세 수준·invalid·empty·error", async (t) => {
  const app = await startStreamServer();
  t.after(app.close);
  for (const level of [1, 2, 3]) {
    const text = await (await fetch(app.url + "/hints?level=" + level)).text();
    assert.ok(text.includes("delta"));
    assert.equal(text.includes("return "), false);
  }
  assert.equal((await fetch(app.url + "/hints?level=4")).status, 400);
  assert.equal(
    (
      await (await fetch(app.url + "/hints?level=1&mode=empty")).text()
    ).includes("delta"),
    false,
  );
  assert.ok(
    (
      await (await fetch(app.url + "/hints?level=1&mode=error")).text()
    ).includes("error"),
  );
});
test("FeedbackReport: 실행 증거·schema·coverage·점수와 관측 메타데이터", async () => {
  const result = await feedback();
  assert.equal(result.report.criteria.length, 2);
  assert.equal(result.run.inputTokens, 12);
  const fake = validReport();
  fake.criteria[0].evidence = "모든 테스트 통과";
  assert.throws(() => gradeReport(fake, collectEvidence()), /UNSUPPORTED/);
  const inflated = validReport();
  inflated.criteria[0].score = 5;
  assert.throws(() => gradeReport(inflated, collectEvidence()));
  const duplicate = validReport();
  duplicate.criteria[1] = duplicate.criteria[0];
  assert.throws(() => gradeReport(duplicate, collectEvidence()), /COVERAGE/);
  assert.equal(Object.hasOwn(result, "verified"), false);
});

test("grader는 실제 실패 증거의 낮은 점수는 허용하고 고득점은 거부한다", () => {
  const evidence = collectEvidence(() => true);
  const report = validReport();
  report.criteria[0] = {
    ...report.criteria[0],
    score: 0,
    met: false,
    evidence: "9자 입력 허용=true",
    improvement: "짧은 입력을 거부하도록 길이 검사를 복구하세요.",
  };
  report.recommendation = "revise";
  assert.equal(gradeReport(report, evidence).criteria[0].score, 0);
  report.criteria[0].score = 4;
  report.criteria[0].met = true;
  assert.throws(() => gradeReport(report, evidence), /SCORE_MISMATCH/);
});

test("점수만 틀린 schema-valid 보고서도 거부한다", () => {
  const report = validReport();
  report.criteria[0].score = 3;
  assert.throws(() => gradeReport(report, collectEvidence()), /SCORE_MISMATCH/);
});
