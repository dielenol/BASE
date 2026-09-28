import { ArrowRight, ArrowUpRight, CalendarDays, ListChecks, LockKeyhole, NotebookPen } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties } from "react";

import { signIn } from "@/auth";
import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import { isDevelopmentBypassEnabled } from "@/lib/env";

import { FlowField } from "./flow-field";
import { KineticTitle } from "./kinetic-title";
import styles from "./landing.module.css";
import { LandingMotion, MotionToggle } from "./landing-motion";
import { LifeOrbit } from "./life-orbit";
import { LocalClock, TimeGreeting } from "./local-time";
import { SignInButton } from "./sign-in-button";

export const metadata: Metadata = {
  title: "로그인",
  description: "할 일부터 가족 일정, 가계와 기록까지. 흩어진 하루를 하나의 흐름으로 연결하는 Life OS.",
};

const EYEBROW = "A LITTLE MORE LIFE, A LITTLE LESS NOISE";
const features = [
  { number: "01", icon: ListChecks, title: "생각을 실행으로", description: "할 일과 프로젝트를 오늘의 한 걸음으로." },
  { number: "02", icon: CalendarDays, title: "시간을 여유롭게", description: "집중할 시간과 함께할 시간을 한눈에." },
  { number: "03", icon: NotebookPen, title: "일상을 차곡차곡", description: "가계부터 지식까지, 나만의 기록으로." },
];
const domains = [
  ["TASKS", "할 일"],
  ["CALENDAR", "일정"],
  ["FOCUS", "집중"],
  ["LEDGER", "가계"],
  ["KNOWLEDGE", "지식"],
  ["LEARNING", "학습"],
  ["WORKOUTS", "운동"],
  ["REVIEW", "회고"],
] as const;

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const { error } = await searchParams;
  const bypass = isDevelopmentBypassEnabled();
  return (
    <LandingMotion className={styles.landing}>
      <div className={styles.hero}>
        <FlowField />
        <div className={styles.shell}>
          <header className={styles.header}>
            <div className={styles.brand}>
              <BrandMark className="size-9" />
              <span>Life OS<span className={styles.brandDot}>.</span></span>
            </div>
            <div className={styles.headerActions}>
              <MotionToggle />
              <Button asChild variant="ghost" className={styles.aboutLink}>
                <Link href="/about">
                  <span className={styles.aboutPrefix}>Life OS </span>알아보기 <ArrowUpRight aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </header>

          <main className={styles.main}>
            <section className={styles.intro} aria-labelledby="landing-title">
              <p className={styles.eyebrow}>
                <span className={styles.eyebrowDot} aria-hidden="true" />
                <span className={styles.eyebrowText} style={{ "--chars": EYEBROW.length } as CSSProperties}>
                  {EYEBROW}
                </span>
                <span className={styles.eyebrowCaret} aria-hidden="true" />
              </p>
              <KineticTitle id="landing-title" className={styles.title} />
              <p className={styles.description}>
                <span>해야 할 일도, 하고 싶은 일도.</span>
                <span style={{ "--line": 1 } as CSSProperties}>나를 둘러싼 모든 일상이 자연스럽게 연결되는 곳.</span>
              </p>
              <div className={styles.introNote}>
                <span className={styles.syncGlyph} aria-hidden="true" />
                <span>YOUR LIFE. IN SYNC.</span>
              </div>
            </section>

            <div className={styles.accessShell}>
              <span className={styles.accessAura} aria-hidden="true" />
              <section className={styles.access} aria-labelledby="sign-in-title" data-spotlight>
                <span className={styles.accessBeam} aria-hidden="true" />
                <div className={styles.accessPanel}>
                  <div className={styles.accessTopline}>
                    <span className={styles.accessIndex}>MY PERSONAL SPACE</span>
                    <span className={styles.accessMeta} aria-hidden="true">
                      <LocalClock className={styles.accessClock} />
                      <span className={styles.accessSymbol}>✳</span>
                    </span>
                  </div>
                  <div className={styles.accessBody}>
                    <p className={styles.welcome}><TimeGreeting /></p>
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
                        <Link href="/today">개발 모드로 들어가기 <ArrowRight aria-hidden="true" className={styles.submitArrow} /></Link>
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
                </div>
              </section>
            </div>
            <LifeOrbit />
          </main>
        </div>
      </div>

      <div className={styles.marquee} aria-hidden="true">
        <div className={styles.marqueeTrack}>
          {[0, 1].map((copy) => (
            <div key={copy} className={styles.marqueeGroup}>
              {domains.map(([english, korean]) => (
                <span key={english} className={styles.marqueeItem}>
                  {english}
                  <strong>{korean}</strong>
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      <div className={styles.shell}>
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
    </LandingMotion>
  );
}
