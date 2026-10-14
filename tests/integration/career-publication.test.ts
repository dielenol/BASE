import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb, getPool } from "@/db/client";
import { careerAssets, careerCases, careerProfiles, careerPublications, careerResumeVersions, users } from "@/db/schema";
import { getPublicCareer, isPublicCareerAsset, listCareerPublications, publishCareer, revokeCareerPublication } from "@/modules/career/publication";
import type { CareerCaseContent, CareerProfileContent, ResumeContent } from "@/modules/career/types";
import { careerAssetResponse, createCareerAsset } from "@/modules/career/assets";

const storage = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), del: vi.fn() }));
vi.mock("@vercel/blob", () => storage);

let ownerId: string;
let strangerId: string;
const ownerEmail = `career-public-${randomUUID()}@life-os.local`;
const oldAllowedEmail = process.env.ALLOWED_GOOGLE_EMAIL;
const profile: CareerProfileContent = { name: "공개 개발자", headline: "엔지니어", summary: "소개", publicEmail: "public@example.com", links: [], skills: ["SQL"], experiences: [], education: [], targetRole: "private-target", workPreference: "private-work", salaryExpectation: "private-salary", privateNotes: "private-notes" };
const example: CareerCaseContent = { title: "DB 개선", slug: "database", summary: "사례", problem: "문제", role: "역할", constraints: "제약", alternatives: "대안", solution: "해결", outcome: "결과", lessons: "회고", technologies: ["PostgreSQL"], evidenceLinks: [], demoUrl: "", repositoryUrl: "", imageIds: [] };
const resume: ResumeContent = { name: profile.name, headline: profile.headline, summary: profile.summary, publicEmail: profile.publicEmail, links: [], skills: [], experiences: [], education: [], projects: [] };
beforeAll(async () => {
  const rows = await getDb().insert(users).values([{ email: ownerEmail }, { email: `career-stranger-${randomUUID()}@life-os.local` }]).returning();
  ownerId = rows[0].id; strangerId = rows[1].id;
  process.env.ALLOWED_GOOGLE_EMAIL = ownerEmail;
  await getDb().insert(careerProfiles).values({ userId: ownerId, content: profile });
});
afterAll(async () => {
  await getDb().delete(users).where(eq(users.id, ownerId));
  await getDb().delete(users).where(eq(users.id, strangerId));
  if (oldAllowedEmail === undefined) delete process.env.ALLOWED_GOOGLE_EMAIL; else process.env.ALLOWED_GOOGLE_EMAIL = oldAllowedEmail;
  await getPool().end();
});

