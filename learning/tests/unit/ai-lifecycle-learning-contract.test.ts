import { access, readFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (relative: string) => readFile(path.join(root, relative), "utf8");

describe("AX execution and release lifecycle learning contract", () => {
  it("provides runnable reference files, implementation steps, recovery and evidence without claiming live-model safety", async () => {
    for (const [id, entry] of [
      ["agent-runtime", "runtime.mjs"],
      ["ai-release-lifecycle", "lifecycle.mjs"],
    ]) {
      const guide = await read(`content/workshops/guided-activity-${id}.mdx`);
      for (const section of ["## 목적과 개념", "## 준비와 시작 위치", "## 순서", "## 개인 사본에서 직접 구현하기", "## 실패와 복구", "## 완료 증거"]) {
        expect(guide).toContain(section);
      }
      expect(guide).toContain(`node --test learning-labs/guided/${id}/checks.mjs`);
      expect(guide).toContain(`learning-labs/guided/${id}/${entry}`);
      expect(guide).toContain("life-os/learning");
      expect(guide).toContain("CLEANED_OWNED_WORKSPACE");
      expect(guide).toContain("fixture");
      for (const file of [entry, "checks.mjs"]) await expect(access(path.join(root, "learning-labs/guided", id, file))).resolves.toBeUndefined();
    }
  });

  it("teaches the crash window, approval replay boundary and restricted-tool limits", async () => {
    const guide = await read("content/workshops/guided-activity-agent-runtime.mdx");
    for (const term of ["crash-after-effect", "종료 코드 70", "effect-reused", "APPROVAL_INVALID", "TIMEOUT", "CANCELLED", "심볼릭 링크", "EFFECT_CONFLICT", "OS sandbox", "단일 실행자", "별도 프로세스"]) expect(guide).toContain(term);
    const tests = await read("learning-labs/guided/agent-runtime/checks.mjs");
    expect(tests).toContain("spawnSync");
    expect(tests).toContain("pids.size, 2");
  });

  it("connects versioned release criteria to observed regression, rollback and a worked/blank data-risk card", async () => {
    const guide = await read("content/workshops/guided-activity-ai-release-lifecycle.mdx");
    for (const term of ["RELEASE_BLOCKED", "EVAL_REQUIRED_OR_STALE", "release-eval-v2", "synthetic-online-replay", "fingerprint", "## 데이터 정책·시스템 위험 카드", "라이선스", "보존", "삭제", "빈 양식", "실제 모델", "실제 서비스 성능으로 복사하지"]) expect(guide).toContain(term);
    expect(await read("content/workshops/guided-activity-applied-ai.mdx")).toContain("/learning/workshops/guided-activity-ai-release-lifecycle");
    expect(await read("content/workshops/guided-activity-ax-workflow.mdx")).toContain("/learning/workshops/guided-activity-agent-runtime");
  });
});
