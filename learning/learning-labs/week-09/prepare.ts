import { cp, mkdtemp, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
const repository = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const destination = await mkdtemp(path.join(os.tmpdir(), "ax-week09-"));
await cp(
  path.join(repository, "learning-labs/week-09/schema.ts"),
  path.join(destination, "schema.ts"),
);
await cp(
  path.join(repository, "learning-labs/week-07/database-url.ts"),
  path.join(destination, "database-url.ts"),
);
await symlink(
  path.join(repository, "../node_modules"),
  path.join(destination, "node_modules"),
  "dir",
);
await writeFile(
  path.join(destination, "package.json"),
  JSON.stringify(
    {
      private: true,
      type: "module",
      scripts: {
        generate: "drizzle-kit generate --config drizzle.config.ts",
        migrate: "drizzle-kit migrate --config drizzle.config.ts",
      },
    },
    null,
    2,
  ),
);
await writeFile(
  path.join(destination, "drizzle.config.ts"),
  `import { defineConfig } from "drizzle-kit";
import { defaultWorkshopUrl, workshopDatabaseUrl } from "./database-url";
export default defineConfig({ dialect:"postgresql", schema:"./schema.ts", out:"./migrations", dbCredentials:{ url:workshopDatabaseUrl(process.env.WORKSHOP_DATABASE_URL ?? defaultWorkshopUrl+"_migrations") }, strict:true });
`,
);
console.log(
  `연습 폴더: ${destination}\n생성: pnpm --dir '${destination}' generate\n적용: pnpm --dir '${destination}' migrate\n처음 migrations 폴더는 없습니다. generate 후 직접 생성된 SQL을 읽으세요.`,
);
