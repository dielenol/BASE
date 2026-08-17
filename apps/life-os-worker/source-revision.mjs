import { createHash } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const inputs = [
  ".dockerignore",
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "packages/db-schema/package.json",
  "packages/db-schema/src",
  "packages/db-schema/tsconfig.json",
  "packages/db-schema/tsconfig.build.json",
  "packages/notification-core/package.json",
  "packages/notification-core/src",
  "packages/notification-core/tsconfig.json",
  "packages/notification-core/tsconfig.build.json",
  "apps/life-os-worker/Dockerfile",
  "apps/life-os-worker/package.json",
  "apps/life-os-worker/source-revision.mjs",
  "apps/life-os-worker/src",
  "apps/life-os-worker/tsconfig.json",
];

async function collectFiles(path) {
  const absolutePath = resolve(repositoryRoot, path);
  const metadata = await stat(absolutePath);
  if (metadata.isFile()) return [path];

  const entries = await readdir(absolutePath, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => collectFiles(`${path}/${entry.name}`)),
  );
  return nested.flat();
}

const files = (await Promise.all(inputs.map(collectFiles))).flat().sort();
const hash = createHash("sha256");
for (const path of files) {
  const normalizedPath = relative(repositoryRoot, resolve(repositoryRoot, path));
  hash.update(normalizedPath);
  hash.update("\0");
  hash.update(await readFile(resolve(repositoryRoot, path)));
  hash.update("\0");
}

process.stdout.write(hash.digest("hex"));
