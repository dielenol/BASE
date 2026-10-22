import "server-only";

import { and, desc, eq, inArray } from "drizzle-orm";
import { cache } from "react";
import { z } from "zod";

import { getDb } from "@/db/client";
import { careerAssets, careerCases, careerProfiles, careerPublications, careerResumeVersions, users } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import type { CareerCaseContent, CareerLink, CareerPublicationContent, PublicCareerProfile, ResumeContent } from "./types";
import { careerCaseContentSchema, publicCareerProfileSchema, resumeContentSchema } from "./schemas";

export const careerPublicationContentSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("portfolio"), profile: publicCareerProfileSchema, cases: z.array(careerCaseContentSchema).max(30) }).strict(),
  z.object({ kind: z.literal("resume"), resume: resumeContentSchema, versionName: z.string().max(160) }).strict(),
]);

export const publicationInputSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("portfolio"), caseIds: z.array(z.uuid()).min(1).max(30).refine((ids) => new Set(ids).size === ids.length, "중복 사례는 선택할 수 없습니다.") }).strict(),
  z.object({ kind: z.literal("resume"), resumeVersionId: z.uuid() }).strict(),
]);
export const publicationKindSchema = z.enum(["portfolio", "resume"]);
export type PublicationKind = z.infer<typeof publicationKindSchema>;

