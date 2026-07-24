import { randomUUID } from "node:crypto";

import { expect, test } from "@playwright/test";
import { Client } from "pg";

test("inserts and reloads a registered custom emoji from the colon menu", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop-chromium",
    "The editor persistence flow is viewport-independent",
  );

  const name = `e2e_${Date.now().toString(36)}`;
  const creation = await page.request.post("/api/v1/knowledge/documents", {
    data: { title: `커스텀 이모지 ${name}` },
  });
  expect(creation.status()).toBe(201);
  const { document } = await creation.json() as {
    document: { id: string; userId: string };
  };
  const assetId = randomUUID();
  const emojiId = await insertCustomEmojiFixture(document.userId, assetId, name);

  await page.route(`**/api/v1/knowledge/assets/${assetId}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "image/png",
      body: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
        "base64",
      ),
    });
  });

  try {
    await page.goto(`/knowledge/pages/${document.id}`);
    const editor = page.getByTestId("knowledge-block-editor");
    await editor.locator("[contenteditable=true]").click();
    await page.keyboard.type(`:${name.slice(0, 2)}`);

    const pickerEmoji = page.getByRole("img", { name: `:${name}:` });
    await expect(pickerEmoji).toBeVisible();
    const saved = page.waitForResponse((response) =>
      response.request().method() === "PATCH"
      && response.url().includes(`/api/v1/knowledge/documents/${document.id}`),
    );
    await pickerEmoji.click();
    expect((await saved).status()).toBe(200);
    await expect(editor.getByRole("img", { name: `:${name}:` })).toBeVisible();

    await page.reload();
    await expect(
      page.getByTestId("knowledge-block-editor").getByRole("img", {
        name: `:${name}:`,
      }),
    ).toBeVisible();
    expect(await documentContainsCustomEmoji(document.id, name, assetId)).toBe(true);
  } finally {
    await deleteCustomEmojiFixture(document.id, emojiId, assetId);
  }
});

async function insertCustomEmojiFixture(
  userId: string,
  assetId: string,
  name: string,
) {
  const client = createTestClient();
  await client.connect();
  try {
    await client.query(
      `insert into blob_assets
        (id, user_id, pathname, content_type, size, download_url)
       values ($1, $2, $3, 'image/png', 68, $4)`,
      [
        assetId,
        userId,
        `knowledge/${userId}/${assetId}/custom-emoji.png`,
        "https://example.invalid/custom-emoji",
      ],
    );
    const result = await client.query<{ id: string }>(
      `insert into custom_emojis (user_id, name, asset_id)
       values ($1, $2, $3)
       returning id`,
      [userId, name, assetId],
    );
    return result.rows[0].id;
  } finally {
    await client.end();
  }
}

async function documentContainsCustomEmoji(
  documentId: string,
  name: string,
  assetId: string,
) {
  const client = createTestClient();
  await client.connect();
  try {
    const result = await client.query<{ body: unknown }>(
      "select body from documents where id = $1",
      [documentId],
    );
    const serialized = JSON.stringify(result.rows[0]?.body);
    return serialized.includes(`"type":"customEmoji"`)
      && serialized.includes(`"name":"${name}"`)
      && serialized.includes(`"assetId":"${assetId}"`);
  } finally {
    await client.end();
  }
}

async function deleteCustomEmojiFixture(
  documentId: string,
  emojiId: string,
  assetId: string,
) {
  const client = createTestClient();
  await client.connect();
  try {
    await client.query("delete from documents where id = $1", [documentId]);
    await client.query("delete from custom_emojis where id = $1", [emojiId]);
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
