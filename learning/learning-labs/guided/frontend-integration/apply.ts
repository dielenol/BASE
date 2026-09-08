import { cp, readFile, realpath } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const destination = await realpath(process.argv[2] ?? ".");
const stage = process.argv[3];
const temp = await realpath(os.tmpdir());
const pkg = JSON.parse(
  await readFile(path.join(destination, "package.json"), "utf8"),
);
if (
  !destination.startsWith(`${temp}/ax-week07-`) ||
  pkg.name !== "ax-week07-workshop"
)
  throw new Error("setup.ts가 만든 임시 Week07 앱 경로만 허용합니다.");
const stages: Record<string, string[]> = {
  list: [
    "lib/frontend-contract.ts",
    "lib/frontend-database-url.ts",
    "app/page.tsx",
    "lib/frontend-store.ts",
    "lib/lesson-catalog.ts",
    "content/html.mdx",
    "components/lesson-grid.tsx",
    "app/dashboard/page.tsx",
    "app/dashboard/loading.tsx",
    "app/dashboard/error.tsx",
    "app/style.css",
  ],
  form: [
    "components/progress-form.tsx",
    "app/learn/[slug]/page.tsx",
    "app/learn/[slug]/actions.ts",
    "app/api/frontend-progress/route.ts",
  ],
};
if (stage === "auth") {
  await cp(path.join(here, "../../week-08/template"), destination, {
    recursive: true,
  });
  await cp(
    path.join(here, "../../week-08/owner-policy.ts"),
    path.join(destination, "lib/owner-policy.ts"),
  );
  console.log(
    "Week08 인증 파일을 적용했습니다. .env.local에 Week08의 Clerk 개발 키/owner 설정을 입력하고 재시작하세요. 로컬 익명 모드는 더 이상 통하지 않습니다.",
  );
} else {
  if (!stage || !stages[stage])
    throw new Error("사용법: apply.ts <setup의 폴더> list|form|auth");
  for (const file of stages[stage])
    await cp(path.join(here, "template", file), path.join(destination, file), {
      recursive: true,
      force: true,
    });
  console.log(`${stage} 적용 완료: ${stages[stage].join(", ")}`);
}
