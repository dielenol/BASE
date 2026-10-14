import { z } from "zod";
import { dateKeySchema } from "@/lib/validation";
import { careerJobOutcomes, careerJobStages } from "@/modules/career/domain";

const text = (max = 10_000) => z.string().trim().max(max);
export const careerIdSchema = z.string().uuid();
const id = careerIdSchema;
export const safeCareerUrlSchema = z.union([z.literal(""), z.url().max(2_048).refine((value) => {
  const url = new URL(value);
  return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password;
}, "http 또는 https 주소를 입력하세요.")]);
const email = z.union([z.literal(""), z.email().max(320)]);
export const careerLinkSchema = z.object({ label: text(100), url: safeCareerUrlSchema }).strict();
export const publicCareerProfileSchema = z.object({
  name: text(160), headline: text(300), summary: text(), publicEmail: email,
  links: z.array(careerLinkSchema).max(20), skills: z.array(text(100)).max(100),
}).strict();
const experience = z.object({ company: text(240), role: text(240), startDate: text(40), endDate: text(40), summary: text() }).strict();
const education = z.object({ school: text(240), degree: text(240), period: text(100) }).strict();
export const careerProfileContentSchema = publicCareerProfileSchema.extend({
  experiences: z.array(experience).max(50), education: z.array(education).max(30),
  targetRole: text(300), workPreference: text(1_000), salaryExpectation: text(300), privateNotes: text(20_000),
}).strict();
export const careerCaseContentSchema = z.object({
  title: text(240).min(1), slug: z.string().trim().min(1).max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  summary: text(2_000), problem: text(), role: text(), constraints: text(), alternatives: text(),
  solution: text(20_000), outcome: text(), lessons: text(), technologies: z.array(text(100)).max(100),
  evidenceLinks: z.array(careerLinkSchema).max(30), demoUrl: safeCareerUrlSchema, repositoryUrl: safeCareerUrlSchema,
  imageIds: z.array(id).max(12).refine((ids) => new Set(ids).size === ids.length),
}).strict();
export const resumeContentSchema = publicCareerProfileSchema.extend({
  experiences: z.array(experience).max(50), education: z.array(education).max(30),
  projects: z.array(z.object({ title: text(240), summary: text(), url: safeCareerUrlSchema }).strict()).max(40),
}).strict();
export const profileSchema = z.object({ content: careerProfileContentSchema, featuredCaseIds: z.array(id).max(30).refine((ids) => new Set(ids).size === ids.length) }).strict();
export const caseSchema = z.object({ content: careerCaseContentSchema }).strict();
export const importCaseSchema = z.object({ sourceType: z.enum(["project", "document", "learning_story"]), sourceId: id }).strict();
export const resumeSchema = z.object({ name: text(160).min(1), content: resumeContentSchema }).strict();
export const resumeNameSchema = z.object({ name: text(160).min(1) }).strict();
const applicationObject = z.object({
  company: text(240).min(1), role: text(240).min(1), jobUrl: safeCareerUrlSchema.default(""),
  jobDescription: text(40_000).default(""), deadline: dateKeySchema.nullable().default(null),
  interest: text(2_000).default(""), stage: z.enum(careerJobStages).default("saved"),
  outcome: z.enum(careerJobOutcomes).nullable().default(null), contactName: text(240).default(""),
  contactEmail: email.default(""), notes: text(20_000).default(""),
}).strict();
export const applicationSchema = applicationObject.refine((value) => (value.stage === "closed") === (value.outcome !== null), { path: ["outcome"], message: "완료 결과와 지원 상태를 확인하세요." });
export const updateApplicationSchema = z.object({
  company: text(240).min(1).optional(), role: text(240).min(1).optional(), jobUrl: safeCareerUrlSchema.optional(),
  jobDescription: text(40_000).optional(), deadline: dateKeySchema.nullable().optional(), interest: text(2_000).optional(),
  stage: z.enum(careerJobStages).optional(), outcome: z.enum(careerJobOutcomes).nullable().optional(),
  contactName: text(240).optional(), contactEmail: email.optional(), notes: text(20_000).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "변경할 값을 입력하세요.");
export const submissionSchema = z.object({
  resumeVersionId: id, caseIds: z.array(id).max(30).refine((ids) => new Set(ids).size === ids.length).default([]),
  includePortfolio: z.boolean().default(false), submittedUrl: safeCareerUrlSchema.default(""), fileName: text(240).default(""),
}).strict();
export const activitySchema = z.object({
  kind: z.enum(["note", "interview", "assignment", "follow_up"]), title: text(240).min(1),
  notes: text(20_000).default(""), occurredOn: dateKeySchema.nullable().default(null),
  taskId: id.nullable().default(null), eventId: id.nullable().default(null),
}).strict();
export const updateActivitySchema = z.object({
  kind: z.enum(["note", "interview", "assignment", "follow_up"]).optional(), title: text(240).min(1).optional(),
  notes: text(20_000).optional(), occurredOn: dateKeySchema.nullable().optional(),
  taskId: id.nullable().optional(), eventId: id.nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "변경할 값을 입력하세요.");
export type ProfileInput = z.infer<typeof profileSchema>;
export type CaseInput = z.infer<typeof caseSchema>;
export type ResumeInput = z.infer<typeof resumeSchema>;
export type ApplicationInput = z.infer<typeof applicationSchema>;
export type UpdateApplicationInput = z.infer<typeof updateApplicationSchema>;
export type ActivityInput = z.infer<typeof activitySchema>;
export type UpdateActivityInput = z.infer<typeof updateActivitySchema>;
export type SubmissionInput = z.infer<typeof submissionSchema>;
