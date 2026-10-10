import { randomUUID } from "node:crypto";

import { expect, test } from "@playwright/test";
import { Client } from "pg";

const PIXEL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);

test("uploads, persists, displays, and removes a game page image icon", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop-chromium",
    "The page icon persistence flow is viewport-independent",
  );

  const gameName = `PAGE ICON ${Date.now().toString(36)}`;
  const creation = await page.request.post("/api/v1/knowledge/games", {
    data: { name: gameName, icon: "🎮" },
  });
  expect(creation.status()).toBe(201);
  const { game } = await creation.json() as {
    game: { id: string; userId: string; homeDocumentId: string };
  };
  const assetId = randomUUID();
  await insertPageIconAsset(game.userId, assetId);

  await page.route("**/api/v1/knowledge/assets", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({
        asset: {
          id: assetId,
          name: "page-icon.png",
          contentType: "image/png",
          size: PIXEL_PNG.byteLength,
          url: `/api/v1/knowledge/assets/${assetId}`,
        },
      }),
    });
  });
  await page.route(`**/api/v1/knowledge/assets/${assetId}`, async (route) => {
    if (route.request().method() === "DELETE") {
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ asset: { id: assetId } }),
      });
      return;
    }
    await route.fulfill({ status: 200, contentType: "image/png", body: PIXEL_PNG });
  });

  try {
    await page.goto(`/games/${game.id}`);
    await page.getByRole("button", { name: "페이지 아이콘 선택" }).click();
    await expect(page.getByLabel("페이지 아이콘 이미지 선택")).toBeHidden();
    const saved = page.waitForResponse((response) =>
      response.request().method() === "PATCH"
      && response.url().includes(`/api/v1/knowledge/documents/${game.homeDocumentId}`),
    );
    await page.getByLabel("페이지 아이콘 이미지 선택").setInputFiles({
      name: "page-icon.png",
      mimeType: "image/png",
      buffer: PIXEL_PNG,
    });
    expect((await saved).status()).toBe(200);

    const iconSelector = `img[src="/api/v1/knowledge/assets/${assetId}"]`;
    const pickerIcon = page
      .getByRole("button", { name: "페이지 아이콘 선택" })
      .locator(iconSelector);
    const treeIcon = page
      .getByRole("navigation", { name: `${gameName} 페이지` })
      .locator(iconSelector);
    await expect(pickerIcon).toBeVisible();
    await expect(pickerIcon).toHaveCSS("object-fit", "contain");
    await expect(treeIcon).toBeVisible();
    await expect(treeIcon).toHaveCSS("object-fit", "contain");
    expect(await readIconAssetIds(game.id, game.homeDocumentId)).toEqual({
      game: assetId,
      document: assetId,
    });

    await page.reload();
    await expect(
      page.getByRole("button", { name: "페이지 아이콘 선택" }).locator(iconSelector),
    ).toBeVisible();
    await page.goto("/games/notebooks");
    const cardIcons = page
      .locator('[data-slot="card"]', { hasText: gameName })
      .locator(iconSelector);
    await expect(cardIcons).toHaveCount(2);
    await expect(cardIcons.first()).toHaveCSS("object-fit", "contain");
    await expect(cardIcons.last()).toHaveCSS("object-fit", "contain");

    await page.goto(`/games/${game.id}`);
    await page.getByRole("button", { name: "페이지 아이콘 선택" }).click();
    const removed = page.waitForResponse((response) =>
      response.request().method() === "PATCH"
      && response.url().includes(`/api/v1/knowledge/documents/${game.homeDocumentId}`),
    );
    await page.getByRole("button", { name: "커스텀 이미지 제거" }).click();
    expect((await removed).status()).toBe(200);
    await expect(
      page.getByRole("button", { name: "페이지 아이콘 선택" }).locator("img"),
    ).toHaveCount(0);
    expect(await readIconAssetIds(game.id, game.homeDocumentId)).toEqual({
      game: null,
      document: null,
    });
  } finally {
    await deletePageIconFixture(game.id, assetId);
  }
});

async function insertPageIconAsset(userId: string, assetId: string) {
  const client = createTestClient();
  await client.connect();
  try {
    await client.query(
      `insert into blob_assets
        (id, user_id, pathname, content_type, size, download_url)
       values ($1, $2, $3, 'image/png', $4, $5)`,
      [
        assetId,
        userId,
        `knowledge/${userId}/${assetId}/page-icon.png`,
        PIXEL_PNG.byteLength,
        "https://example.invalid/page-icon",
      ],
    );
  } finally {
    await client.end();
  }
}

async function readIconAssetIds(gameId: string, documentId: string) {
  const client = createTestClient();
  await client.connect();
  try {
    const [gameResult, documentResult] = await Promise.all([
      client.query<{ icon_asset_id: string | null }>(
        "select icon_asset_id from games where id = $1",
        [gameId],
      ),
      client.query<{ icon_asset_id: string | null }>(
        "select icon_asset_id from documents where id = $1",
        [documentId],
      ),
    ]);
    return {
      game: gameResult.rows[0]?.icon_asset_id ?? null,
      document: documentResult.rows[0]?.icon_asset_id ?? null,
    };
  } finally {
    await client.end();
  }
}

async function deletePageIconFixture(gameId: string, assetId: string) {
  const client = createTestClient();
  await client.connect();
  try {
    await client.query("delete from documents where game_id = $1", [gameId]);
    await client.query("delete from games where id = $1", [gameId]);
    await client.query("delete from blob_assets where id = $1", [assetId]);
  } finally {
    await client.end();
  }
}

function createTestClient() {
  const connectionString = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!connectionString || !new URL(connectionString).pathname.match(/_(test|e2e)$/)) {
    throw new Error("A dedicated E2E database is required.");
  }
  return new Client({ connectionString });
}
