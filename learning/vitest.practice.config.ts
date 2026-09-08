import { defineConfig, mergeConfig } from "vitest/config";

import base from "./vitest.config";

// 학습자 TODO는 기본 CI가 아니라 이 명시적 명령에서만 검사한다.
export default mergeConfig(
  base,
  defineConfig({
    test: { include: ["learning-labs/coding/**/solution.practice.ts"] },
  }),
);
