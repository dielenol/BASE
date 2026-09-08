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
