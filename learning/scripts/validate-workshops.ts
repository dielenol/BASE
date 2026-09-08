import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pathToFileURL } from "node:url";
import { compile, run } from "@mdx-js/mdx";
import * as runtime from "react/jsx-runtime";
import remarkGfm from "remark-gfm";
import { guidedActivities } from "../src/lib/curricula/competencies";
import { curriculumModules } from "../src/lib/content/catalog";
import { validateWorkshops } from "../src/lib/workshops/validation";

const learningRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const directory = path.join(learningRoot, "content/workshops");
const files = (await readdir(directory)).filter((file) =>
  file.endsWith(".mdx"),
);
const metadata = [];
const registrySource = await readFile(path.join(learningRoot, "src/lib/workshops/registry.ts"), "utf8");
for (const file of files) {
  const filename = path.join(directory, file);
  const source = await readFile(filename, "utf8");
  const compiled = await compile(source, {
    outputFormat: "function-body",
    remarkPlugins: [remarkGfm],
  });
  const contentModule = await run(String(compiled), {
    ...runtime,
    baseUrl: pathToFileURL(filename),
  });
  if (!registrySource.includes(`content/workshops/${file}"`))
    throw new Error(`서비스 registry에 실습 가이드 누락: ${file}`);
  const entry = contentModule.metadata as { id?: string } | undefined;
  if (entry?.id !== path.basename(file, ".mdx"))
    throw new Error(`파일명과 실습 ID 불일치: ${file}`);
  for (const [, destination] of source.matchAll(
    /\]\(\/learning\/workshops\/([a-z0-9-]+)(?:#[^)]*)?\)/g,
  )) {
    if (!files.includes(`${destination}.mdx`))
      throw new Error(`${file}: 없는 실습 링크 ${destination}`);
  }
  metadata.push(contentModule.metadata);
}
validateWorkshops(metadata, [
  ...curriculumModules.map((module) => module.id),
  "coding-practice",
  ...guidedActivities.map((activity) => activity.id),
]);
console.log(
  `실습 가이드 ${metadata.length}개: MDX 컴파일·ID·연결·필수 범위 검사 통과 (설명 품질은 별도 실행·리뷰 필요)`,
);
