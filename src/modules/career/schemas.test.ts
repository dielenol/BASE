import { describe, expect, it } from "vitest";
import { activitySchema, applicationSchema, careerCaseContentSchema, safeCareerUrlSchema, submissionSchema, updateActivitySchema, updateApplicationSchema } from "@/modules/career/schemas";
const id = "11111111-1111-4111-8111-111111111111";

describe("career mutation validation", () => {
  it("allows http/https links and rejects executable, embedded credential and oversized URLs", () => {
    for (const url of ["", "https://example.com/project", "http://localhost:3000/demo"]) expect(safeCareerUrlSchema.safeParse(url).success).toBe(true);
    for (const url of ["javascript:alert(1)", "data:text/html,<script>", "file:///etc/passwd", "https://user:pass@example.com", `https://example.com/${"a".repeat(2_100)}`]) expect(safeCareerUrlSchema.safeParse(url).success).toBe(false);
  });
  it("keeps owner, source, and submitted snapshots outside ordinary mutation contracts", () => {
    const app = { company: "회사", role: "엔지니어" };
    for (const key of ["userId", "submission", "submittedAt"]) expect(applicationSchema.safeParse({ ...app, [key]: id }).success).toBe(false);
    expect(updateApplicationSchema.safeParse({ submission: { resumeVersionId: id } }).success).toBe(false);
    expect(updateApplicationSchema.safeParse({}).success).toBe(false);
    expect(updateApplicationSchema.parse({ notes: "수정" })).toEqual({ notes: "수정" });
    expect(updateActivitySchema.parse({ title: "수정" })).toEqual({ title: "수정" });
    expect(activitySchema.safeParse({ kind: "interview", title: "인터뷰", applicationId: id }).success).toBe(false);
  });
  it("validates stage/result combinations and requires exactly identified submission versions", () => {
    expect(applicationSchema.safeParse({ company: "회사", role: "엔지니어", stage: "closed", outcome: "rejected" }).success).toBe(true);
    for (const pair of [{ stage: "saved", outcome: "rejected" }, { stage: "closed", outcome: null }, { stage: "invalid" }]) expect(applicationSchema.safeParse({ company: "회사", role: "엔지니어", ...pair }).success).toBe(false);
    expect(submissionSchema.safeParse({ resumeVersionId: id, caseIds: [id] }).success).toBe(true);
    expect(submissionSchema.safeParse({ resumeVersionId: id, caseIds: [id, id] }).success).toBe(false);
    expect(submissionSchema.safeParse({ resumeVersionId: null }).success).toBe(false);
    expect(submissionSchema.safeParse({ resumeVersionId: id, resume: {} }).success).toBe(false);
  });
  it("bounds bodies, assets, and arrays and rejects additional case source metadata", () => {
    const content = { title: "사례", slug: "case", summary: "", problem: "", role: "", constraints: "", alternatives: "", solution: "", outcome: "", lessons: "", technologies: [], evidenceLinks: [], demoUrl: "", repositoryUrl: "", imageIds: [] };
    expect(careerCaseContentSchema.safeParse(content).success).toBe(true);
    for (const patch of [{ source: { userId: id } }, { solution: "a".repeat(20_001) }, { imageIds: Array.from({ length: 13 }, () => id) }, { technologies: Array.from({ length: 101 }, () => "TypeScript") }]) expect(careerCaseContentSchema.safeParse({ ...content, ...patch }).success).toBe(false);
  });
});
