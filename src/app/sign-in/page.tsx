import { CalendarDays, CheckCircle2, Clock3 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { signIn } from "@/auth";
import { Button } from "@/components/ui/button";
import { isDevelopmentBypassEnabled } from "@/lib/env";

export const metadata: Metadata = { title: "로그인" };

export default function SignInPage() {
  const bypass = isDevelopmentBypassEnabled();
  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.1fr_0.9fr]">
      <section className="hidden bg-[#171717] p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="flex items-center gap-3 text-sm font-semibold">
          <span className="grid size-9 place-items-center rounded-xl bg-white text-xs text-black">LO</span>
          Life OS
        </div>
        <div className="max-w-xl">
          <p className="mb-4 text-xs font-semibold uppercase tracking-[0.22em] text-violet-300">Your days, in one place</p>
          <h1 className="text-5xl font-semibold leading-[1.08] tracking-[-0.055em]">
            할 일과 가족 일정이<br />같은 하루를 보도록.
          </h1>
          <div className="mt-10 grid grid-cols-3 gap-3 text-xs text-white/60">
            <span className="flex items-center gap-2"><CheckCircle2 className="size-4 text-violet-300" /> GTD</span>
            <span className="flex items-center gap-2"><Clock3 className="size-4 text-violet-300" /> 타임블록</span>
            <span className="flex items-center gap-2"><CalendarDays className="size-4 text-violet-300" /> 가족 캘린더</span>
          </div>
        </div>
        <p className="text-xs text-white/40">Private · Single account · Google Calendar source of truth</p>
      </section>
      <section className="grid place-items-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <span className="grid size-10 place-items-center rounded-xl bg-foreground text-xs font-bold text-background">LO</span>
          </div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-violet-600">Welcome home</p>
          <h2 className="mt-2 text-3xl font-semibold tracking-[-0.04em]">내 Life OS 열기</h2>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            허용된 Google 계정 하나만 접근할 수 있습니다. Calendar 권한은 가족 일정과 시간 블록 동기화에만 사용합니다.
          </p>
          {bypass ? (
            <Button asChild size="lg" className="mt-8 w-full">
              <Link href="/today">개발 모드로 들어가기</Link>
            </Button>
          ) : (
            <form
              className="mt-8"
              action={async () => {
                "use server";
                await signIn("google", { redirectTo: "/today" });
              }}
            >
              <Button type="submit" size="lg" className="w-full">Google로 계속</Button>
            </form>
          )}
          <p className="mt-5 text-center text-[11px] leading-5 text-muted-foreground">
            TimeTree 연동이나 비공식 API는 사용하지 않습니다.
          </p>
        </div>
      </section>
    </main>
  );
}