export function safeCareerUrl(value: string): string {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.href : "";
  } catch { return ""; }
}
function links(values: CareerLink[]): CareerLink[] {
  return values.flatMap(({ label, url }) => { const safe = safeCareerUrl(url); return safe ? [{ label, url: safe }] : []; });
}
export function projectPublicProfile(value: PublicCareerProfile): PublicCareerProfile {
  return { name: value.name, headline: value.headline, summary: value.summary,
    publicEmail: z.email().safeParse(value.publicEmail).success ? value.publicEmail : "",
    links: links(value.links), skills: [...value.skills] };
}
export function projectPublicCase(value: CareerCaseContent): CareerCaseContent {
  return { title: value.title, slug: value.slug, summary: value.summary, problem: value.problem,
    role: value.role, constraints: value.constraints, alternatives: value.alternatives, solution: value.solution,
    outcome: value.outcome, lessons: value.lessons, technologies: [...value.technologies], evidenceLinks: links(value.evidenceLinks),
    demoUrl: safeCareerUrl(value.demoUrl), repositoryUrl: safeCareerUrl(value.repositoryUrl),
    imageIds: value.imageIds.filter((id) => z.uuid().safeParse(id).success) };
}
export function projectPublicResume(value: ResumeContent): ResumeContent {
  return { ...projectPublicProfile(value),
    experiences: value.experiences.map(({ company, role, startDate, endDate, summary }) => ({ company, role, startDate, endDate, summary })),
    education: value.education.map(({ school, degree, period }) => ({ school, degree, period })),
    projects: value.projects.map(({ title, summary, url }) => ({ title, summary, url: safeCareerUrl(url) })) };
}
/** Re-project even persisted snapshots: historical JSON never crosses the public boundary verbatim. */
export function projectPublication(snapshot: CareerPublicationContent): CareerPublicationContent {
  return snapshot.kind === "portfolio"
    ? { kind: "portfolio", profile: projectPublicProfile(snapshot.profile), cases: snapshot.cases.map(projectPublicCase) }
    : { kind: "resume", resume: projectPublicResume(snapshot.resume), versionName: snapshot.versionName };
}
export function listCareerPublications(userId: string) {
  return getDb().select().from(careerPublications).where(eq(careerPublications.userId, userId)).orderBy(desc(careerPublications.publishedAt));
}
export async function publishCareer(userId: string, rawInput: unknown) {
  const input = publicationInputSchema.parse(rawInput);
  return getDb().transaction(async (tx) => {
    // Serialize publish/revoke for both kinds under the same owner. The partial unique index is a second invariant.
    const [owner] = await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");
    if (!owner) throw notFound();
    let snapshot: CareerPublicationContent;
    if (input.kind === "resume") {
      const [version] = await tx.select().from(careerResumeVersions).where(and(eq(careerResumeVersions.userId, userId), eq(careerResumeVersions.id, input.resumeVersionId))).limit(1);
      if (!version) throw notFound();
      snapshot = { kind: "resume", resume: projectPublicResume(version.content), versionName: version.name };
    } else {
      const [profile] = await tx.select().from(careerProfiles).where(eq(careerProfiles.userId, userId)).limit(1);
      const cases = await tx.select().from(careerCases).where(and(eq(careerCases.userId, userId), inArray(careerCases.id, input.caseIds)));
      if (!profile || cases.length !== input.caseIds.length) throw notFound();
      const byId = new Map(cases.map((entry) => [entry.id, entry]));
      const selected = input.caseIds.map((id) => projectPublicCase(byId.get(id)!.content));
      if (new Set(selected.map((entry) => entry.slug)).size !== selected.length) {
        throw new PublicHttpError(400, "DUPLICATE_CASE_SLUG", "공개 사례의 주소가 중복됩니다.");
      }
      const assetIds = [...new Set(selected.flatMap((entry) => entry.imageIds))];
      if (assetIds.length) {
        const ownedAssets = await tx.select({ id: careerAssets.id, pathname: careerAssets.pathname, contentType: careerAssets.contentType }).from(careerAssets).where(and(eq(careerAssets.userId, userId), inArray(careerAssets.id, assetIds)));
        if (ownedAssets.length !== assetIds.length || ownedAssets.some((asset) => !asset.pathname.startsWith(`career/${userId}/`) || !["image/png", "image/jpeg", "image/gif", "image/webp"].includes(asset.contentType))) throw notFound();
      }
      snapshot = { kind: "portfolio", profile: projectPublicProfile(profile.content), cases: selected };
    }
    snapshot = careerPublicationContentSchema.parse(snapshot);
    const publicName = snapshot.kind === "portfolio" ? snapshot.profile.name : snapshot.resume.name;
    if (!publicName.trim()) throw new PublicHttpError(400, "PUBLIC_NAME_REQUIRED", "공개 이름을 먼저 입력해 주세요.");
    await tx.update(careerPublications).set({ active: false }).where(and(eq(careerPublications.userId, userId), eq(careerPublications.kind, input.kind), eq(careerPublications.active, true)));
    const [publication] = await tx.insert(careerPublications).values({ userId, kind: input.kind, snapshot, active: true }).returning();
    return publication;
  });
}
export async function revokeCareerPublication(userId: string, kind: PublicationKind) {
  return getDb().transaction(async (tx) => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");
    await tx.update(careerPublications).set({ active: false }).where(and(eq(careerPublications.userId, userId), eq(careerPublications.kind, kind), eq(careerPublications.active, true)));
  });
}
// Share layout/page reads only within one React server render. Every new request
// (including public asset authorization) must observe publication revocations.
export const getPublicCareer = cache(async (kind: PublicationKind): Promise<CareerPublicationContent | null> => {
  const email = process.env.ALLOWED_GOOGLE_EMAIL?.trim().toLowerCase();
  if (!email || !z.email().safeParse(email).success) return null;
  const [publication] = await getDb().select({ snapshot: careerPublications.snapshot }).from(careerPublications)
    .innerJoin(users, eq(careerPublications.userId, users.id))
    .where(and(eq(users.email, email), eq(careerPublications.kind, kind), eq(careerPublications.active, true))).limit(1);
  if (!publication) return null;
  try { return careerPublicationContentSchema.parse(projectPublication(publication.snapshot)); }
  catch { return null; }
});
export async function isPublicCareerAsset(assetId: string) {
  const snapshot = await getPublicCareer("portfolio");
  return snapshot?.kind === "portfolio" && snapshot.cases.some((entry) => entry.imageIds.includes(assetId));
}
function notFound() { return new PublicHttpError(404, "CAREER_RESOURCE_NOT_FOUND", "커리어 자료를 찾을 수 없습니다."); }
