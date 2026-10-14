import { describe, expect, it } from "vitest";
import { careerPublicationContentSchema, getPublicCareer, projectPublication, projectPublicCase, projectPublicProfile, projectPublicResume, publicationInputSchema, safeCareerUrl } from "./publication";
import type { CareerCaseContent, CareerProfileContent, ResumeContent } from "./types";

const profile: CareerProfileContent = { name: "공개 이름", headline: "개발자", summary: "공개 소개", publicEmail: "contact@example.com", links: [{ label: "웹", url: "https://example.com" }], skills: ["TypeScript"], experiences: [], education: [], targetRole: "private-role", workPreference: "private-work", salaryExpectation: "private-salary", privateNotes: "private-note" };
const example: CareerCaseContent = { title: "사례", slug: "sample", summary: "소개", problem: "문제", role: "역할", constraints: "제약", alternatives: "대안", solution: "해결", outcome: "결과", lessons: "회고", technologies: ["SQL"], evidenceLinks: [], demoUrl: "", repositoryUrl: "", imageIds: [] };

describe("public career allowlist", () => {
  it("projects only separately entered public identity and removes nested unknown fields", () => {
    const projected = projectPublicProfile(profile);
    expect(Object.keys(projected).sort()).toEqual(["headline", "links", "name", "publicEmail", "skills", "summary"]);
    expect(JSON.stringify(projected)).not.toContain("private-");
    const resume = projectPublicResume({ ...profile, projects: [{ title: "프로젝트", summary: "소개", url: "https://example.com", ownerId: "private-owner" }], experiences: [{ company: "회사", role: "개발", startDate: "2025", endDate: "", summary: "업무", sourceNote: "private-source" }] } as unknown as ResumeContent);
    expect(JSON.stringify(resume)).not.toContain("private-");
  });
  it("strips source and ownership metadata from cases and frozen publication reads", () => {
    const content = { ...example, userId: "private-owner", source: { id: "private-source" } };
    expect(projectPublicCase(content)).toEqual(example);
    const snapshot = projectPublication({ kind: "portfolio", profile, cases: [content] });
    expect(JSON.stringify(snapshot)).not.toContain("private-");
    profile.skills.push("changed-draft");
    expect(snapshot.kind === "portfolio" && snapshot.profile.skills).not.toContain("changed-draft");
  });
  it.each(["javascript:alert(1)", "data:text/html,<script>x</script>", "/api/v1/knowledge/assets/private", "https://user:secret@example.com", "file:///etc/passwd"])('drops unsafe link %s', (url) => {
    expect(safeCareerUrl(url)).toBe("");
    expect(projectPublicCase({ ...example, demoUrl: url, evidenceLinks: [{ label: "bad", url }] }).evidenceLinks).toEqual([]);
  });
  it("validates backup snapshots strictly and rejects publication overrides", () => {
    expect(careerPublicationContentSchema.safeParse({ kind: "portfolio", profile, cases: [] }).success).toBe(false);
    expect(careerPublicationContentSchema.safeParse({ kind: "portfolio", profile: projectPublicProfile(profile), cases: [example] }).success).toBe(true);
    expect(publicationInputSchema.safeParse({ kind: "resume", resumeVersionId: "f9eff4a8-0fb5-4fb7-af72-29acf803dc74", publicEmail: "override@example.com" }).success).toBe(false);
    expect(publicationInputSchema.safeParse({ kind: "portfolio", caseIds: ["f9eff4a8-0fb5-4fb7-af72-29acf803dc74", "f9eff4a8-0fb5-4fb7-af72-29acf803dc74"] }).success).toBe(false);
  });
  it("fails closed without configured public owner, before touching the database", async () => {
    const previous = process.env.ALLOWED_GOOGLE_EMAIL;
    delete process.env.ALLOWED_GOOGLE_EMAIL;
    try { expect(await getPublicCareer("portfolio")).toBeNull(); }
    finally { if (previous === undefined) delete process.env.ALLOWED_GOOGLE_EMAIL; else process.env.ALLOWED_GOOGLE_EMAIL = previous; }
  });
});
