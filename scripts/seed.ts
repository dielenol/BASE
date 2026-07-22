import { sql } from "drizzle-orm";

import { getDb, getPool } from "../src/db/client";
import { areas, documents, games, sideProjects, users } from "../src/db/schema";
import { EMPTY_KNOWLEDGE_BODY } from "../src/modules/knowledge/domain";

const email = (process.env.ALLOWED_GOOGLE_EMAIL ?? process.env.AUTH_DEV_EMAIL)?.toLowerCase();
if (!email) throw new Error("ALLOWED_GOOGLE_EMAIL or AUTH_DEV_EMAIL is required.");
const db = getDb();
await db.insert(users).values({ email, timeZone: process.env.APP_TIME_ZONE ?? "Asia/Seoul" }).onConflictDoNothing();
const [user] = await db.select().from(users).where(sql`lower(${users.email}) = ${email}`).limit(1);
if (!user) throw new Error("Unable to create seed user.");

const defaultAreas = [
  { name: "개인", color: "#7c3aed", position: 0 },
  { name: "업무", color: "#2563eb", position: 1 },
  { name: "재정", color: "#059669", position: 2 },
  { name: "게임", color: "#d97706", position: 3 },
];
for (const area of defaultAreas) {
  await db.insert(areas).values({ userId: user.id, ...area }).onConflictDoNothing();
}

for (const game of [
  { name: "PALWORLD", slug: "palworld" },
  { name: "Limbus Company", slug: "limbus-company" },
]) {
  await db.insert(games).values({ userId: user.id, ...game }).onConflictDoNothing();
  const [savedGame] = await db
    .select()
    .from(games)
    .where(sql`${games.userId} = ${user.id} and ${games.slug} = ${game.slug}`)
    .limit(1);
  if (savedGame) {
    await db
      .insert(documents)
      .values({
        userId: user.id,
        gameId: savedGame.id,
        title: savedGame.name,
        slug: `${savedGame.slug}-home-${savedGame.id.slice(0, 8)}`,
        isHome: true,
        status: "published",
        body: EMPTY_KNOWLEDGE_BODY,
        plainText: "",
      })
      .onConflictDoNothing();
  }
}

for (const project of [
  { name: "Household Ledger", slug: "household-ledger", kind: "catalog", isLocalOnly: false },
  { name: "Toolbox", slug: "toolbox", kind: "local-service", isLocalOnly: true, url: "http://127.0.0.1:8000" },
]) {
  await db.insert(sideProjects).values({ userId: user.id, ...project }).onConflictDoNothing();
}

console.log(JSON.stringify({ seeded: true, areas: defaultAreas.length, games: 2, sideProjects: 2 }));
await getPool().end();
