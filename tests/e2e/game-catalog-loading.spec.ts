import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

const workspaces = [
  { key: "limbus-company", name: "림버스 컴퍼니", catalogField: "choiceEvents" },
  { key: "wuthering-waves", name: "명조", catalogField: "resourceVersion" },
  { key: "arknights", name: "명일방주", catalogField: "recruitmentTags" },
];

for (const { key, name, catalogField } of workspaces) {
  test(`server renders ${key} without serializing its static catalog`, async ({ page }) => {
    const response = await page.goto(`/games/workspaces/${key}`);
    expect(response?.ok()).toBe(true);
    const html = await response!.text();
    expect(new RegExp(`<h1[^>]*>${name}</h1>`).test(html), "server-rendered workspace heading").toBe(true);
    expect(html.includes(catalogField), `serialized catalog field ${catalogField}`).toBe(false);
    await expect(page.getByRole("heading", { name, exact: true, level: 1 })).toBeVisible();
  });
}
