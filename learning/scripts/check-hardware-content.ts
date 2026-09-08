import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pathToFileURL } from "node:url";

import { compile, run } from "@mdx-js/mdx";
import * as runtime from "react/jsx-runtime";
import remarkGfm from "remark-gfm";

import { hardwareGlossaryEntries } from "../src/lib/hardware/glossary";
import { hardwareUnitMetaSchema } from "../src/lib/hardware/schemas";

const requiredHeadings = [
  /^## 이 단원이 푸는 문제$/m,
  /^## 개념 요약$/m,
  /^## 따라 하기[:：]/m,
  /^## 진단 연습[:：]/m,
  /^## 흔한 오해$/m,
  /^## 독립 실습[:：]/m,
  /^## 공식 자료 읽기 가이드$/m,
];

async function main() {
  const learningRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const directory = path.join(learningRoot, "content", "hardware");
  const fileNames = (await readdir(directory))
    .filter((name) => name.endsWith(".mdx"))
    .toSorted();
  const knownTerms = new Set(hardwareGlossaryEntries.map((entry) => entry.id));
  const problems: string[] = [];

  for (const fileName of fileNames) {
    const filePath = path.join(directory, fileName);
    const source = await readFile(filePath, "utf8");
    const report = (message: string) =>
      problems.push(`${fileName}: ${message}`);

    try {
      const compiled = await compile(source, {
        outputFormat: "function-body",
        remarkPlugins: [remarkGfm],
      });
      const contentModule = await run(String(compiled), {
        ...runtime,
        baseUrl: pathToFileURL(filePath),
      });
      hardwareUnitMetaSchema.parse(contentModule.metadata);
    } catch (error) {
      report(`컴파일 실패 — ${(error as Error).message.split("\n")[0]}`);
      continue;
    }

    for (const pattern of requiredHeadings) {
      if (!pattern.test(source)) report(`누락된 제목 ${pattern}`);
    }

    const counts = {
      legend: source.match(/<ActivityLegend \/>/g)?.length ?? 0,
      guided: source.match(/kind="guided"/g)?.length ?? 0,
      diagnostic: source.match(/kind="diagnostic"/g)?.length ?? 0,
      independent: source.match(/kind="independent"/g)?.length ?? 0,
      checklist: source.match(/<PracticeChecklist/g)?.length ?? 0,
      reveal: source.match(/<PracticeReveal/g)?.length ?? 0,
    };
    for (const [name, expected] of [
      ["legend", 1],
      ["guided", 1],
      ["diagnostic", 1],
      ["independent", 1],
      ["checklist", 1],
      ["reveal", 2],
    ] as const) {
      if (counts[name] !== expected) {
        report(`${name} ${counts[name]}개 (기대 ${expected}개)`);
      }
    }

    const declared = [
      ...(source
        .match(/\n {2}glossaryIds: \[[\s\S]*?\n {2}\],/)?.[0]
        .matchAll(/"([a-z0-9-]+)"/g) ?? []),
    ].map((match) => match[1]!);
    const taught = new Set(
      [...source.matchAll(/<GlossaryTerm id="([a-z0-9-]+)"/g)].map(
        (match) => match[1]!,
      ),
    );
    const untaught = declared.filter((id) => !taught.has(id));
    if (untaught.length) report(`본문에 없는 용어 ${untaught.join(", ")}`);
    const undeclared = [...taught].filter((id) => !declared.includes(id));
    if (undeclared.length) {
      report(`glossaryIds에 선언되지 않은 본문 용어 ${undeclared.join(", ")}`);
    }
    const unknown = [...taught].filter((id) => !knownTerms.has(id));
    if (unknown.length) report(`용어집에 없는 용어 ${unknown.join(", ")}`);

    const resources =
      source.match(/\n {2}resources: \[[\s\S]*?\n {2}\],/)?.[0].match(/\burl:/g)
        ?.length ?? 0;
    const guide = source.split("## 공식 자료 읽기 가이드")[1] ?? "";
    const pointers = guide.match(/^\d+\. /gm)?.length ?? 0;
    if (pointers !== resources) {
      report(`읽기 가이드 ${pointers}개 / resources ${resources}개`);
    }

    const submissions = (
      source.split("### 제출물")[1]?.split("###")[0] ?? ""
    ).match(/^\d+\. /gm)?.length;
    const items =
      source.split("<PracticeChecklist")[1]?.split("]}")[0]?.match(/^\s+"/gm)
        ?.length ?? 0;
    if (submissions && items && submissions !== items) {
      report(`제출물 ${submissions}개 / 자가 점검 ${items}개`);
    }
  }

  if (problems.length) {
    console.error(problems.map((problem) => `- ${problem}`).join("\n"));
    throw new Error(`하드웨어 콘텐츠 문제 ${problems.length}건`);
  }
  console.log(
    `hardware content ok: ${fileNames.length} units, ${hardwareGlossaryEntries.length} terms`,
  );
}

void main();
