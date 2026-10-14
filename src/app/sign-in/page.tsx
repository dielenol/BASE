import { ArrowRight, ArrowUpRight, LockKeyhole } from "lucide-react";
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
  description: "오늘 할 일과 일정, 남겨 둔 기록을 확인하는 개인 공간, BASE.",
};

const EYEBROW = "MY BASE";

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
              <span>BASE</span>
            </div>
            <div className={styles.headerActions}>
              <MotionToggle />
              <Button asChild variant="ghost" className={styles.aboutLink}>
                <Link href="/about">
                  <span className={styles.aboutPrefix}>BASE </span>사용 안내 <ArrowUpRight aria-hidden="true" />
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
                <span>일정과 가계, 공부와 취미까지.</span>
                <span style={{ "--line": 1 } as CSSProperties}>필요할 때 꺼내 볼 내 일상을 모아 둡니다.</span>
              </p>
            </section>

            <div className={styles.accessShell}>
              <span className={styles.accessAura} aria-hidden="true" />
              <section className={styles.access} aria-labelledby="sign-in-title" data-spotlight>
                <span className={styles.accessBeam} aria-hidden="true" />
                <div className={styles.accessPanel}>
                  <div className={styles.accessTopline}>
                    <span className={styles.accessIndex}>내 공간</span>
                    <span className={styles.accessMeta} aria-hidden="true">
                      <LocalClock className={styles.accessClock} />
                      <span className={styles.accessSymbol}>✳</span>
                    </span>
                  </div>
                  <div className={styles.accessBody}>
                    <p className={styles.welcome}><TimeGreeting /></p>
                    <h2 id="sign-in-title">BASE 열기</h2>
                    <p className={styles.accessDescription}>
                      오늘 일정을 확인하고,<br />
                      하던 일을 이어가요.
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
                      <span>등록한 Google 계정으로만 들어올 수 있어요.</span>
                    </div>
                    <div className={styles.permissionNote}>
                      <span className={styles.noteLabel}>캘린더 연동</span>
                      <p>선택한 캘린더의 일정과 작업 시간을 Google Calendar에 동기화합니다.</p>
                    </div>
                  </div>
                </div>
              </section>
            </div>
            <LifeOrbit />
          </main>
        </div>
      </div>

      <div className={styles.shell}>
        <footer className={styles.footer}>
          <p><span>BASE</span> · 개인 공간</p>
          <nav aria-label="서비스 정책">
            <Link href="/privacy">개인정보처리방침</Link>
            <Link href="/terms">서비스 약관</Link>
          </nav>
        </footer>
      </div>
    </LandingMotion>
  );
}
