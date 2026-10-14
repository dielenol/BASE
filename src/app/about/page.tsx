import { CalendarDays, ListChecks, LockKeyhole } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PublicSiteShell } from "@/components/public-site-shell";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "사용 안내",
  description: "BASE에 모아 두는 일정과 기록, Google Calendar 연동 안내.",
  robots: { index: true, follow: true },
};

const features = [
  {
    icon: ListChecks,
    title: "할 일과 프로젝트",
    description: "생각난 일은 인박스에 적어 두고, 프로젝트별로 정리하거나 오늘 할 일로 꺼내 봅니다.",
  },
  {
    icon: CalendarDays,
    title: "Google Calendar 동기화",
    description: "선택한 캘린더의 일정을 확인하고 일정과 시간 블록을 Google Calendar에 함께 반영합니다.",
  },
  {
    icon: LockKeyhole,
    title: "내 계정으로만",
    description: "등록한 Google 계정 하나로 사용합니다. 별도의 회원가입이나 다른 사용자 초대는 없습니다.",
  },
];

export default function AboutPage() {
  return (
    <PublicSiteShell>
      <section className="mx-auto grid max-w-6xl gap-10 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:py-28">
        <div>
          <p className="font-mono text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">
            BASE · 사용 안내
          </p>
          <h1 className="mt-4 max-w-3xl text-4xl font-semibold leading-[1.08] tracking-[-0.055em] sm:text-6xl">
            내 일상과 기록을<br />모아 두는 곳.
          </h1>
          <p className="mt-6 max-w-2xl text-base leading-8 text-muted-foreground">
            BASE는 혼자 사용하는 일정·기록 공간입니다. 할 일과 가족 일정, 가계, 공부와 취미 기록을 모아 둡니다.
            일정은 Google Calendar를 기준으로 관리하고, 여기서 변경한 내용도 함께 반영합니다.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link href="/sign-in">BASE 열기</Link>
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
            <p className="font-mono text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">사용 방법</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-[-0.04em]">할 일을 적고, 시간을 정하고.</h2>
          </div>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {features.map(({ icon: Icon, title, description }) => (
              <section key={title} className="rounded-2xl border bg-card p-6">
                <Icon className="size-5 text-foreground" aria-hidden="true" />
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
