# Life OS 학습 통합

## 사용자 흐름

Life OS의 **학습** 메뉴(`/learning`)에서 시작 준비, 커리큘럼, 수업, 코딩 테스트, 용어 복습, 과제, 이직 준비, 하드웨어와 학습 회고를 사용한다. Google 로그인과 Life OS 사용자 UUID를 공유한다. 별도 Clerk 로그인이나 별도 학습 서버는 필요 없다.

수업 아래 **Life OS에 학습 계획 추가**에서 날짜와 시간을 정하면 기존 할 일·캘린더에 계획이 생긴다. 동일 수업을 같은 날짜에 다시 추가하면 기존 계획을 안내한다. 할 일 완료는 학습 완료로 자동 변환되지 않는다. 학습 완료에는 수업 확인 문제와 과제 검증이 필요하다.

학습 시간 기록은 오늘과 주간 리뷰의 **학습 요약**에도 표시된다. 주간 리뷰는 선택한 주의 시간을 보여 준다. 수업 복습 수는 완료한 수업만 포함하며, 코딩 복습은 문제별 마지막 시도를 사용한다.

## 코드와 실행 위치

- `src/app/(app)/learning`: Life OS 라우트·레이아웃. 공통 메뉴, 테마와 UI를 사용한다.
- `learning/src`: 학습 도메인 화면·동작. `@learning/*` 별칭을 사용한다.
- `learning/content`: 수업·코딩·커리큘럼·실습 MDX와 JSON.
- `learning/learning-labs`: 학습자가 실행하는 독립 실습. 내부 Next.js 예제는 본 서비스와 별개다.
- `packages/db-schema/src/schema.ts`: Life OS DB에 함께 저장하는 `learning_*` 14개 테이블.
- `drizzle/0019_learning_module.sql`: Life OS의 추가 migration. `learning/drizzle`은 과거 수업 및 migration 테스트용 참조이며 운영 DB에 적용하지 않는다.

기존 AX Learning OS 작업 폴더의 최신 콘텐츠와 실습을 가져왔다. 원본 저장소의 커밋되지 않은 학습 개선도 포함하며 원본 파일과 DB는 변경하지 않는다.

앱 명령은 **Life OS 저장소 루트**에서 실행한다.

```bash
pnpm install --frozen-lockfile
pnpm db:migrate
pnpm dev
```

로컬 주소는 `http://127.0.0.1:43117/learning`이다. 학습 콘텐츠 검사는 `pnpm learning:validate`, 학습 단위·실습 검사는 `pnpm learning:test`, 독립 브라우저 실습 검사는 `pnpm learning:test:browser`이다. 전체 필수 검사는 `pnpm check`와 `pnpm test:e2e`다. 통합/E2E는 별도 `_test` 또는 `_e2e` DB를 준비해야 한다. 학습자가 작성할 TODO 테스트는 `learning`에서 `pnpm test:practice`로 실행하며 작성 전 실패가 정상이다.

AI는 선택 사항이다. `.env.local`에 `AI_GATEWAY_API_KEY`, `AI_MODEL`을 설정하며 서버 상한은 `AI_DAILY_REQUEST_LIMIT`이다. 미설정 시 기본 과제·힌트·검증 안내를 사용한다. AI 판정만으로 학습이 완료되지는 않는다.

## 기존 학습 기록 이전

먼저 원본과 대상 DB를 각각 백업한다. 백업 파일은 개인 기록을 포함하므로 버전 관리에 넣지 않는다. 이 저장소의 `data/`는 Git에서 제외된다. 대상 Life OS에는 사용자 계정이 이미 있어야 한다.

**처음 `/learning`을 열기 전에 이전한다.** 화면을 먼저 열어 기본 학습 프로필이 만들어졌거나 대상에 다른 학습 기록이 있으면 안전하게 중단한다. 자동 병합·덮어쓰기는 하지 않는다.

1. Life OS 루트에서 `pnpm db:migrate`로 대상 스키마를 준비한다.
2. 원본 사용자 ID를 조회한다.

```bash
pnpm exec tsx scripts/import-learning-data.ts \
  --source-env ../ax-fullstack-learning-os/.env.local --list-owners
```

3. 원본 사용자 한 명과 대상 Life OS 사용자 UUID를 명시하고 예상 건수를 확인한다. 아래 식별자는 실제 계정 값으로 바꾼다.

