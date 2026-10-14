export type CareerLink = { label: string; url: string };
export type CareerExperience = { company: string; role: string; startDate: string; endDate: string; summary: string };
export type CareerEducation = { school: string; degree: string; period: string };
export type ResumeProject = { title: string; summary: string; url: string };

/** Explicitly entered public identity; never derived from the login account. */
export type PublicCareerProfile = {
  name: string;
  headline: string;
  summary: string;
  publicEmail: string;
  links: CareerLink[];
  skills: string[];
};
export type CareerProfileContent = PublicCareerProfile & {
  experiences: CareerExperience[];
  education: CareerEducation[];
  targetRole: string;
  workPreference: string;
  salaryExpectation: string;
  privateNotes: string;
};
export type CareerCaseContent = {
  title: string;
  slug: string;
  summary: string;
  problem: string;
  role: string;
  constraints: string;
  alternatives: string;
  solution: string;
  outcome: string;
  lessons: string;
  technologies: string[];
  evidenceLinks: CareerLink[];
  demoUrl: string;
  repositoryUrl: string;
  imageIds: string[];
};
export type CareerSource = { type: "project" | "document" | "learning_story"; id: string; title: string };
export type ResumeContent = PublicCareerProfile & {
  experiences: CareerExperience[];
  education: CareerEducation[];
  projects: ResumeProject[];
};
export type PublicCareerCase = CareerCaseContent;
export type PublicPortfolio = { kind: "portfolio"; profile: PublicCareerProfile; cases: PublicCareerCase[] };
export type PublicResume = { kind: "resume"; resume: ResumeContent; versionName: string };
export type CareerPublicationContent = PublicPortfolio | PublicResume;
export type CareerApplicationStage = "saved" | "preparing" | "applied" | "interviewing" | "offer" | "closed";
export type CareerApplicationOutcome = "accepted" | "rejected" | "withdrawn" | "closed";
export type CareerSubmission = {
  submittedAt: string;
  resumeVersionId: string;
  resumeName: string;
  resume: ResumeContent;
  portfolio: PublicPortfolio | null;
  submittedUrl: string;
  fileName: string;
};
