# BASE

개인 작업, 가족 일정, 시간 블록, 가계 현황, 게임 지식, 학습과 로컬 도구를 한곳에서 운영하는 단일 사용자용 웹/PWA입니다. 프로젝트와 GitHub 저장소 이름은 `BASE`, 루트 패키지 이름은 `base`입니다. 일정의 공식 원본은 Google Calendar이며 TimeTree 연동은 제공하지 않습니다.

기존 배포와 저장 데이터의 호환성을 위해 내부 `@life-os/*` 패키지 네임스페이스, `LIFE_OS_*` 등 환경변수 이름, DB·브라우저 저장소·백업 형식·서비스 간 통신 식별자는 유지합니다. 이 식별자는 프로젝트 표시 이름과 별도로 관리합니다.

## 기술 구성

- Next.js 16 App Router, React 19, TypeScript, Tailwind CSS, shadcn/ui
- Neon 호환 PostgreSQL, Drizzle ORM/SQL migrations
- Auth.js Google OAuth + 이메일 allowlist
- Google Calendar incremental sync/webhook/reconciliation
- Vercel, private Vercel Blob, Web Push

## 로컬 실행

```bash
cp .env.example .env.local
docker compose up -d postgres
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm dev
```

로컬 앱은 다른 프로젝트와 겹치지 않도록 `http://127.0.0.1:43117`에서 실행합니다. E2E 서버는 별도 포트 `43118`을 사용합니다.

Google 자격증명 없이 UI를 확인할 때만 `.env.local`에서 `AUTH_DEV_BYPASS=true`와 `AUTH_DEV_EMAIL`을 설정합니다. 이 우회는 production에서 무시됩니다.

## 운영 데이터로 로컬 DB 갱신

`.env.production-source.local`의 운영 DB를 읽기 전용 원본으로 사용해 `.env.local`의 개발 DB를 갱신할 수 있습니다. 먼저 변경 예정 건수를 확인한 뒤 명시적으로 적용합니다.

```bash
pnpm db:clone:production
pnpm db:clone:production -- --apply
```

복제는 운영 계정 한 명의 코어 데이터를 트랜잭션으로 교체하며, 운영 연동을 실수로 실행하지 않도록 Google OAuth 토큰, Calendar sync token·webhook·mutation queue, Push 구독·발송 이력, 백업 메타데이터는 복사하지 않습니다. 운영과 로컬이 같은 DB이거나 스키마가 다르면 실행을 중단합니다.

## 필수 환경 변수

`DATABASE_URL`, `AUTH_SECRET`, `AUTH_URL`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `ALLOWED_GOOGLE_EMAIL`, `TOKEN_ENCRYPTION_KEY`, `APP_URL`을 Vercel 환경별로 설정합니다. 비밀값은 `.env.local` 또는 Vercel 환경변수에만 저장하며 `NEXT_PUBLIC_` 접두사를 사용하지 않습니다. 전체 목록은 `.env.example`을 참고하세요.

## Google Calendar 준비

1. Google Calendar UI에서 `가족` 캘린더를 만들고 배우자에게 수정 권한을 부여합니다.
2. Google Cloud OAuth 동의 화면과 Web application client를 만들고 callback에 `/api/auth/callback/google`을 등록합니다.
3. Calendar API를 활성화합니다. 앱은 calendar list 읽기, event 편집, 앱 전용 캘린더 생성 범위만 요청합니다.
4. Settings에서 `가족`, 작업용 캘린더(기본 이름 `Life OS`), 표시할 개인/업무 캘린더를 선택하고 최초 동기화를 실행합니다.
5. 개발 테스트 후 OAuth 프로젝트를 production 상태로 전환합니다. 테스트 상태의 refresh token은 Calendar scope 사용 시 7일 만료될 수 있습니다.

## 기존 가계부 이전

기본 원본은 `../household-ledger/data/ledger.sqlite`입니다. 실제 DB를 저장소에 복사하지 않습니다.

```bash
pnpm ledger:migrate -- --source ../household-ledger/data/ledger.sqlite
pnpm ledger:verify -- --source ../household-ledger/data/ledger.sqlite
```

마이그레이션은 원본 ID와 날짜를 보존하며 동일 원본을 재실행해도 중복되지 않습니다. 검증 보고서가 레코드 수와 월별 집계 차이를 모두 0으로 확인한 뒤에만 기존 앱을 읽기 전용으로 전환하세요.

## 학습 통합

AX Learning OS의 수업, 주차별 실습, 코딩 테스트, 과제와 회고는 `/learning`에서 실행합니다. BASE의 로그인·화면·DB를 공유하며, 수업에서 학습 계획을 할 일에 추가하고 오늘/주간 회고에서 학습 시간을 확인합니다.

학습 콘텐츠와 독립 실습은 `learning/` 패키지에 있습니다. 앱 실행·DB migration은 이 저장소 루트에서 진행합니다. 기존 학습 기록 이전과 복구는 [학습 통합 운영 안내](docs/learning-integration.md)를 따르세요.

## 품질 게이트

통합/E2E 테스트는 실제 개인 데이터를 건드리지 않도록 이름이 `_test` 또는 `_e2e`로 끝나는 별도 PostgreSQL DB만 허용합니다. 해당 DB에 migration과 seed를 먼저 적용하세요.

```bash
export TEST_DATABASE_URL=postgresql://life_os:life_os@127.0.0.1:55432/life_os_test
DATABASE_URL=$TEST_DATABASE_URL pnpm drizzle-kit migrate
DATABASE_URL=$TEST_DATABASE_URL pnpm tsx scripts/seed.ts

pnpm check
pnpm learning:test:browser
pnpm test:e2e
```

## 배포 순서

가짜 캘린더 → 개인 캘린더 → 테스트용 가족 캘린더 → 배우자 수정 확인 → 실제 `가족` 캘린더 순서로 전환합니다. TimeTree와는 최소 일주일 병행한 뒤 새 입력을 중단하고 과거 기록 열람용으로 남깁니다.
