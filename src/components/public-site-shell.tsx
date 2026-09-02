import Link from "next/link";
import type { ReactNode } from "react";

import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";

export function PublicSiteShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b bg-background/95">
        <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-3 sm:px-8">
          <Link
            href="/about"
            className="flex items-center gap-3 rounded-lg font-semibold tracking-[-0.02em] outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            aria-label="Life OS 소개"
          >
            <BrandMark className="size-9" />
            Life OS
          </Link>
          <nav className="flex flex-wrap items-center justify-end gap-1" aria-label="공개 페이지">
            <Button asChild variant="ghost" size="sm">
              <Link href="/privacy">개인정보처리방침</Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link href="/terms">서비스 약관</Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/sign-in">로그인</Link>
            </Button>
          </nav>
        </div>
      </header>
      <main>{children}</main>
      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-8 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p>Life OS · 개인용 일정 및 작업 관리 서비스</p>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            <Link className="underline-offset-4 hover:underline" href="/about">서비스 소개</Link>
            <Link className="underline-offset-4 hover:underline" href="/privacy">개인정보처리방침</Link>
            <Link className="underline-offset-4 hover:underline" href="/terms">서비스 약관</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

export function PublicDocument({
  eyebrow,
  title,
  summary,
  effectiveDate,
  children,
}: {
  eyebrow: string;
  title: string;
  summary: string;
  effectiveDate: string;
  children: ReactNode;
}) {
  return (
    <PublicSiteShell>
      <article className="mx-auto max-w-3xl px-5 py-12 sm:px-8 sm:py-16">
        <header className="border-b pb-8">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-violet-600 dark:text-violet-300">
            {eyebrow}
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-[-0.04em] sm:text-4xl">{title}</h1>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-muted-foreground">{summary}</p>
          <p className="mt-4 text-xs text-muted-foreground">시행일: {effectiveDate}</p>
        </header>
        <div className="space-y-10 py-10 text-sm leading-7 [&_a]:font-medium [&_a]:text-violet-700 [&_a]:underline [&_a]:underline-offset-4 dark:[&_a]:text-violet-300 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:tracking-[-0.025em] [&_li]:pl-1 [&_p]:text-muted-foreground [&_ul]:ml-5 [&_ul]:list-disc [&_ul]:space-y-2">
          {children}
        </div>
      </article>
    </PublicSiteShell>
  );
}
