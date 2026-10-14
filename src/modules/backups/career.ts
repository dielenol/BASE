import { z } from "zod";

import { PublicHttpError } from "@/lib/errors";
import { dateKeySchema } from "@/lib/validation";
import { careerPublicationContentSchema } from "@/modules/career/publication";
import { applicationSchema, careerCaseContentSchema, careerProfileContentSchema, resumeContentSchema, safeCareerUrlSchema } from "@/modules/career/schemas";

const id = z.uuid();
const base = z.object({ id, userId: id, createdAt: z.iso.datetime({ offset: true }) });
const editable = base.extend({ updatedAt: z.iso.datetime({ offset: true }) });
const submission = z.object({
  submittedAt: z.iso.datetime({ offset: true }), resumeVersionId: id, resumeName: z.string().max(160),
  resume: resumeContentSchema,
  portfolio: careerPublicationContentSchema.options[0].nullable(),
  submittedUrl: safeCareerUrlSchema, fileName: z.string().max(240),
}).strict();
const validators = {
  careerProfiles: editable.extend({ content: careerProfileContentSchema, featuredCaseIds: z.array(id).max(30) }).strict(),
  careerCases: editable.extend({ content: careerCaseContentSchema, source: z.object({ type: z.enum(["project", "document", "learning_story"]), id, title: z.string().max(240) }).strict().nullable() }).strict(),
  careerResumes: editable.extend({ name: z.string().min(1).max(160), content: resumeContentSchema }).strict(),
  careerResumeVersions: base.extend({ resumeId: id.nullable(), name: z.string().min(1).max(160), content: resumeContentSchema }).strict(),
  careerApplications: editable.extend({ ...applicationSchema.shape, submission: submission.nullable() }).strict().refine((value) => (value.stage === "closed") === (value.outcome !== null)),
  careerActivities: editable.extend({ applicationId: id, kind: z.enum(["note", "interview", "assignment", "follow_up"]), title: z.string().min(1).max(240), notes: z.string().max(20_000), occurredOn: dateKeySchema.nullable(), taskId: id.nullable(), eventId: id.nullable() }).strict(),
  careerPublications: base.extend({ kind: z.enum(["portfolio", "resume"]), snapshot: careerPublicationContentSchema, active: z.boolean(), publishedAt: z.iso.datetime({ offset: true }) }).strict().refine((value) => value.kind === value.snapshot.kind),
  careerAssets: base.extend({ pathname: z.string().max(1024), contentType: z.enum(["image/png", "image/jpeg", "image/gif", "image/webp"]), size: z.number().int().positive().max(5 * 1024 * 1024), originalName: z.string().max(255) }).strict(),
};

/** Backups are external input too; reject malformed snapshots before any deletion. */
export function validateCareerBackup(data: Record<string, unknown[]>) {
  for (const [name, schema] of Object.entries(validators)) {
    for (const row of data[name] ?? []) {
      if (!schema.safeParse(row).success) {
        throw new PublicHttpError(400, "INVALID_CAREER_BACKUP", `${name} 커리어 백업 형식이 유효하지 않습니다.`);
      }
    }
  }
  const assetIds = new Set((data.careerAssets ?? []).map((value) => validators.careerAssets.parse(value).id));
  const checkImages = (ids: string[]) => {
    if (ids.some((value) => !assetIds.has(value))) throw new PublicHttpError(400, "INVALID_CAREER_ASSET", "커리어 이미지가 백업 범위를 벗어납니다.");
  };
  for (const value of data.careerCases ?? []) checkImages(validators.careerCases.parse(value).content.imageIds);
  for (const value of data.careerPublications ?? []) {
    const { snapshot } = validators.careerPublications.parse(value);
    if (snapshot.kind === "portfolio") snapshot.cases.forEach((entry) => checkImages(entry.imageIds));
  }
  for (const value of data.careerApplications ?? []) {
    const { submission: saved } = validators.careerApplications.parse(value);
    saved?.portfolio?.cases.forEach((entry) => checkImages(entry.imageIds));
  }
}
