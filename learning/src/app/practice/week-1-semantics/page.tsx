import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "시맨틱 HTML 관찰 실습",
  description:
    "Week 1 시맨틱 HTML 레슨에서 동일한 구조를 반복 관찰하기 위한 고정 실습 페이지",
  robots: { index: false, follow: false },
};

export default function WeekOneSemanticsPracticePage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <a
        href="#practice-main"
        className="sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:not-sr-only focus:rounded-lg focus:bg-background focus:px-4 focus:py-3 focus:text-sm focus:font-medium focus:shadow-xl focus:outline-2 focus:outline-offset-2 focus:outline-primary"
      >
        본문으로 건너뛰기
      </a>

      <header className="border-b border-border bg-card/50">
        <div className="mx-auto flex max-w-5xl flex-col gap-4 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <Link
            href="/learning/practice/week-1-semantics"
            className="w-fit text-base font-semibold tracking-tight text-foreground underline-offset-4 hover:underline"
          >
            AX Learning OS 실습
          </Link>
          <nav aria-label="실습 페이지 내비게이션">
            <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
              <li>
                <a
                  href="#overview"
                  className="underline-offset-4 hover:text-foreground hover:underline"
                >
                  학습 개요
                </a>
              </li>
              <li>
                <a
                  href="#observation-form"
                  className="underline-offset-4 hover:text-foreground hover:underline"
                >
                  관찰 양식
                </a>
              </li>
            </ul>
          </nav>
        </div>
      </header>

      <main
        id="practice-main"
        tabIndex={-1}
        className="mx-auto max-w-5xl px-5 py-12 focus:outline-none sm:px-8 sm:py-16"
      >
        <section id="overview" aria-labelledby="overview-title">
          <p className="font-mono text-xs font-medium tracking-[0.18em] text-primary uppercase">
            Week 1 · fixed fixture
          </p>
          <h1
            id="overview-title"
            className="mt-4 max-w-3xl text-4xl font-semibold tracking-[-0.045em] text-balance sm:text-5xl"
          >
            시맨틱 HTML 관찰 실습
          </h1>
          <p className="mt-6 max-w-2xl text-base leading-7 text-muted-foreground">
            레슨의 절차를 반복해도 같은 요소를 찾을 수 있도록 만든 고정
            페이지입니다. Elements 패널과 Accessibility 영역에서 요소의 이름,
            역할, 상태를 확인하세요.
          </p>
          <p className="mt-5 text-sm">
            <Link
              href="/learning"
              className="font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
            >
              학습 대시보드로 돌아가기
            </Link>
          </p>
        </section>

        <section
          aria-labelledby="structure-title"
          className="mt-14 border-t border-border pt-10"
        >
          <h2
            id="structure-title"
            className="text-2xl font-semibold tracking-tight"
          >
            관찰할 문서 구조
          </h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <article className="rounded-xl border border-border bg-card/55 p-5">
              <h3 className="font-medium">Landmark와 heading</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                header, 이름 있는 nav, main, footer와 순서가 이어지는 heading을
                접근성 트리에서 비교합니다.
              </p>
            </article>
            <article className="rounded-xl border border-border bg-card/55 p-5">
              <h3 className="font-medium">이름과 역할</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                link, form control, button의 accessible name과 native role을
                확인합니다.
              </p>
            </article>
          </div>

          <details className="mt-6 rounded-xl border border-border bg-card/40 px-5 py-4">
            <summary className="cursor-pointer font-medium text-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary">
              검증 기준 보기
            </summary>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-6 text-muted-foreground">
              <li>Tab 순서가 시각적 읽기 순서와 일치합니다.</li>
              <li>각 landmark와 control의 이름과 역할을 설명할 수 있습니다.</li>
              <li>focus 표시를 제거한 전후 차이를 관찰하고 원상 복구합니다.</li>
            </ul>
          </details>
        </section>

        <section
          id="observation-form"
          aria-labelledby="observation-form-title"
          className="mt-14 border-t border-border pt-10"
        >
          <h2
            id="observation-form-title"
            className="text-2xl font-semibold tracking-tight"
          >
            관찰 양식
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
            이 양식은 서버에 데이터를 저장하지 않습니다. 제출하면 같은 URL의
            query string만 갱신됩니다. 실제 개인정보 대신{" "}
            <code className="font-mono text-xs text-foreground">
              learner@example.com
            </code>{" "}
            같은 예시 주소를 사용하세요.
          </p>

          <form
            action="/learning/practice/week-1-semantics"
            method="get"
            className="mt-6 max-w-xl rounded-xl border border-border bg-card/55 p-5 sm:p-6"
          >
            <div>
              <label
                htmlFor="observer-email"
                className="block text-sm font-medium text-foreground"
              >
                관찰자 이메일
              </label>
              <input
                id="observer-email"
                name="observerEmail"
                type="email"
                autoComplete="email"
                required
                placeholder="learner@example.com"
                className="mt-2 min-h-11 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              />
            </div>
            <button
              type="submit"
              className="mt-5 min-h-11 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
            >
              관찰 기록 보내기
            </button>
          </form>
        </section>
      </main>

      <footer className="border-t border-border bg-card/35">
        <div className="mx-auto max-w-5xl px-5 py-8 text-sm text-muted-foreground sm:px-8">
          AX Learning OS · Week 1 재현 실습용 고정 페이지
        </div>
      </footer>
    </div>
  );
}
