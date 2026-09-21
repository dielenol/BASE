import assert from "node:assert/strict";
import test from "node:test";

const item = (id) => ({ id, title: `수업 ${id}`, minutes: 25 });
function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

export function registerSearchContract(Controller, prefix = "candidate") {
  test(`${prefix}: 조회 중 표시와 정상 결과`, async () => {
    const request = deferred();
    const controller = new Controller(() => request.promise);
    const task = controller.search("React");
    assert.equal(controller.getState().status, "loading");
    assert.equal(controller.getState().query, "React");
    request.resolve([item("react")]);
    await task;
    assert.equal(controller.getState().status, "ready");
    assert.deepEqual(controller.getState().items, [item("react")]);
  });

  test(`${prefix}: 늦게 도착한 이전 성공이 최신 결과를 덮지 않는다`, async () => {
    const old = deferred();
    const latest = deferred();
    const controller = new Controller((query) => query === "R" ? old.promise : latest.promise);
    const first = controller.search("R");
    const second = controller.search("React");
    latest.resolve([item("latest")]);
    await second;
    old.resolve([item("old")]);
    await first;
    assert.equal(controller.getState().query, "React", "오래된 응답이 현재 검색어를 덮었습니다.");
    assert.deepEqual(controller.getState().items, [item("latest")]);
  });

  test(`${prefix}: 이전 실패가 새 요청의 로딩 상태를 덮지 않는다`, async () => {
    const old = deferred();
    const latest = deferred();
    const controller = new Controller((query) => query === "old" ? old.promise : latest.promise);
    const first = controller.search("old");
    const second = controller.search("new");
    old.reject(new Error("이전 요청 실패"));
    await first;
    assert.equal(controller.getState().status, "loading");
    assert.equal(controller.getState().query, "new");
    assert.equal(controller.getState().error, null);
    latest.resolve([item("new")]);
    await second;
  });

  test(`${prefix}: 이전 성공도 새 요청의 로딩 상태를 끝내지 않는다`, async () => {
    const old = deferred();
    const latest = deferred();
    const controller = new Controller((query) => query === "old" ? old.promise : latest.promise);
    const first = controller.search("old");
    const second = controller.search("new");
    old.resolve([item("old")]);
    await first;
    assert.equal(controller.getState().status, "loading");
    latest.resolve([item("new")]);
    await second;
  });

  test(`${prefix}: 빈 결과를 오류와 구분한다`, async () => {
    const controller = new Controller(async () => []);
    await controller.search("없는 제목");
    assert.equal(controller.getState().status, "ready");
    assert.deepEqual(controller.getState().items, []);
    assert.equal(controller.getState().error, null);
  });

  test(`${prefix}: 오류 후 같은 검색어로 다시 시도한다`, async () => {
    const seen = [];
    const controller = new Controller(async (query) => {
      seen.push(query);
      if (seen.length === 1) throw new Error("조회 실패 (HTTP 503)");
      return [item("recovered")];
    });
    await controller.search("React");
    assert.equal(controller.getState().status, "error");
    assert.match(controller.getState().error, /503/);
    await controller.retry();
    assert.deepEqual(seen, ["React", "React"]);
    assert.equal(controller.getState().status, "ready");
    assert.equal(controller.getState().error, null);
  });

  test(`${prefix}: 종료한 화면의 요청은 뒤늦게 상태를 바꾸지 않는다`, async () => {
    const request = deferred();
    const controller = new Controller(() => request.promise);
    const pending = controller.search("React");
    controller.cancel();
    const afterCancel = controller.getState();
    request.resolve([item("late")]);
    await pending;
    assert.equal(controller.getState(), afterCancel);
  });

  test(`${prefix}: 구독 해제한 화면에는 후속 알림이 없다`, async () => {
    const controller = new Controller(async () => []);
    let notifications = 0;
    const unsubscribe = controller.subscribe(() => { notifications += 1; });
    await controller.search("one");
    assert.equal(notifications, 2);
    unsubscribe();
    await controller.search("two");
    assert.equal(notifications, 2);
  });
}
