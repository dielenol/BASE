import type { ComponentType } from "react";
import { workshopMetaSchema } from "./validation";
import CareerDeadlinePlan, {
  metadata as careerDeadlinePlanMetadata,
} from "../../../content/workshops/guided-activity-career-deadline-plan.mdx";
import FrontendCodebaseInterview, {
  metadata as frontendCodebaseInterviewMetadata,
} from "../../../content/workshops/guided-activity-frontend-codebase-interview.mdx";
import MonthlyCareerReview, {
  metadata as monthlyCareerReviewMetadata,
} from "../../../content/workshops/guided-activity-monthly-career-review.mdx";
import CompanyInterviewPack, {
  metadata as companyInterviewPackMetadata,
} from "../../../content/workshops/guided-activity-company-interview-pack.mdx";
import AgentRuntime, {
  metadata as agentRuntimeMetadata,
} from "../../../content/workshops/guided-activity-agent-runtime.mdx";
import AiReleaseLifecycle, {
  metadata as aiReleaseLifecycleMetadata,
} from "../../../content/workshops/guided-activity-ai-release-lifecycle.mdx";
import ProductCollaboration, {
  metadata as productCollaborationMetadata,
} from "../../../content/workshops/guided-activity-product-collaboration.mdx";
import SecurityDataLifecycle, {
  metadata as securityDataLifecycleMetadata,
} from "../../../content/workshops/guided-activity-security-data-lifecycle.mdx";
import DistributedFailureSemantics, {
  metadata as distributedFailureSemanticsMetadata,
} from "../../../content/workshops/guided-activity-distributed-failure-semantics.mdx";

import Workshop0, {
  metadata as metadata0,
} from "../../../content/workshops/coding-practice.mdx";
import Workshop1, {
  metadata as metadata1,
} from "../../../content/workshops/guided-activity-ai-assisted-sdlc.mdx";
import Workshop2, {
  metadata as metadata2,
} from "../../../content/workshops/guided-activity-application-loop.mdx";
import Workshop3, {
  metadata as metadata3,
} from "../../../content/workshops/guided-activity-applied-ai.mdx";
import Workshop4, {
  metadata as metadata4,
} from "../../../content/workshops/guided-activity-ax-workflow.mdx";
import Workshop5, {
  metadata as metadata5,
} from "../../../content/workshops/guided-activity-backend-api.mdx";
import Workshop6, {
  metadata as metadata6,
} from "../../../content/workshops/guided-activity-backend-protocol-auth.mdx";
import Workshop7, {
  metadata as metadata7,
} from "../../../content/workshops/guided-activity-browser-platform.mdx";
import Workshop8, {
  metadata as metadata8,
} from "../../../content/workshops/guided-activity-cache-queue-data-operations.mdx";
import Workshop9, {
  metadata as metadata9,
} from "../../../content/workshops/guided-activity-cloud-iac.mdx";
import Workshop10, {
  metadata as metadata10,
} from "../../../content/workshops/guided-activity-css-design-system.mdx";
import Workshop11, {
  metadata as metadata11,
} from "../../../content/workshops/guided-activity-data-reliability.mdx";
import Workshop12, {
  metadata as metadata12,
} from "../../../content/workshops/guided-activity-end-to-end-capstone.mdx";
import Workshop13, {
  metadata as metadata13,
} from "../../../content/workshops/guided-activity-experience-vault.mdx";
import Workshop14, {
  metadata as metadata14,
} from "../../../content/workshops/guided-activity-frontend-build-performance-seo.mdx";
import Workshop15, {
  metadata as metadata15,
} from "../../../content/workshops/guided-activity-frontend-core-integrated-flow.mdx";
import Workshop16, {
  metadata as metadata16,
} from "../../../content/workshops/guided-activity-frontend-practical.mdx";
import Workshop17, {
  metadata as metadata17,
} from "../../../content/workshops/guided-activity-market-pilot.mdx";
import Workshop18, {
  metadata as metadata18,
} from "../../../content/workshops/guided-activity-measurable-ai-feature.mdx";
import Workshop19, {
  metadata as metadata19,
} from "../../../content/workshops/guided-activity-mock-interview.mdx";
import Workshop20, {
  metadata as metadata20,
} from "../../../content/workshops/guided-activity-offer-reference.mdx";
import Workshop21, {
  metadata as metadata21,
} from "../../../content/workshops/guided-activity-os-runtime-network.mdx";
import Workshop22, {
  metadata as metadata22,
} from "../../../content/workshops/guided-activity-production-frontend-case-study.mdx";
import Workshop23, {
  metadata as metadata23,
} from "../../../content/workshops/guided-activity-production-operations.mdx";
import Workshop24, {
  metadata as metadata24,
} from "../../../content/workshops/guided-activity-quarterly-route-review.mdx";
import Workshop25, {
  metadata as metadata25,
} from "../../../content/workshops/guided-activity-reference-readiness.mdx";
import Workshop26, {
  metadata as metadata26,
} from "../../../content/workshops/guided-activity-resume-portfolio.mdx";
import Workshop27, {
  metadata as metadata27,
} from "../../../content/workshops/guided-activity-server-state-cache.mdx";
import Workshop28, {
  metadata as metadata28,
} from "../../../content/workshops/guided-activity-system-design-failure-test.mdx";
import Workshop29, {
  metadata as metadata29,
} from "../../../content/workshops/guided-activity-target-jd-matrix.mdx";
import Workshop30, {
  metadata as metadata30,
} from "../../../content/workshops/guided-activity-timed-coding-mock.mdx";
import Workshop31, {
  metadata as metadata31,
} from "../../../content/workshops/guided-activity-web-language-tool.mdx";
import Workshop32, {
  metadata as metadata32,
} from "../../../content/workshops/week-01.mdx";
import Workshop33, {
  metadata as metadata33,
} from "../../../content/workshops/week-02.mdx";
import Workshop34, {
  metadata as metadata34,
} from "../../../content/workshops/week-03.mdx";
import Workshop35, {
  metadata as metadata35,
} from "../../../content/workshops/week-04.mdx";
import Workshop36, {
  metadata as metadata36,
} from "../../../content/workshops/week-05.mdx";
import Workshop37, {
  metadata as metadata37,
} from "../../../content/workshops/week-06.mdx";
import Workshop38, {
  metadata as metadata38,
} from "../../../content/workshops/week-07.mdx";
import Workshop39, {
  metadata as metadata39,
} from "../../../content/workshops/week-08.mdx";
import Workshop40, {
  metadata as metadata40,
} from "../../../content/workshops/week-09.mdx";
import Workshop41, {
  metadata as metadata41,
} from "../../../content/workshops/week-10.mdx";
import Workshop42, {
  metadata as metadata42,
} from "../../../content/workshops/week-11.mdx";
import Workshop43, {
  metadata as metadata43,
} from "../../../content/workshops/week-12.mdx";
import Workshop44, {
  metadata as metadata44,
} from "../../../content/workshops/week-13.mdx";
import Workshop45, {
  metadata as metadata45,
} from "../../../content/workshops/week-14.mdx";
import Workshop46, {
  metadata as metadata46,
} from "../../../content/workshops/week-15.mdx";
import Workshop47, {
  metadata as metadata47,
} from "../../../content/workshops/week-16.mdx";

