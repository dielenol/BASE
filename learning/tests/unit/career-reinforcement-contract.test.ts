import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { compile, run } from "@mdx-js/mdx";
import * as runtime from "react/jsx-runtime";
import remarkGfm from "remark-gfm";
import { describe, expect, it } from "vitest";

import { careerStoryPrompts } from "@learning/lib/career/story-prompts";
import { workshopMetaSchema } from "@learning/lib/workshops/validation";

const read = (filename: string) =>
  readFileSync(path.join(process.cwd(), "content", filename), "utf8");
const workshop = (slug: string) => read(`workshops/${slug}.mdx`);
const companyPack = "guided-activity-company-interview-pack";
const reinforced = [
  "guided-activity-experience-vault",
  "guided-activity-resume-portfolio",
  "guided-activity-application-loop",
  "guided-activity-measurable-ai-feature",
  companyPack,
];

describe("career reinforcement teaching contracts", () => {
  it("makes all five behavioral categories available without fabricating missing experience", () => {
    for (const suffix of [
      "ownership",
      "conflict-resolution",
      "failure-recovery",
      "ambiguity-prioritization",
      "mentoring-influence",
    ]) {
      const prompt = careerStoryPrompts.find(
        (entry) => entry.id === `career-prompt-${suffix}`,
      );
      expect(prompt, suffix).toBeDefined();
      expect(prompt?.unitId).toBe("career-unit-evidence-bank");
      expect(prompt?.evidenceHints.some((hint) => hint.includes("경험 없음")))
        .toBe(true);
    }
    const vault = workshop("guided-activity-experience-vault");
    expect(vault).toContain("다섯 범주의 점검이 끝났다는 뜻과 다섯 역량을 검증했다는 뜻은 다르다");
    expect(vault).toContain("공백 이유 / 다음 탐색 또는 연습 / 예정일 / 남길 결과물");
  });

  it.each(reinforced)("compiles %s and keeps its metadata identity", async (slug) => {
    const compiled = await compile(workshop(slug), {
      outputFormat: "function-body",
      remarkPlugins: [remarkGfm],
    });
    const compiledModule = await run(String(compiled), runtime);
    expect(workshopMetaSchema.parse(compiledModule.metadata).id).toBe(slug);
  });

  it("does not strand learners on missing workshop links", () => {
    for (const slug of reinforced) {
      for (const [, destination] of workshop(slug).matchAll(
        /\]\(\/learning\/workshops\/([a-z0-9-]+)(?:#[^)]*)?\)/g,
      )) {
        expect(
          existsSync(path.join(process.cwd(), "content/workshops", `${destination}.mdx`)),
          `${slug} → ${destination}`,
        ).toBe(true);
      }
    }
  });

  it("teaches company-specific and HR preparation with example, blank form and retry", () => {
    const source = workshop(companyPack);
    for (const topic of [
      "이직 사유 60초", "지원 동기 60초", "전형 순서·시간·형태·언어",
      "제품·사업", "보상 구성 확인", "입사 시점·조정 조건", "역질문 3개",
      "## 완성 예시", "## 직접 작성할 빈 양식", "1차 점검 / 수정할 문장과 이유",
      "Target-B에서도 1~10단계", "자가 점검을 외부 평가로 표시하지 않는다",
      "## 공식 자료 읽기 가이드",
    ]) expect(source, topic).toContain(topic);
    expect(source).toContain("회사명, 동료·추천인 식별정보, 연락처, 비공개 코드, 원문 JD·오퍼·보상 수치는 저장하지 말고");
  });

  it("connects AX proof to applications without requiring an AI product for every FE role", () => {
    for (const slug of [
      "guided-activity-resume-portfolio",
      "guided-activity-application-loop",
      "guided-activity-measurable-ai-feature",
    ]) {
      const source = workshop(slug);
      expect(source, slug).toContain("비해당");
      expect(source, slug).toContain("미실행");
      expect(source, slug).toContain("90초");
    }
    const resume = workshop("guided-activity-resume-portfolio");
    expect(resume).toContain("이력서 문장 / 포트폴리오 검증 단락 / 90초 답변");
    expect(resume).toContain("mock·실제 모델·운영의 구분");
    expect(workshop("guided-activity-application-loop"))
      .toContain(`/learning/workshops/${companyPack}`);
  });
});