describe("career publication boundary", () => {
  it("streams uploaded private bytes only for the owner or a current publication, including after case deletion", async () => {
    const bytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aF1cAAAAASUVORK5CYII=", "base64");
    const asset = await createCareerAsset(ownerId, new File([bytes], "evidence.png", { type: "image/png" }));
    expect(storage.put).toHaveBeenCalledWith(`career/${ownerId}/${asset.id}.png`, bytes, expect.objectContaining({ access: "private", addRandomSuffix: false }));
    storage.get.mockImplementation(async () => ({ statusCode: 200, blob: { contentType: "image/png", size: bytes.length }, stream: new Response(bytes).body }));
    expect(Buffer.from(await (await careerAssetResponse(asset.id, ownerId)).arrayBuffer())).toEqual(bytes);
    await expect(careerAssetResponse(asset.id, strangerId)).rejects.toMatchObject({ status: 404 });
    await expect(careerAssetResponse(asset.id)).rejects.toMatchObject({ status: 404 });
    const [entry] = await getDb().insert(careerCases).values({ userId: ownerId, content: { ...example, slug: "asset-stream", imageIds: [asset.id] } }).returning();
    await publishCareer(ownerId, { kind: "portfolio", caseIds: [entry.id] });
    await getDb().delete(careerCases).where(eq(careerCases.id, entry.id));
    const publicResponse = await careerAssetResponse(asset.id);
    expect(publicResponse.headers.get("cache-control")).toContain("no-store");
    expect(Buffer.from(await publicResponse.arrayBuffer())).toEqual(bytes);
    const reads = storage.get.mock.calls.length;
    await revokeCareerPublication(ownerId, "portfolio");
    await expect(careerAssetResponse(asset.id)).rejects.toMatchObject({ status: 404 });
    expect(storage.get).toHaveBeenCalledTimes(reads);
    await getDb().delete(careerPublications).where(eq(careerPublications.userId, ownerId));
  });
  it("rejects another owner's case, version and asset without changing active state", async () => {
    const [entry] = await getDb().insert(careerCases).values({ userId: strangerId, content: example }).returning();
    const [version] = await getDb().insert(careerResumeVersions).values({ userId: strangerId, name: "비공개 버전", content: resume }).returning();
    const [asset] = await getDb().insert(careerAssets).values({ userId: strangerId, pathname: `career/${strangerId}/${randomUUID()}.png`, contentType: "image/png", size: 8, originalName: "private.png" }).returning();
    const [badImages] = await getDb().insert(careerCases).values({ userId: ownerId, content: { ...example, imageIds: [asset.id] } }).returning();
    await expect(publishCareer(ownerId, { kind: "portfolio", caseIds: [entry.id] })).rejects.toMatchObject({ status: 404 });
    await expect(publishCareer(ownerId, { kind: "resume", resumeVersionId: version.id })).rejects.toMatchObject({ status: 404 });
    await expect(publishCareer(ownerId, { kind: "portfolio", caseIds: [badImages.id] })).rejects.toMatchObject({ status: 404 });
    expect(await listCareerPublications(ownerId)).toEqual([]);
    expect(await getPublicCareer("portfolio")).toBeNull();
  });
  it("freezes selected cases in order and keeps private fields out across later edits/deletion", async () => {
    const [asset] = await getDb().insert(careerAssets).values({ userId: ownerId, pathname: `career/${ownerId}/${randomUUID()}.png`, contentType: "image/png", size: 8, originalName: "proof.png" }).returning();
    const cases = await getDb().insert(careerCases).values([{ userId: ownerId, content: { ...example, imageIds: [asset.id] }, source: { type: "document", id: randomUUID(), title: "private-source" } }, { userId: ownerId, content: { ...example, title: "두 번째", slug: "second" } }]).returning();
    await publishCareer(ownerId, { kind: "portfolio", caseIds: [cases[1].id, cases[0].id] });
    const original = await getPublicCareer("portfolio");
    expect(original?.kind === "portfolio" && original.cases.map((entry) => entry.slug)).toEqual(["second", "database"]);
    expect(JSON.stringify(original)).not.toContain("private-");
    expect(JSON.stringify(original)).not.toContain(ownerId);
    expect(await isPublicCareerAsset(asset.id)).toBe(true);
    await getDb().update(careerProfiles).set({ content: { ...profile, name: "수정된 초안" } }).where(eq(careerProfiles.userId, ownerId));
    await getDb().delete(careerCases).where(eq(careerCases.id, cases[0].id));
    expect(await getPublicCareer("portfolio")).toEqual(original);
    await revokeCareerPublication(strangerId, "portfolio");
    expect(await getPublicCareer("portfolio")).toEqual(original);
    await revokeCareerPublication(ownerId, "portfolio");
    expect(await getPublicCareer("portfolio")).toBeNull();
    expect(await isPublicCareerAsset(asset.id)).toBe(false);
    expect((await listCareerPublications(ownerId))[0].snapshot).toEqual(original);
  });
  it("serializes concurrent republishes into one active immutable resume and preserves separate kinds", async () => {
    const versions = await getDb().insert(careerResumeVersions).values([1, 2, 3].map((number) => ({ userId: ownerId, name: `버전 ${number}`, content: { ...resume, summary: `frozen-${number}` } }))).returning();
    const [entry] = await getDb().insert(careerCases).values({ userId: ownerId, content: { ...example, slug: "concurrent" } }).returning();
    await publishCareer(ownerId, { kind: "portfolio", caseIds: [entry.id] });
    await Promise.all(versions.map((version) => publishCareer(ownerId, { kind: "resume", resumeVersionId: version.id })));
    const history = await listCareerPublications(ownerId);
    expect(history.filter((row) => row.kind === "resume")).toHaveLength(3);
    expect(history.filter((row) => row.kind === "resume" && row.active)).toHaveLength(1);
    expect(await getPublicCareer("portfolio")).not.toBeNull();
    expect(await getPublicCareer("resume")).not.toBeNull();
    await revokeCareerPublication(ownerId, "resume");
    expect(await getPublicCareer("resume")).toBeNull();
    expect(await getPublicCareer("portfolio")).not.toBeNull();
  });
  it("only reads the configured public owner and fails closed for missing or corrupt public content", async () => {
    process.env.ALLOWED_GOOGLE_EMAIL = "missing-owner@life-os.local";
    expect(await getPublicCareer("portfolio")).toBeNull();
    delete process.env.ALLOWED_GOOGLE_EMAIL;
    expect(await getPublicCareer("portfolio")).toBeNull();
    process.env.ALLOWED_GOOGLE_EMAIL = ownerEmail;
    await getDb().update(careerPublications).set({ snapshot: { kind: "portfolio", profile: { ...profile, links: [{ label: "bad", url: "javascript:alert(1)" }], unexpectedSecret: "private-secret" }, cases: [{ ...example, source: { title: "private-source" }, userId: strangerId }] } as unknown as { kind: "portfolio"; profile: CareerProfileContent; cases: CareerCaseContent[] } }).where(and(eq(careerPublications.userId, ownerId), eq(careerPublications.kind, "portfolio"), eq(careerPublications.active, true)));
    const projected = await getPublicCareer("portfolio");
    expect(projected?.kind === "portfolio" && projected.profile.links).toEqual([]);
    expect(JSON.stringify(projected)).not.toContain("private-");
    expect(JSON.stringify(projected)).not.toContain(strangerId);
  });
});
