import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const applicationRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);
const read = (filename: string) =>
  readFileSync(path.join(applicationRoot, filename), "utf8");

describe("workshop instructions inside Life OS", () => {
  it("resolves Week 12 shell files and package scripts from the announced root", () => {
    const { scripts } = JSON.parse(read("package.json")) as {
      scripts: Record<string, string>;
    };
    for (const filename of [
      "learning/content/workshops/week-12.mdx",
      "learning/content/curriculum/week-12-02-cicd-observability.mdx",
    ]) {
      const content = read(filename);
      expect(content, filename).toContain("Life OS 루트");
      const blocks = [...content.matchAll(/```bash\n([\s\S]*?)```/g)]
        .map((match) => match[1]).join("\n");
      const fileCommands = [...blocks.matchAll(/^(?:node (?:--test )?|cat )([^\s]+)$/gm)];
      expect(fileCommands.length).toBeGreaterThan(0);
      for (const [, target] of fileCommands) {
        expect(existsSync(path.join(applicationRoot, target)), `${filename}: ${target}`).toBe(true);
      }
      for (const [, script] of blocks.matchAll(/^pnpm ([\w:-]+)$/gm)) {
        expect(scripts[script], `${filename}: pnpm ${script}`).toBeDefined();
      }
    }
  });

  it("points Week 12–13 service API requests at registered public routes", () => {
    const requests: { filename: string; route: string }[] = [];
    // Earlier workshops build separate lab servers with their own /api routes.
    for (const filename of ["week-12.mdx", "week-13.mdx"]) {
      const content = read(`learning/content/workshops/${filename}`);
      for (const [, route] of content.matchAll(/(?:fetch\("|\$DEPLOYMENT_URL)(\/api\/[\w/-]+)/g)) {
        requests.push({ filename, route });
      }
    }
    expect(requests.length).toBeGreaterThan(0);
    for (const { filename, route } of requests) {
      expect(
        existsSync(path.join(applicationRoot, "src/app", route, "route.ts")),
        `${filename}: ${route}`,
      ).toBe(true);
    }
  });
});

it("assembles runnable migration tools and preserves the integrated form when adding auth", async () => {
  const { execFileSync } = await import("node:child_process");
  const { lstatSync, realpathSync, rmSync } = await import("node:fs");
  const learningRoot = path.join(applicationRoot, "learning");
  const folders: string[] = [];
  const run = (...args: string[]) => execFileSync(process.execPath, ["--import", "tsx", ...args], {
    cwd: learningRoot, encoding: "utf8", timeout: 30_000,
  });
  const setup = (script: string, ...args: string[]) => {
    const output = run(script, ...args);
    const folder = output.match(/연습 폴더: (.+)/)?.[1];
    if (!folder) throw new Error(output);
    folders.push(folder);
    return folder;
  };
  try {
    const migration = setup("learning-labs/week-09/prepare.ts");
    expect(realpathSync(path.join(migration, "node_modules"))).toBe(realpathSync(path.join(applicationRoot, "node_modules")));
    const generated = execFileSync("pnpm", ["--dir", migration, "generate"], {
      encoding: "utf8", timeout: 30_000,
    });
    expect(generated).toContain("6 tables");
    expect(existsSync(path.join(migration, "migrations/meta/_journal.json"))).toBe(true);

    const app = setup("learning-labs/week-07/setup.ts", "07");
    const apply = "learning-labs/guided/frontend-integration/apply.ts";
    run(apply, app, "list");
    run(apply, app, "form");
    const protectedFiles = ["app/dashboard/page.tsx", "app/learn/[slug]/page.tsx", "app/learn/[slug]/actions.ts", "app/api/frontend-progress/route.ts"];
    const before = protectedFiles.map((file) => readFileSync(path.join(app, file), "utf8"));
    run(apply, app, "auth");
    expect(protectedFiles.map((file) => readFileSync(path.join(app, file), "utf8"))).toEqual(before);
    expect(readFileSync(path.join(app, "lib/owner.ts"), "utf8")).toContain("@clerk/nextjs/server");
    expect(JSON.parse(readFileSync(path.join(app, "package.json"), "utf8")).dependencies["@clerk/nextjs"]).toBeTruthy();
    expect(existsSync(path.join(app, "node_modules"))).toBe(false);
    expect(lstatSync(path.join(applicationRoot, "node_modules")).isDirectory()).toBe(true);
    // Applying auth again must also work before dependencies have been installed.
    run(apply, app, "auth");
  } finally {
    for (const folder of folders) rmSync(folder, { recursive: true, force: true });
  }
}, 60_000);
