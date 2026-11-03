import { describe, expect, it } from "vitest";

import { usesHeaderActions } from "./shell-actions";

describe("header actions for reading surfaces", () => {
  it.each(["/games/workspaces/arknights", "/learning/languages", "/learning/languages/english", "/learning/languages/japanese/24"])("keeps shortcuts clear of %s", (pathname) => {
    expect(usesHeaderActions(pathname)).toBe(true);
  });

  it.each(["/today", "/learning", "/learning/languages-other", "/games/workspaces/arknights/settings"])("preserves the existing layout on %s", (pathname) => {
    expect(usesHeaderActions(pathname)).toBe(false);
  });
});
