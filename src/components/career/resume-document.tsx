"use client";

import { Button } from "@/components/ui/button";
import type { ResumeContent } from "@/modules/career/types";
import { safeCareerUrlSchema } from "@/modules/career/schemas";

function safeUrl(value: string) { return safeCareerUrlSchema.safeParse(value).success ? value : ""; }
export function ResumeDocument({ content, printButton = false }: { content: ResumeContent; printButton?: boolean }) {
  return <div className="career-resume [overflow-wrap:anywhere]"><style>{`
    @page { size: A4; margin: 16mm; }
    @media print {
      body { background: white !important; color: black !important; }
      .public-career { max-width: none; padding: 0; }
      body:has(.career-resume) header, body:has(.career-resume) aside, body:has(.career-resume) nav,
      body:has(.career-resume) [data-resume-print-hide], body:has(.career-resume) [data-sonner-toaster],
      body:has(.career-resume) [data-slot="skip-link"], body:has(.career-resume) [data-quick-add],
      body:has(.career-resume) .safe-bottom { display: none !important; }
      body:has(.career-resume) #app-shell-content { grid-column: 1 / -1; }
      body:has(.career-resume) #app-main { min-height: 0; max-width: none; padding: 0; }
      .career-resume { font-size: 10pt; line-height: 1.5; color: black; background: white; }
      .career-resume h1 { font-size: 24pt; }
      .career-resume h2 { font-size: 13pt; }
      .career-resume h2, .career-resume h3 { break-after: avoid; page-break-after: avoid; }
      .career-resume section { margin-top: 6mm; }
      .career-resume .resume-entry { break-inside: avoid; }
      .career-resume a { color: black; text-decoration: none; }
      .career-resume p { color: black !important; }
    }
  `}</style>{printButton && <div data-resume-print-hide className="mb-8 flex justify-end"><Button variant="outline" onClick={() => window.print()}>인쇄 · PDF로 저장</Button></div>}<article className="mx-auto max-w-3xl"><h1 className="text-3xl font-semibold tracking-tight">{content.name}</h1><p className="mt-3 text-lg">{content.headline}</p><div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm">{content.publicEmail && <a href={`mailto:${content.publicEmail}`}>{content.publicEmail}</a>}{content.links.filter((link) => safeUrl(link.url)).map((link, index) => <a key={index} href={safeUrl(link.url)} rel="noopener noreferrer">{link.label}</a>)}</div>{content.summary && <p className="mt-6 whitespace-pre-wrap leading-7 text-muted-foreground">{content.summary}</p>}{content.skills.length > 0 && <section className="mt-9"><h2 className="border-b pb-2 text-lg font-semibold">기술</h2><p className="mt-3 leading-7">{content.skills.join(" · ")}</p></section>}{content.experiences.length > 0 && <section className="mt-9"><h2 className="border-b pb-2 text-lg font-semibold">경력</h2><div className="space-y-6 pt-4">{content.experiences.map((experience, index) => <div key={index} className="resume-entry"><div className="flex flex-wrap justify-between gap-2"><h3 className="font-semibold">{experience.company} · {experience.role}</h3><p className="text-sm text-muted-foreground">{experience.startDate} – {experience.endDate || "현재"}</p></div><p className="mt-2 whitespace-pre-wrap leading-7 text-muted-foreground">{experience.summary}</p></div>)}</div></section>}{content.projects.length > 0 && <section className="mt-9"><h2 className="border-b pb-2 text-lg font-semibold">프로젝트</h2><div className="space-y-5 pt-4">{content.projects.map((project, index) => <div key={index} className="resume-entry"><h3 className="font-semibold">{project.title}</h3><p className="mt-2 whitespace-pre-wrap leading-7 text-muted-foreground">{project.summary}</p>{safeUrl(project.url) && <a className="mt-1 inline-block break-all text-sm underline" href={safeUrl(project.url)} rel="noopener noreferrer">{project.url}</a>}</div>)}</div></section>}{content.education.length > 0 && <section className="mt-9"><h2 className="border-b pb-2 text-lg font-semibold">학력</h2><div className="space-y-3 pt-4">{content.education.map((education, index) => <div key={index} className="resume-entry flex flex-wrap justify-between gap-2"><p>{education.school} · {education.degree}</p><p className="text-sm text-muted-foreground">{education.period}</p></div>)}</div></section>}</article></div>;
}
