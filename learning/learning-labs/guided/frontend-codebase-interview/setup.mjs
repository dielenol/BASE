import { cp, mkdir, mkdtemp, readFile, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const labRoot = path.dirname(fileURLToPath(import.meta.url));
const applicationRoot = path.resolve(labRoot, "../../../..");

export async function createPracticeWorkspace({ reference = false } = {}) {
  const destination = await mkdtemp(path.join(os.tmpdir(), "life-os-fe-interview-"));
  await cp(path.join(labRoot, "template"), destination, { recursive: true });
  await cp(path.join(labRoot, "browser-check.mjs"), path.join(destination, "browser-check.mjs"));
  // Reuse actual Life OS UI controls while preserving independent editable copies.
  await mkdir(path.join(destination, "shared/components/ui"), { recursive: true });
  await mkdir(path.join(destination, "shared/lib"), { recursive: true });
  for (const file of ["button.tsx", "input.tsx", "label.tsx"]) {
    await cp(path.join(applicationRoot, "src/components/ui", file), path.join(destination, "shared/components/ui", file));
  }
  await cp(path.join(applicationRoot, "src/lib/utils.ts"), path.join(destination, "shared/lib/utils.ts"));
  if (reference) {
    await cp(path.join(labRoot, "reference/lib/search-controller.ts"), path.join(destination, "lib/search-controller.ts"));
  }
  const rootPackage = JSON.parse(await readFile(path.join(applicationRoot, "package.json"), "utf8"));
  const dependencyNames = ["next", "react", "react-dom", "class-variance-authority", "radix-ui", "clsx", "tailwind-merge"];
  const devNames = ["tsx", "typescript", "@types/node", "@types/react", "@types/react-dom", "@playwright/test", "@axe-core/playwright"];
  await writeFile(path.join(destination, "package.json"), JSON.stringify({
    name: "frontend-codebase-interview-practice",
    private: true,
    type: "module",
    scripts: {
      dev: "next dev --webpack --hostname 127.0.0.1 --port 0",
      typecheck: "tsc --noEmit",
      "test:practice": "node --import tsx --test practice.mjs",
      "test:browser": "node browser-check.mjs",
    },
    dependencies: Object.fromEntries(dependencyNames.map((name) => [name, rootPackage.dependencies[name]])),
    devDependencies: Object.fromEntries(devNames.map((name) => [name, rootPackage.devDependencies[name]])),
  }, null, 2));
  await writeFile(path.join(destination, "tsconfig.json"), JSON.stringify({
    compilerOptions: {
      target: "ES2022", lib: ["dom", "dom.iterable", "esnext"], strict: true,
      skipLibCheck: true, noEmit: true, esModuleInterop: true, module: "esnext",
      moduleResolution: "bundler", isolatedModules: true, jsx: "react-jsx",
      plugins: [{ name: "next" }], paths: { "@/*": ["./shared/*"] },
    },
    include: ["**/*.ts", "**/*.tsx", ".next/types/**/*.ts", ".next/dev/types/**/*.ts"],
    exclude: ["node_modules"],
  }, null, 2));
  await symlink(path.join(applicationRoot, "node_modules"), path.join(destination, "node_modules"), "dir");
  await writeFile(path.join(destination, ".gitignore"), "node_modules/\n.next/\n.env*\n");
  return destination;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const destination = await createPracticeWorkspace();
  console.log(`개인 연습 폴더: ${destination}\n편집기에서 위 폴더를 여세요.\n실행: pnpm --dir '${destination}' dev\n시작 코드 검사 (처음에는 의도적으로 4개 실패): pnpm --dir '${destination}' test:practice\n타입 검사: pnpm --dir '${destination}' typecheck\n브라우저 검사: pnpm --dir '${destination}' test:browser\n추가 요구 A: pnpm --dir '${destination}' test:browser -- card-a\n추가 요구 B: pnpm --dir '${destination}' test:browser -- card-b\n화면 주소는 dev 출력의 Local 줄에 표시됩니다. Ctrl+C로 자신의 서버를 종료하세요.\n원본 코드·DB·계정 데이터는 변경하지 않았습니다.`);
}