const rawWorkshops: { Content: ComponentType; metadata: unknown }[] = [
  { Content: CareerDeadlinePlan, metadata: careerDeadlinePlanMetadata },
  { Content: FrontendCodebaseInterview, metadata: frontendCodebaseInterviewMetadata },
  { Content: MonthlyCareerReview, metadata: monthlyCareerReviewMetadata },
  { Content: CompanyInterviewPack, metadata: companyInterviewPackMetadata },
  { Content: AgentRuntime, metadata: agentRuntimeMetadata },
  { Content: AiReleaseLifecycle, metadata: aiReleaseLifecycleMetadata },
  { Content: ProductCollaboration, metadata: productCollaborationMetadata },
  { Content: SecurityDataLifecycle, metadata: securityDataLifecycleMetadata },
  {
    Content: DistributedFailureSemantics,
    metadata: distributedFailureSemanticsMetadata,
  },
  { Content: Workshop0, metadata: metadata0 },
  { Content: Workshop1, metadata: metadata1 },
  { Content: Workshop2, metadata: metadata2 },
  { Content: Workshop3, metadata: metadata3 },
  { Content: Workshop4, metadata: metadata4 },
  { Content: Workshop5, metadata: metadata5 },
  { Content: Workshop6, metadata: metadata6 },
  { Content: Workshop7, metadata: metadata7 },
  { Content: Workshop8, metadata: metadata8 },
  { Content: Workshop9, metadata: metadata9 },
  { Content: Workshop10, metadata: metadata10 },
  { Content: Workshop11, metadata: metadata11 },
  { Content: Workshop12, metadata: metadata12 },
  { Content: Workshop13, metadata: metadata13 },
  { Content: Workshop14, metadata: metadata14 },
  { Content: Workshop15, metadata: metadata15 },
  { Content: Workshop16, metadata: metadata16 },
  { Content: Workshop17, metadata: metadata17 },
  { Content: Workshop18, metadata: metadata18 },
  { Content: Workshop19, metadata: metadata19 },
  { Content: Workshop20, metadata: metadata20 },
  { Content: Workshop21, metadata: metadata21 },
  { Content: Workshop22, metadata: metadata22 },
  { Content: Workshop23, metadata: metadata23 },
  { Content: Workshop24, metadata: metadata24 },
  { Content: Workshop25, metadata: metadata25 },
  { Content: Workshop26, metadata: metadata26 },
  { Content: Workshop27, metadata: metadata27 },
  { Content: Workshop28, metadata: metadata28 },
  { Content: Workshop29, metadata: metadata29 },
  { Content: Workshop30, metadata: metadata30 },
  { Content: Workshop31, metadata: metadata31 },
  { Content: Workshop32, metadata: metadata32 },
  { Content: Workshop33, metadata: metadata33 },
  { Content: Workshop34, metadata: metadata34 },
  { Content: Workshop35, metadata: metadata35 },
  { Content: Workshop36, metadata: metadata36 },
  { Content: Workshop37, metadata: metadata37 },
  { Content: Workshop38, metadata: metadata38 },
  { Content: Workshop39, metadata: metadata39 },
  { Content: Workshop40, metadata: metadata40 },
  { Content: Workshop41, metadata: metadata41 },
  { Content: Workshop42, metadata: metadata42 },
  { Content: Workshop43, metadata: metadata43 },
  { Content: Workshop44, metadata: metadata44 },
  { Content: Workshop45, metadata: metadata45 },
  { Content: Workshop46, metadata: metadata46 },
  { Content: Workshop47, metadata: metadata47 },
];

export const workshops = rawWorkshops.map((workshop) => ({
  Content: workshop.Content,
  metadata: workshopMetaSchema.parse(workshop.metadata),
}));

const workshopById = new Map(
  workshops.map((workshop) => [workshop.metadata.id, workshop]),
);

export function getWorkshop(id: string) {
  return workshopById.get(id);
}
