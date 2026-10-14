export const careerTabs = ["overview", "profile", "resumes", "portfolio", "applications"] as const;
export type CareerTab = typeof careerTabs[number];
export const careerTabLabels: Record<CareerTab, string> = { overview: "개요", profile: "경력 자료", resumes: "이력서", portfolio: "포트폴리오", applications: "지원 현황" };
