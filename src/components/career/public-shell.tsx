import Link from "next/link";
import { SkipLink } from "@/components/ui/skip-link";
export function PublicCareerShell({ name, portfolio, resume, children }: { name: string; portfolio: boolean; resume: boolean; children: React.ReactNode }) {
  return <div className="public-career mx-auto max-w-5xl [overflow-wrap:anywhere] px-5 py-8 sm:px-10"><SkipLink targetId="career-main">본문으로 이동</SkipLink><header className="mb-14 flex flex-wrap items-center justify-between gap-5 border-b pb-6 print:hidden"><span className="text-lg font-semibold tracking-tight">{name}</span><nav aria-label="커리어" className="flex gap-6 text-sm">{portfolio && <Link href="/portfolio" prefetch={false}>포트폴리오</Link>}{resume && <Link href="/resume" prefetch={false}>이력서</Link>}</nav></header><main id="career-main">{children}</main></div>;
}
