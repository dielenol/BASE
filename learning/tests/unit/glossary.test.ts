import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { glossaryEntries, glossaryEntryById } from "@learning/lib/content/glossary";

const curriculumDirectory = path.join(process.cwd(), "content/curriculum");

async function readInlineGlossaryIds() {
  const lessonPaths = (await readdir(curriculumDirectory))
    .filter((fileName) => /^week-\d{2}-\d{2}-.+\.mdx$/.test(fileName))
    .map((fileName) => path.join(curriculumDirectory, fileName));
  const sources = await Promise.all(
    lessonPaths.map((filePath) => readFile(filePath, "utf8")),
  );

  return sources.flatMap((source) =>
    Array.from(
      source.matchAll(/<GlossaryTerm\s+id=["']([^"']+)["']/g),
      (match) => match[1],
    ),
  );
}

describe("curriculum glossary", () => {
  it("uses unique stable ids", () => {
    const ids = glossaryEntries.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(glossaryEntryById.size).toBe(ids.length);
  });

  it("only links to registered related terms", () => {
    for (const entry of glossaryEntries) {
      for (const relatedId of entry.related) {
        expect(
          glossaryEntryById.has(relatedId),
          `${entry.id} references missing glossary term ${relatedId}`,
        ).toBe(true);
      }
    }
  });

  it("keeps every entry useful and source-backed", () => {
    for (const entry of glossaryEntries) {
      expect(entry.definition.length).toBeGreaterThan(20);
      expect(entry.whyItMatters.length).toBeGreaterThan(20);
      expect(entry.lookFor.length).toBeGreaterThan(20);
      expect(entry.sources.length).toBeGreaterThan(0);
      expect(
        entry.sources.every((source) => source.url.startsWith("https://")),
      ).toBe(true);
    }
  });

  it("only references registered terms from curriculum lessons", async () => {
    const inlineIds = await readInlineGlossaryIds();

    expect(inlineIds.length).toBeGreaterThan(0);
    for (const id of inlineIds) {
      expect(
        glossaryEntryById.has(id),
        `curriculum MDX references missing glossary term ${id}`,
      ).toBe(true);
    }
  });

  it("links every glossary entry from a curriculum lesson", async () => {
    const inlineIds = new Set(await readInlineGlossaryIds());

    for (const entry of glossaryEntries) {
      expect(
        inlineIds.has(entry.id),
        `glossary term ${entry.id} is not linked from curriculum MDX`,
      ).toBe(true);
    }
  });
});