```bash
pnpm exec tsx scripts/import-learning-data.ts \
  --source-env ../ax-fullstack-learning-os/.env.local \
  --target-env .env.local \
  --source-owner SOURCE_OWNER_ID --target-user LIFE_USER_UUID --dry-run
```

4. 매핑과 건수가 맞으면 같은 명령에서 `--dry-run`을 `--apply`로 바꾼다. 완료 후 `--dry-run`을 다시 실행해 `already_imported`와 같은 fingerprint를 확인한다.

원본은 항상 읽기 전용 트랜잭션이다. 대상도 하나의 트랜잭션으로 처리한다. 수업 진도·확인 문제·과제·제출·학습 시간·코딩·회고·AI 이력·이직 사례·용어·역량 증거·조건 활성화의 ID, 시각과 JSON을 보존한다. 다른 원본 소유자는 가져오지 않는다. 같은 원본 소유자를 두 Life OS 계정에 매핑할 수 없다. 이전 결과와 대상이 달라졌다면 재실행을 중단하며 데이터는 그대로 둔다.

## 백업과 복구

Life OS 백업에 학습 데이터 14개 집합이 함께 포함된다. 학습 키가 없는 과거 Life OS 백업은 현재 학습 데이터를 보존한다. 학습 데이터가 일부만 들어 있는 불완전한 백업은 거부한다. 운영→로컬 복제에서도 학습 테이블을 사용자 단위로 복제한다.

이전 직후 문제가 생기면 기존 AX 학습 앱과 원본 DB에서 이전 전 기록을 계속 열람할 수 있다. Life OS에 새로 기록한 내용은 원본 앱으로 역동기화되지 않는다. 복구가 필요하면 이전 전 DB 덤프를 **새 복구 DB**에 먼저 복원하고 건수·사용자 매핑을 확인한다. 현재 Life OS DB를 바로 덮어쓰지 않는다. migration 되돌림을 위해 `learning_*` 테이블을 임의 삭제하지 않는다.

원격 배포 시에도 별도 DB 백업→migration→명시적 사용자 매핑 이전→로그인 후 확인 순서를 따른다. 로컬 통합 완료는 원격 배포나 운영 계정 이전을 의미하지 않는다.

## 이번 로컬 이전 기록 (2026-09-08)

- 원본 `ax_learning_os`의 현재 로컬 소유자 → 기존 `life_os` 로컬 로그인 계정으로 이전했다. 테스트용 소유자 2명은 제외했다.
- 학습 프로필 1건, 진단 1건, 수업 진도 1건, 확인 문제 1건을 이전했다. 나머지 학습 데이터셋은 원본 기준 0건이다.
- 실제 적용 뒤 재실행은 `already_imported`였으며 원본과 대상 fingerprint가 일치했다. 브라우저에서도 이전한 진단 결과와 수업 진도를 확인했다.
- 원본·대상 DB 덤프와 이전 전 대상 환경 파일은 로컬의 `data/learning-integration-backups/2026-09-08/`에 보관한다. DB 덤프는 PostgreSQL 17 도구로 생성하고 archive 목록을 읽어 확인했다. 이 기록은 백업 복원까지 실행했다는 의미는 아니다.
- 기존 모델명과 요청 상한 설정도 보존했다. AI Gateway 키는 기존 앱과 통합 앱 모두 미설정이며 기본 과제·수동 검증 경로를 확인했다.

브라우저 검사는 전체 286개 항목 중 254개 통과, 8개 실패, 24개 의도적 제외로 시작했다. 실패 원인을 수정한 뒤 관련 52개 항목을 재실행해 48개 통과·3개 제외, 개발 서버 갱신으로 끊긴 1개 요청을 확인했다. 설정을 고정한 새 서버에서 모바일 학습 흐름 5개를 재실행해 모두 통과했다. 전체 실행에서 발견한 실패는 모두 해소했으며, 무관한 통과 범위는 재실행하지 않았다. 제외 항목은 별도 Fold 기기 문맥 또는 데스크톱 전용 상호작용의 중복 실행 방지다.

실제 Google/Clerk 외부 로그인, 실제 AI 제공자 호출, 원격 Neon/Vercel 배포는 이번 로컬 검증 범위에 포함하지 않는다.

최종 변경 상태에서 `pnpm check`를 다시 실행해 공유 패키지 검사, lint, 앱/학습 타입 검사, 앱 337개·DB 통합 132개·학습 261개·Node 실습 57개 테스트, 워커 검사와 프로덕션 빌드가 통과했다. 독립 브라우저 실습 7개 실행 묶음도 통과했다.
