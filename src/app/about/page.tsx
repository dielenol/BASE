import { CalendarDays, ListChecks, LockKeyhole } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PublicSiteShell } from "@/components/public-site-shell";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "서비스 소개",
  description: "할 일, 시간 블록, 가족 일정을 Google Calendar와 함께 관리하는 개인용 Life OS",
  robots: { index: true, follow: true },
};

const features = [
  {
    icon: ListChecks,
    title: "할 일과 프로젝트",
    description: "인박스에서 할 일을 정리하고 프로젝트와 오늘의 실행 계획으로 연결합니다.",
  },
  {
    icon: CalendarDays,
    title: "Google Calendar 동기화",
    description: "선택한 캘린더의 일정을 확인하고 일정과 시간 블록을 Google Calendar에 함께 반영합니다.",
  },
  {
    icon: LockKeyhole,
    title: "개인 계정 중심",
    description: "허용된 Google 계정만 로그인할 수 있으며 OAuth 토큰은 서버에서 암호화해 저장합니다.",
  },
];

export default function AboutPage() {
  return (
    <PublicSiteShell>
      <section className="mx-auto grid max-w-6xl gap-10 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:py-28">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-violet-600 dark:text-violet-300">
            Personal productivity system
          </p>
          <h1 className="mt-4 max-w-3xl text-4xl font-semibold leading-[1.08] tracking-[-0.055em] sm:text-6xl">
            하루의 일과 일정을<br />한곳에서 운영합니다.
          </h1>
          <p className="mt-6 max-w-2xl text-base leading-8 text-muted-foreground">
            Life OS는 할 일, 프로젝트, 시간 블록, 가족 일정을 하나의 흐름으로 관리하는 개인용 웹 서비스입니다.
            Google Calendar를 일정의 기준으로 사용해 앱에서 확인하고 변경한 내용을 동기화합니다.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link href="/sign-in">Life OS 로그인</Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/privacy">Google 데이터 사용 확인</Link>
            </Button>
          </div>
        </div>
        <div className="rounded-3xl border bg-card p-6 shadow-sm sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Google 연동 범위</p>
          <h2 className="mt-3 text-2xl font-semibold tracking-[-0.035em]">일정 관리에 필요한 권한만 요청합니다.</h2>
          <ul className="mt-6 space-y-4 text-sm leading-6 text-muted-foreground">
            <li className="rounded-xl bg-muted/70 p-4"><strong className="text-foreground">계정 정보</strong><br />로그인과 허용 계정 확인에 사용합니다.</li>
            <li className="rounded-xl bg-muted/70 p-4"><strong className="text-foreground">캘린더 목록</strong><br />사용자가 표시할 캘린더를 선택하는 데 사용합니다.</li>
            <li className="rounded-xl bg-muted/70 p-4"><strong className="text-foreground">캘린더 일정</strong><br />일정을 조회하고 사용자가 요청한 생성·수정·삭제를 동기화하는 데 사용합니다.</li>
          </ul>
        </div>
      </section>

      <section className="border-t bg-muted/35">
        <div className="mx-auto max-w-6xl px-5 py-14 sm:px-8 sm:py-20">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-violet-600 dark:text-violet-300">Core workflow</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-[-0.04em]">계획부터 실행까지 같은 맥락으로</h2>
          </div>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {features.map(({ icon: Icon, title, description }) => (
              <section key={title} className="rounded-2xl border bg-card p-6">
                <Icon className="size-5 text-violet-600 dark:text-violet-300" aria-hidden="true" />
                <h3 className="mt-5 font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
              </section>
            ))}
          </div>
        </div>
      </section>
    </PublicSiteShell>
  );
}
