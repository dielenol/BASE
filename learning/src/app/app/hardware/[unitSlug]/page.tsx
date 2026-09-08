import type { Metadata } from "next";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock3,
  ExternalLink,
  LibraryBig,
} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { GlossaryLauncher } from "@learning/components/learning/glossary-explorer";
import { HardwareGlossaryProvider } from "@learning/components/learning/hardware-glossary-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { requireOwnerPage } from "@learning/lib/auth/owner";
import {
  getAdjacentHardwareUnits,
  getHardwareGlossaryForUnit,
  getHardwareUnitById,
  getHardwareUnitBySlug,
} from "@learning/lib/hardware/registry";
import { hardwareAreaLabel } from "@learning/lib/hardware/schemas";

type HardwareUnitPageProps = { params: Promise<{ unitSlug: string }> };

export async function generateMetadata({
  params,
}: HardwareUnitPageProps): Promise<Metadata> {
  const unit = getHardwareUnitBySlug((await params).unitSlug);
  return unit
    ? { title: unit.metadata.title, description: unit.metadata.summary }
    : {};
}

export default async function HardwareUnitPage({
  params,
}: HardwareUnitPageProps) {
  await requireOwnerPage();
  const { unitSlug } = await params;
  const unit = getHardwareUnitBySlug(unitSlug);
  if (!unit) notFound();

  const adjacent = getAdjacentHardwareUnits(unit.metadata.id);
  const unitTerms = getHardwareGlossaryForUnit(unit.metadata.id);
  const prerequisites = unit.metadata.prerequisites
    .map((id) => getHardwareUnitById(id))
    .filter((entry) => entry !== undefined);

  return (
    <HardwareGlossaryProvider entries={unitTerms}>
      <div className="mx-auto max-w-6xl">
        <Link
          href="/learning/hardware"
          className="mb-7 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> 컴퓨터 하드웨어
        </Link>

        <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_19rem]">
          <article className="min-w-0">
            <header className="border-b border-border pb-8">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">
                  {String(unit.metadata.order).padStart(2, "0")}
                </Badge>
                <Badge variant="outline">
                  {hardwareAreaLabel[unit.metadata.area]}
                </Badge>
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Clock3 className="size-3.5" />{" "}
                  {unit.metadata.estimatedMinutes}분
                </span>
              </div>
              <h1 className="mt-5 text-balance text-3xl font-semibold tracking-[-0.04em] sm:text-4xl">
                {unit.metadata.title}
              </h1>
              <p className="mt-4 max-w-3xl text-base leading-7 text-muted-foreground">
                {unit.metadata.summary}
              </p>
              {prerequisites.length ? (
                <p className="mt-4 text-xs leading-5 text-muted-foreground">
                  먼저 읽기 ·{" "}
                  {prerequisites.map((entry, index) => (
                    <span key={entry.metadata.id}>
                      {index > 0 ? ", " : ""}
                      <Link
                        href={`/learning/hardware/${entry.metadata.slug}`}
                        className="text-primary underline underline-offset-4"
                      >
                        {entry.metadata.title}
                      </Link>
                    </span>
                  ))}
                </p>
              ) : null}
              <GlossaryLauncher className="mt-5 xl:hidden" />
            </header>

            <section
              aria-labelledby="hardware-outcomes"
              className="my-8 rounded-xl border border-primary/20 bg-primary/6 p-5"
            >
              <h2 id="hardware-outcomes" className="text-sm font-medium">
                이 단원을 마치면
              </h2>
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {unit.metadata.outcomes.map((outcome) => (
                  <li
                    key={outcome}
                    className="flex gap-2 text-sm text-muted-foreground"
                  >
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
                    {outcome}
                  </li>
                ))}
              </ul>
            </section>

            <div className="lesson-prose">
              <unit.Content />
            </div>

            <Separator className="my-10" />
            <section aria-labelledby="hardware-resources">
              <h2 id="hardware-resources" className="text-lg font-medium">
                공식 자료로 더 확인하기
              </h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {unit.metadata.resources.map((resource) => (
                  <a
                    key={resource.url}
                    href={resource.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between gap-3 rounded-lg border border-border p-4 text-sm transition-colors hover:border-primary/25 hover:bg-card"
                  >
                    {resource.title}
                    <ExternalLink className="size-4 shrink-0 text-muted-foreground" />
                  </a>
                ))}
              </div>
            </section>

            <nav
              aria-label="이전 및 다음 단원"
              className="mt-12 grid gap-3 sm:grid-cols-2"
            >
              {adjacent.previous ? (
                <Button
                  asChild
                  variant="outline"
                  className="h-auto justify-start p-4"
                >
                  <Link
                    href={`/learning/hardware/${adjacent.previous.metadata.slug}`}
                  >
                    <ArrowLeft />
                    <span className="text-left">
                      <span className="block text-[10px] text-muted-foreground">
                        이전
                      </span>
                      {adjacent.previous.metadata.title}
                    </span>
                  </Link>
                </Button>
              ) : (
                <span />
              )}
              {adjacent.next ? (
                <Button
                  asChild
                  variant="outline"
                  className="h-auto justify-end p-4"
                >
                  <Link href={`/learning/hardware/${adjacent.next.metadata.slug}`}>
                    <span className="text-right">
                      <span className="block text-[10px] text-muted-foreground">
                        다음
                      </span>
                      {adjacent.next.metadata.title}
                    </span>
                    <ArrowRight />
                  </Link>
                </Button>
              ) : null}
            </nav>
          </article>

          <aside className="space-y-4 xl:sticky xl:top-8 xl:self-start">
            <Card className="hidden border-primary/15 bg-card/65 xl:flex">
              <CardHeader>
                <div className="mb-2 grid size-9 place-items-center rounded-lg bg-primary/10 text-primary">
                  <LibraryBig className="size-4" />
                </div>
                <CardTitle className="text-base">하드웨어 용어집</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-xs leading-5 text-muted-foreground">
                  본문의 밑줄 친 용어를 누르면 정의와 확인 위치가 바로 열립니다.
                </p>
                <GlossaryLauncher />
              </CardContent>
            </Card>
            <Card className="bg-card/65">
              <CardHeader>
                <CardTitle className="text-base">
                  이 단원이 책임지는 용어 {unitTerms.length}개
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="flex flex-wrap gap-1.5">
                  {unitTerms.map((entry) => (
                    <li key={entry.id}>
                      <Badge variant="outline" className="font-normal">
                        {entry.term}
                      </Badge>
                    </li>
                  ))}
                </ul>
                <Button asChild variant="outline" className="mt-4 w-full">
                  <Link href="/learning/hardware/glossary">
                    전체 용어집 <ArrowRight />
                  </Link>
                </Button>
              </CardContent>
            </Card>
            <Card className="bg-card/40 shadow-none">
              <CardContent className="p-5 text-xs leading-5 text-muted-foreground">
                <p className="font-medium text-foreground">완료 원칙</p>
                <p className="mt-2">
                  이 트랙은 진도를 저장하지 않습니다. 완료 증거는 독립 실습에서
                  만든, 측정 조건까지 적힌 관찰 기록입니다.
                </p>
              </CardContent>
            </Card>
          </aside>
        </div>
      </div>
    </HardwareGlossaryProvider>
  );
}
