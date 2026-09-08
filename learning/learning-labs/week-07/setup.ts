import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  symlink,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defaultWorkshopUrl } from "./database-url";

const learningRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const applicationRoot = path.resolve(learningRoot, "..");
const stage = process.argv[2] ?? "07";
if (!["06", "07", "08"].includes(stage))
  throw new Error(
    "사용법: pnpm exec tsx learning-labs/week-07/setup.ts 06|07|08",
  );
const destination = await mkdtemp(path.join(os.tmpdir(), `ax-week${stage}-`));
await cp(path.join(learningRoot, "learning-labs/week-07/template"), destination, {
  recursive: true,
});
await mkdir(path.join(destination, "components"), { recursive: true });
for (const file of ["dashboard.ts", "dashboard-ui.tsx"]) {
  await cp(
    path.join(learningRoot, "learning-labs/week-06", file),
    path.join(destination, "components", file),
  );
}
await cp(
  path.join(learningRoot, "learning-labs/week-07/database-url.ts"),
  path.join(destination, "lib/database-url.ts"),
);
if (stage === "08") {
  await cp(
    path.join(learningRoot, "learning-labs/week-08/template"),
    destination,
    { recursive: true },
  );
  await cp(
    path.join(learningRoot, "learning-labs/week-08/owner-policy.ts"),
    path.join(destination, "lib/owner-policy.ts"),
  );
}
const rootPackage = JSON.parse(
  await readFile(path.join(applicationRoot, "package.json"), "utf8"),
);
const dependencies = {
  "@mdx-js/loader": rootPackage.dependencies["@mdx-js/loader"],
  "@mdx-js/react": rootPackage.dependencies["@mdx-js/react"],
  "@next/mdx": rootPackage.dependencies["@next/mdx"],
  next: rootPackage.dependencies.next,
  postgres: rootPackage.dependencies.postgres,
  react: rootPackage.dependencies.react,
  "react-dom": rootPackage.dependencies["react-dom"],
  zod: rootPackage.dependencies.zod,
  ...(stage === "08" ? { "@clerk/nextjs": "^7.7.1" } : {}),
};
const devDependencies = {
  "@types/mdx": rootPackage.devDependencies["@types/mdx"],
  "@types/node": rootPackage.devDependencies["@types/node"],
  "@types/react": rootPackage.devDependencies["@types/react"],
  "@types/react-dom": rootPackage.devDependencies["@types/react-dom"],
  typescript: rootPackage.devDependencies.typescript,
};
await writeFile(
  path.join(destination, "package.json"),
  JSON.stringify(
    {
      name: `ax-week${stage}-workshop`,
      private: true,
      type: "module",
      scripts: {
        dev: "next dev --webpack --hostname 127.0.0.1 --port 3217",
        build: "next build --webpack",
        typecheck: "tsc --noEmit",
      },
      dependencies,
      devDependencies,
    },
    null,
    2,
  ),
);
await writeFile(
  path.join(destination, "tsconfig.json"),
  JSON.stringify(
    {
      compilerOptions: {
        target: "ES2017",
        lib: ["dom", "dom.iterable", "esnext"],
        strict: true,
        skipLibCheck: true,
        noEmit: true,
        esModuleInterop: true,
        module: "esnext",
        moduleResolution: "bundler",
        resolveJsonModule: true,
        isolatedModules: true,
        jsx: "react-jsx",
        plugins: [{ name: "next" }],
      },
      include: [
        "**/*.ts",
        "**/*.tsx",
        ".next/types/**/*.ts",
        ".next/dev/types/**/*.ts",
      ],
      exclude: ["node_modules"],
    },
    null,
    2,
  ),
);
if (stage !== "08") {
  await symlink(
    path.join(applicationRoot, "node_modules"),
    path.join(destination, "node_modules"),
    "dir",
  );
}
await writeFile(
  path.join(destination, ".env.local"),
  `WORKSHOP_DATABASE_URL=${defaultWorkshopUrl}\nWORKSHOP_MODE=local-single-user\n${stage === "08" ? "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=\nCLERK_SECRET_KEY=\nWORKSHOP_OWNER_USER_ID=\nNEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in\n" : ""}`,
);
await writeFile(
  path.join(destination, ".gitignore"),
  "node_modules/\n.next/\n.env*\n",
);
console.log(
  `연습 폴더: ${destination}\n편집기에서 이 폴더를 여세요.${stage === "08" ? `\n의존성 설치: pnpm --dir '${destination}' install\n(이 독립 연습 폴더에만 Clerk를 설치하며 Life OS 의존성은 바꾸지 않습니다.)` : ""}\n실행: pnpm --dir '${destination}' dev\n타입 검사: pnpm --dir '${destination}' typecheck\n앱 주소: http://127.0.0.1:3217/${stage === "06" ? "dashboard" : ""}\n이 도구는 원본 서비스 파일, 설정, DB를 바꾸지 않습니다.`,
);
