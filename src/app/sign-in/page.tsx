import { ArrowDownRight, ArrowRight, ArrowUpRight, CalendarDays, ListChecks, LockKeyhole, NotebookPen } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { signIn } from "@/auth";
import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import { isDevelopmentBypassEnabled } from "@/lib/env";

import styles from "./landing.module.css";
import { LifeOrbit } from "./life-orbit";
import { SignInButton } from "./sign-in-button";

export const metadata: Metadata = {
  title: "로그인",
  description: "할 일부터 가족 일정, 가계와 기록까지. 흩어진 하루를 하나의 흐름으로 연결하는 Life OS.",
};

const features = [
  { number: "01", icon: ListChecks, title: "생각을 실행으로", description: "할 일과 프로젝트를 오늘의 한 걸음으로." },
  { number: "02", icon: CalendarDays, title: "시간을 여유롭게", description: "집중할 시간과 함께할 시간을 한눈에." },
  { number: "03", icon: NotebookPen, title: "일상을 차곡차곡", description: "가계부터 지식까지, 나만의 기록으로." },
];

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const { error } = await searchParams;
  const bypass = isDevelopmentBypassEnabled();
  return (
    <div className={styles.landing}>
      <div className={styles.shell}>
        <header className={styles.header}>
          <div className={styles.brand}>
            <BrandMark className="size-9" />
            <span>Life OS<span className={styles.brandDot}>.</span></span>
          </div>
          <Button asChild variant="ghost" className={styles.aboutLink}>
            <Link href="/about">Life OS 알아보기 <ArrowUpRight aria-hidden="true" /></Link>
          </Button>
        </header>

        <main className={styles.main}>
          <section className={styles.intro} aria-labelledby="landing-title">
            <p className={styles.eyebrow}><span /> A LITTLE MORE LIFE, A LITTLE LESS NOISE</p>
            <h1 id="landing-title" className={styles.title}>
              흩어진 하루를,<br />
              <span>하나의 흐름으로.</span>
            </h1>
            <p className={styles.description}>
              해야 할 일도, 하고 싶은 일도.<br />
              나를 둘러싼 모든 일상이 자연스럽게 연결되는 곳.
            </p>
            <div className={styles.introNote}>
              <ArrowDownRight aria-hidden="true" />
              <span>YOUR LIFE. IN SYNC.</span>
            </div>
          </section>

          <section className={styles.access} aria-labelledby="sign-in-title">
            <div className={styles.accessTopline}>
              <span className={styles.accessIndex}>MY PERSONAL SPACE</span>
              <span className={styles.accessSymbol} aria-hidden="true">✳</span>
            </div>
            <div className={styles.accessBody}>
              <p className={styles.welcome}>반가워요, 다시 여기서.</p>
              <h2 id="sign-in-title">내 Life OS 열기</h2>
              <p className={styles.accessDescription}>
                머릿속은 조금 가볍게,<br />
                오늘은 조금 더 나답게 시작해요.
              </p>
              {error && (
                <div role="alert" className={styles.error}>
                  Google 로그인을 완료하지 못했습니다. 잠시 후 다시 시도해주세요.
                </div>
              )}
              {bypass ? (
                <Button asChild size="lg" className={styles.signInButton}>
                  <Link href="/today">개발 모드로 들어가기 <ArrowRight aria-hidden="true" /></Link>
                </Button>
              ) : (
                <form
                  className={styles.signInForm}
                  action={async () => {
                    "use server";
                    await signIn("google", { redirectTo: "/today" });
                  }}
                >
                  <SignInButton />
                </form>
              )}
              <div className={styles.privateNote}>
                <LockKeyhole aria-hidden="true" />
                <span>오직 나를 위한 프라이빗 워크스페이스</span>
              </div>
              <div className={styles.permissionNote}>
                <span className={styles.noteLabel}>작은 안내</span>
                <p>허용된 Google 계정 하나만 접근할 수 있습니다. Calendar 권한은 가족 일정과 시간 블록 동기화에만 사용합니다.</p>
              </div>
            </div>
            <div className={styles.accessFooter}>
              <span className={styles.smallOrbit} aria-hidden="true" />
              <span>A space for everything that matters.</span>
            </div>
          </section>
          <LifeOrbit />
        </main>

        <section className={styles.features} aria-label="Life OS로 연결되는 일상">
          {features.map(({ number, icon: Icon, title, description }) => (
            <div key={number} className={styles.feature}>
              <div className={styles.featureNumber}>{number}<span /><Icon aria-hidden="true" /></div>
              <h2>{title}</h2>
              <p>{description}</p>
            </div>
          ))}
        </section>
        <footer className={styles.footer}>
          <p>조금 더 나다운 하루. <span>Life OS</span></p>
          <nav aria-label="서비스 정책">
            <Link href="/privacy">개인정보처리방침</Link>
            <Link href="/terms">서비스 약관</Link>
          </nav>
        </footer>
      </div>
    </div>
  );
}
