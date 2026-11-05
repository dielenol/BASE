import { getTableName, isTable } from "drizzle-orm";
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import * as schema from "@/db/schema";
import { allTables, cloneTables, excludedTables } from "../../../scripts/lib/clone-table-plan";

const tables = Object.values(schema).filter(isTable) as PgTable[];

describe("database clone table plan", () => {
  it("accounts for every application table exactly once", () => {
    expect([...allTables].sort()).toEqual(tables.map(getTableName).sort());
    const planned = [...cloneTables, ...excludedTables];
    expect(planned).toHaveLength(new Set(planned).size);
    expect(planned.toSorted()).toEqual([...allTables].sort());
  });

  it("clears agent credentials, signed proposals and runtime snapshots instead of cloning them", () => {
    const runtimeTables = tables.filter((table) => getTableName(table).startsWith("agent_"));
    expect(runtimeTables).toHaveLength(8);
    for (const table of runtimeTables) {
      expect(excludedTables).toContain(getTableName(table));
      expect(cloneTables).not.toContain(getTableName(table));
    }
  });

  it("copies all 14 learning tables and places their parents before children", () => {
    const learningTables = tables.filter((table) => getTableName(table).startsWith("learning_"));
    expect(learningTables).toHaveLength(14);
    const ordered: readonly string[] = cloneTables;
    for (const table of learningTables) {
      expect(ordered).toContain(getTableName(table));
      for (const foreignKey of getTableConfig(table).foreignKeys) {
        expect(ordered.indexOf(getTableName(foreignKey.reference().foreignTable))).toBeLessThan(
          ordered.indexOf(getTableName(table)),
        );
      }
    }
  });

  it("copies knowledge favorites and links after their referenced records", () => {
    const ordered: readonly string[] = cloneTables;
    for (const table of [schema.knowledgeFavorites, schema.knowledgeLinks]) {
      const tableIndex = ordered.indexOf(getTableName(table));
      expect(tableIndex).toBeGreaterThan(-1);
      for (const foreignKey of getTableConfig(table).foreignKeys) {
        const parentIndex = ordered.indexOf(getTableName(foreignKey.reference().foreignTable));
        expect(parentIndex).toBeGreaterThan(-1);
        expect(parentIndex).toBeLessThan(tableIndex);
      }
    }
  });

  it("copies the complete durable thinking graph without requiring runtime conversations", () => {
    const ordered: readonly string[] = cloneTables;
    const thinkingTables = tables.filter((table) => getTableName(table).startsWith("thinking_"));
    expect(thinkingTables).toHaveLength(7);
    for (const table of thinkingTables) {
      const child = ordered.indexOf(getTableName(table));
      expect(child).toBeGreaterThan(-1);
      for (const key of getTableConfig(table).foreignKeys) {
        const parent = ordered.indexOf(getTableName(key.reference().foreignTable));
        expect(parent).toBeGreaterThan(-1);
        expect(parent).toBeLessThan(child);
      }
    }
  });

  it("preserves frozen scenario workspaces after their owning user", () => {
    const ordered: readonly string[] = cloneTables;
    const workspace = getTableName(schema.ledgerScenarioWorkspaces);
    expect(ordered).toContain(workspace);
    expect(ordered.indexOf(workspace)).toBeGreaterThan(ordered.indexOf("users"));
    expect(excludedTables).not.toContain(workspace);
  });

  it("copies all career records after their referenced task, event and resume parents", () => {
    const ordered: readonly string[] = cloneTables;
    const careerTables = tables.filter((table) => getTableName(table).startsWith("career_"));
    expect(careerTables).toHaveLength(8);
    for (const table of careerTables) {
      const tableIndex = ordered.indexOf(getTableName(table));
      expect(tableIndex).toBeGreaterThan(-1);
      for (const key of getTableConfig(table).foreignKeys) {
        const parentIndex = ordered.indexOf(getTableName(key.reference().foreignTable));
        expect(parentIndex).toBeGreaterThan(-1);
        expect(parentIndex).toBeLessThan(tableIndex);
      }
    }
  });
});
