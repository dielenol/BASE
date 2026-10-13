# Life OS 실사용 품질대장

> 이 문서는 Life OS의 현재 실사용 품질 상태를 기록하는 살아있는 문서다.
> 페이지별 기능 구현 이력은 [`docs/product-improvement`](../product-improvement/README.md)에 보존하고, 현재 결함·수용 기준·검증 근거는 이 문서만 기준으로 삼는다.

## 현재 상태

- 단계: 전 화면 감사 이후 핵심 반복 불편 재감사·안정화와 최종 회귀 검증 완료
- 마지막 갱신: 2026-08-05
- 완료 판정: 충족 — 열린 P0/P1/P2 0건
- 완료 조건: 열린 P0/P1 0건, 확인된 P2 해결, 핵심 여정의 데스크톱·모바일 회귀 검증 통과
- 감사 범위: Today, Inbox, Tasks, Projects, Calendar, Ledger, Knowledge, Games, Tools, Review, Settings, sign-in, offline, 404
- 제외 범위: `../toolbox` 제품 자체. Life OS의 Tools 런처와 연결 상태까지만 포함한다.

## 운영 원칙

1. 실제 로컬 데이터는 읽기 전용으로 관찰한다.
2. 생성·수정·삭제와 복원 검증은 `life_os_test` 전용 데이터베이스에서만 수행한다.
3. 전 화면을 한 차례 감사해 목록을 고정한 뒤 심각도 순으로 구현한다. 데이터 손실 가능성이 있는 P0는 즉시 보호 조치한다.
4. 각 항목은 `재현 테스트 → 최소 구현 → 정확성 리뷰 → 범위 리뷰 → 검증 → 대장 갱신 → 분리 커밋` 순서로 닫는다.
5. 기존 내비게이션, 데이터 개념, API 응답 형태는 기본적으로 유지한다. 새 API·스키마가 필요하면 호환성, migration, rollback 기준을 해당 항목에 먼저 기록한다.
6. 품질 상태는 추정으로 닫지 않는다. 수용 기준과 검증 명령이 모두 통과한 항목만 `Verified`로 바꾼다.

## 심각도와 상태

### 심각도

| 등급 | 기준 |
| --- | --- |
| P0 | 데이터 손실, 보안, 금융 또는 백업 손상 |
| P1 | 크래시, 핵심 흐름 차단, 잘못된 상태, migration 실패 |
| P2 | 불명확한 UX, 모바일·접근성 문제, 피드백·복구 경로 누락 |
| P3 | 기능을 막지 않는 시각적 다듬기 |

### 상태

| 상태 | 의미 |
| --- | --- |
| `Audit` | 감사 대상이며 아직 결함 여부를 확정하지 않음 |
| `Audited` | 정적·동적 감사를 완료했고 발견한 결함을 별도 품질 항목으로 고정함 |
| `Open` | 재현되었고 수용 기준을 충족하지 않음 |
| `In progress` | 재현 테스트 또는 구현을 진행 중 |
| `Verified` | 수용 기준과 지정 검증을 모두 통과함 |
| `Deferred` | P3 또는 외부 의존성으로 미뤘으며 이유를 기록함 |

## 기준선

아래 결과는 2026-07-24 전 화면 감사에서 다시 실행한 시작점이다.

| 게이트 | 시작점 | 판정 |
| --- | --- | --- |
| `pnpm lint` | 통과 | 기준선 통과 |
| `pnpm typecheck` | 통과 | 기준선 통과 |
| `pnpm test:coverage` | 32개 파일, 단위 테스트 102개 통과 | 대상 모듈이 제한적이므로 전 제품 보증으로 보지 않음 |
| `TEST_DATABASE_URL=postgresql://life_os:life_os@127.0.0.1:55432/life_os_test pnpm test:integration` | 7개 파일, 통합 테스트 43개 통과 | 기준선 통과 |
| 유효한 테스트 환경값을 사용한 `pnpm build` | 통과 | 로컬 production 환경값이 없으면 실패 |
| `pnpm test:e2e` | 22개 통과, 6개 viewport 조건부 제외, 2개 실패 | 기준선 실패 |

확정된 E2E 실패는 같은 반복 작업 시나리오의 데스크톱·모바일 2건이다. 모바일 Knowledge 장기 여정은 이번 전체 실행에서는 통과했지만, 삭제 직후 이동과 새로고침이 경쟁하는 코드 경로가 남아 있어 결함으로 유지한다. 조건부 제외 6건은 동일 흐름을 중복 실행하지 않기 위한 프로젝트별 분기이며, 핵심 사용자 여정 자체를 제외한 skip은 아니다.

### 2026-07-24 최종 결과

| 게이트 | 최종 결과 | 판정 |
| --- | --- | --- |
| `pnpm lint` | 경고 0건 | 통과 |
| `pnpm typecheck` | route type 생성과 TypeScript 검사 통과 | 통과 |
| `pnpm test:coverage` | 36개 파일, 단위 테스트 116개 통과 | 통과 |
| 선택한 위험 중심 coverage 범위 | statements 91.64%, branches 75.45%, functions 92.64%, lines 92.36% | 임계치 통과 |
| 전용 DB `pnpm test:integration` | 7개 파일, 통합 테스트 44개 통과 | 통과 |
| 유효한 테스트 환경값을 사용한 `pnpm build` | Next.js 16.2.10 production build와 54개 static page 생성 단계 통과 | 통과 |
| 전용 DB `pnpm test:e2e` | 36개 통과, 6개 반대 viewport 조건부 제외, 실패 0개 | 통과 |
| 상위 route 회귀 | 17개 route × 데스크톱·모바일, console/page error 0건, 문서 가로 overflow 0건 | 통과 |

E2E의 조건부 제외 6건은 desktop 전용 5건과 mobile 전용 1건의 반대 프로젝트 실행만 제외한다. 각 테스트는 지정 viewport에서 실행되었고, 핵심 여정의 무조건 skip은 0건이다. 연결된 개인 Chrome에서는 확장 프로그램이 hydration 전에 `style` 속성을 주입해 확장 프로그램 출처의 React 경고가 관찰됐지만, 동일 코드를 깨끗한 Playwright Chrome에서 실행한 상위 route 게이트는 console/page error 0건이었다.

### 2026-08-05 재감사 최종 결과

| 게이트 | 최종 결과 | 판정 |
| --- | --- | --- |
| `pnpm lint` | 경고 0건 | 통과 |
| `pnpm typecheck` | route type 생성과 TypeScript 검사 통과 | 통과 |
| `pnpm test:coverage` | 41개 파일, 단위 테스트 159개 통과 | 통과 |
| 선택한 위험 중심 coverage 범위 | statements 92.74%, branches 78.26%, functions 95%, lines 93.83% | 임계치 통과 |
| 전용 DB `pnpm test:integration` | 7개 파일, 통합 테스트 49개 통과 | 통과 |
| `pnpm build` | Next.js 16.2.10 production build와 55개 static page 생성 단계 통과 | 통과 |
| 전용 DB `pnpm test:e2e` | 44개 통과, 8개 반대 viewport 조건부 제외, 실패 0개 | 통과 |
| 실화면 재검증 | `1440×900`, `390×844`에서 핵심 변경 화면 overflow 없음, 서버 오류 없음 | 통과 |

조건부 제외 8건은 desktop 또는 mobile 전용 시나리오를 반대 프로젝트에서 중복 실행하지 않기 위한 분기다. 핵심 사용자 여정의 무조건 skip은 0건이다. 실화면 재검증은 Today, Tasks와 필터, Task 상세, Projects와 Project 상세, Calendar, Review를 포함했다.

## 감사 범위표

| 영역 | 데스크톱 | 모바일 | 데이터 변경 검증 | 현재 상태 |
| --- | --- | --- | --- | --- |
| Today | 완료 | 완료 | test DB | `Audited` |
| Inbox | 완료 | 완료 | test DB | `Audited` |
| Tasks / Upcoming | 완료 | 완료 | test DB | `Audited` |
| Projects | 완료 | 완료 | test DB | `Audited` |
| Calendar | 완료 | 완료 | test DB | `Audited` |
| Ledger | 완료 | 완료 | test DB | `Audited` |
| Knowledge | 완료 | 완료 | test DB | `Audited` |
| Games | 완료 | 완료 | test DB | `Audited` |
| Tools | 완료 | 완료 | 연결만 확인 | `Audited` |
| Review | 완료 | 완료 | test DB | `Audited` |
| Settings | 완료 | 완료 | test DB | `Audited` |
| sign-in / sign-out | 완료 | 완료 | test DB | `Audited` |
| offline / PWA | 완료 | 완료 | test DB | `Audited` |
| 오류 경계 / 404 | 완료 | 완료 | 불필요 | `Audited` |

실데이터는 읽기 전용으로 데스크톱 `1440×900`, 모바일 `390×844`에서 순회했다. 모든 정상 route가 한국어 제목과 앱 셸을 렌더링했고 문서 단위 가로 overflow는 없었다. 테스트 DB에서 실행한 E2E와 통합 테스트로 생성·수정·삭제·복원 흐름을 분리 검증했다. 감사에서 P0는 발견되지 않았다.

## 품질 항목 요약

| ID | 심각도 | 사용자 여정 | 상태 | 요약 | 커밋 |
| --- | --- | --- | --- | --- | --- |
| Q-001 | P1 | Tasks → 반복 작업 | `Verified` | 새 반복 모드 전환과 단일 열린 회차 E2E 통과 | `15247ee` |
| Q-002 | P1 | Knowledge → 복제·삭제·이동 | `Verified` | 유효한 부모/홈으로 단일 replace, 삭제 route 404 없음 | `2d0d5d8` |
| Q-003 | P1 | 전 route → 오류·404 복구 | `Verified` | 내부 오류 비노출, 재시도·안전 이동과 한국어 404 제공 | `88a3e50` |
| Q-004 | P1 | 클라이언트 mutation → 실패·재시도 | `Verified` | 공용 안전 파싱·상태 오류·네트워크 복구 적용 | `fc1f516`, `5349093`, `0b8b68a`, `096edd6` |
| Q-005 | P2 | Calendar 모바일 → 작업 배치 | `Verified` | 시간표 우선·오늘 자동 노출·후보 접힘·날짜/시각 직접 배치 | `e0647ff`, `13e76c1` |
| Q-006 | P2 | CI·회귀 검증 | `Verified` | 위험 중심 coverage 확대와 전 route 양 viewport 회귀 추가 | `ba049cd` |
| Q-007 | P1 | 배포·기존 DB 업그레이드 | `Verified` | 빈 DB·기존 test DB migration과 핵심 불변식 검증 완료 | `f8d7fb4` |
| Q-008 | P2 | Tasks 목록 → 맥락 파악 | `Verified` | 프로젝트는 폴더 표기, 영역은 명시적 badge로 구분 | `9f6d641` |
| Q-009 | P2 | Task 상세 → 반복 안 함 | `Verified` | 일반·반복 모드 단위 테스트와 양 viewport E2E 통과 | `afcbc59`, `15247ee` |
| Q-010 | P2 | Ledger → 예정·대출 삭제 | `Verified` | 앱 확인창, focus 복원, pending·실패 재시도를 통일 | `dafefcd` |
| Q-011 | P1 | Today → 오늘 할 일·가용 시간 | `Verified` | Inbox와 이미 배치된 작업을 중복 집계하지 않고 계산 불가 상태를 명시 | 이번 안정화 배치 |
| Q-012 | P1 | Calendar → 연결·작업 배치 | `Verified` | 연결·권한·동기화 상태를 구분하고 예상 시간 직접 선택을 의무화 | 이번 안정화 배치 |
| Q-013 | P2 | Today → 현금 전망 | `Verified` | Ledger와 동일한 회계월 말 projection을 공유하고 기준일을 명시 | 이번 안정화 배치 |
| Q-014 | P2 | Tasks → 상세 탐색·편집 | `Verified` | 옵션을 세션 내 재사용하고 모바일 보조 섹션을 단계적으로 노출 | 이번 안정화 배치 |
| Q-015 | P2 | 모바일 핵심 흐름 | `Verified` | 실행 영역 우선, 필터 sheet, 리뷰·프로젝트 위계와 40px 이상 주요 터치 목표 적용 | 이번 안정화 배치 |

## 상세 항목

### Q-001 — 반복 작업 E2E와 실제 제어 흐름 불일치

- 심각도: P1
- 사용자 여정: Tasks → 일반 작업 상세 → 반복 설정 → 회차 완료
- 재현 절차: 전체 E2E에서 데스크톱·모바일의 중첩 일일 반복 시나리오를 실행한다.
- 실제 결과: 테스트가 숨겨진 `주기` 필드를 먼저 조작해 두 시나리오가 확정적으로 실패한다.
- 기대 결과: 기본 상태가 `반복 안 함`임을 확인하고, 반복을 켠 뒤 주기와 시작일을 설정하며, 완료할 때 열린 회차가 하나만 유지된다.
- 수용 기준: 일반·반복 두 모드, 반복 설정 생성·완료·다음 회차 생성이 데스크톱·모바일에서 통과한다.
- 상태: `Verified`
- 검증 명령: `pnpm playwright test tests/e2e/shell.spec.ts --grep "rolls a nested daily routine"`
- 커밋: `15247ee`

### Q-002 — Knowledge 삭제·이동 경쟁 상태

- 심각도: P1
- 사용자 여정: Knowledge → 하위 문서 생성 → 복제 → 삭제 → 부모·홈 이동
- 재현 절차: 모바일 Knowledge 장기 E2E를 반복 실행하고 삭제 직후 URL과 트리 상태를 관찰한다.
- 실제 결과: 삭제 후 삭제된 URL을 새로고침해 404에 머무를 수 있으며, 트리 재렌더 중 클릭 대상이 분리되어 실행마다 다른 지점에서 실패한다.
- 기대 결과: 삭제 성공 후 유효한 부모 또는 Knowledge 홈으로 한 번만 이동하고, 트리 조작 대상이 안정적으로 유지된다.
- 수용 기준: 동일 시나리오를 반복 실행해 삭제된 URL 요청, 기본 404 노출, 분리된 클릭 대상이 발생하지 않는다.
- 상태: `Verified`
- 검증 명령: `pnpm playwright test tests/e2e/knowledge-notebook.spec.ts --project=mobile-chromium --grep "creates and edits" --repeat-each=3`
- 커밋: `2d0d5d8`

### Q-003 — 공용 오류·404 복구 화면 부재

- 심각도: P1
- 사용자 여정: 모든 앱 route → 예기치 않은 오류 또는 존재하지 않는 URL
- 재현 절차: 존재하지 않는 앱 URL을 열고, 테스트용 route 오류를 발생시킨다.
- 실제 결과: `(app)` 오류 경계가 없고 404가 기본 영문 화면으로 노출된다.
- 기대 결과: 내부 오류 내용은 숨기고 한국어 설명, 재시도, Today 또는 안전한 홈 이동을 제공한다.
- 수용 기준: route 오류가 앱 셸을 벗어나지 않으며 재시도가 동작하고, 미등록 URL은 한국어 404와 안전한 이동을 표시한다.
- 상태: `Verified`
- 검증 명령: focused component test, `pnpm typecheck`, 데스크톱·모바일 Playwright
- 커밋: `88a3e50`

### Q-004 — 클라이언트 요청 실패 처리 불일치

- 심각도: P1
- 사용자 여정: 저장·삭제·일괄 변경 → HTTP 오류 또는 네트워크 단절 → 재시도
- 재현 절차: 대표 mutation 요청에 4xx, 5xx, 비 JSON 응답, 네트워크 거절을 주입한다.
- 실제 결과: 일부 컴포넌트가 HTTP 상태만 확인하거나 rejection을 처리하지 않아 미처리 Promise와 멈춘 pending 상태가 가능하다.
- 기대 결과: 공용 요청 처리가 안전한 응답 파싱, HTTP 상태, 네트워크 실패, 사용자용 기본 메시지를 일관되게 제공한다.
- 수용 기준: 대표 mutation 모두 실패 메시지를 표시하고 pending을 해제하며 같은 화면에서 재시도할 수 있다.
- 상태: `Verified`
- 검증 명령: 공용 요청 단위 테스트, 관련 컴포넌트 테스트, `pnpm lint`, `pnpm typecheck`
- 커밋: `fc1f516`, `5349093`, `0b8b68a`, `096edd6`

### Q-005 — 모바일 Calendar 정보 우선순위와 터치 배치

- 심각도: P2
- 사용자 여정: Calendar 모바일 → 오늘 시간표 확인 → 미배치 작업 배치
- 재현 절차: 모바일 viewport에서 배치 후보가 여러 개인 Calendar를 연다.
- 실제 결과: 후보 목록이 시간표보다 먼저 길게 노출되고 드래그 외 배치 경로가 분명하지 않았다. 첫 보강 뒤 실제 모바일 Chrome 점검에서는 주간 표가 월요일부터 열려 오늘 열이 첫 viewport 밖에 남는 문제도 재현됐다.
- 기대 결과: 시간표를 먼저 보여주고 후보는 기본 접힘 패널에서 열며, 날짜·시각을 선택하는 터치 배치 경로를 제공한다.
- 수용 기준: 첫 viewport에서 시간표와 현재 날짜를 확인할 수 있고, 키보드·터치만으로 작업을 지정 시각에 배치할 수 있다.
- 상태: `Verified`
- 검증 명령: Calendar component test, mobile Playwright, 가로 overflow·키보드 focus 수동 확인
- 커밋: `e0647ff`, `13e76c1`

### Q-006 — 회귀 게이트의 skip과 coverage 공백

- 심각도: P2
- 사용자 여정: 변경 배포 전 회귀 검증
- 재현 절차: coverage 설정과 전체 E2E skip 조건을 확인한다.
- 실제 결과: 시작점의 coverage 수집 대상은 일부 domain 파일에 한정됐다. 위험 중심 공용 로직·스키마·Calendar·Ledger·Tasks 모듈로 범위를 넓혀 92.36% line coverage를 확보했고, 17개 상위 route를 양 viewport에서 순회하는 오류·overflow 게이트를 추가했다. E2E의 조건부 제외 6건은 반대 viewport의 중복 실행만 제외하며 각 테스트는 지정 프로젝트에서 실행됐다.
- 기대 결과: 핵심 여정은 최소 한 프로젝트에서 반드시 실행되고, 데스크톱·모바일 차이가 있는 흐름은 양쪽에서 실행되며, 수집 범위와 제외 사유가 제품 위험을 설명할 수 있다.
- 수용 기준: 핵심 여정의 무조건 skip 0건, 양 viewport 핵심 흐름과 최종 E2E 통과, coverage 범위 또는 명시적 위험 근거를 대장에 기록한다.
- 상태: `Verified`
- 검증 명령: `pnpm test:coverage`, `pnpm test:e2e`
- 커밋: `ba049cd`

### Q-007 — migration과 핵심 상태 불변식 재감사

- 심각도: P1
- 사용자 여정: 기존 배포 DB 업그레이드 → 앱 시작 → Calendar·Ledger·반복 작업 사용
- 재현 절차: 기존 스키마 snapshot과 빈 test DB에 migration을 적용한 뒤 앱 조회·mutation을 실행한다.
- 실제 결과: 9개 migration을 빈 `life_os_hardening_test`와 기존 `life_os_test`에 적용했고, 빈 DB의 seed 사용자로 앱 저장소 조회까지 통과했다. 반복 작업 단일 열린 회차, Calendar queue/lease, Ledger import·backup transaction/idempotency도 통합 테스트에서 통과했다.
- 기대 결과: migration이 코드와 함께 배포되고 기존·빈 DB 모두 업그레이드되며 rollback 기준과 상태 불변식이 유지된다.
- 수용 기준: 기존 DB 업그레이드, 빈 DB 적용, 앱 조회, 반복 작업 단일 열린 회차, Calendar queue/lease, Ledger import·backup transaction/idempotency 검증 통과.
- 상태: `Verified`
- 검증 명령: `pnpm exec tsx scripts/migrate.ts`, 빈 DB seed·`listTasks` 조회, `pnpm test:integration`
- 커밋: `f8d7fb4`

### Q-008 — Tasks의 프로젝트·영역 구분 부족

- 심각도: P2
- 사용자 여정: Tasks 목록 → 작업의 프로젝트와 영역 맥락 파악
- 재현 절차: 프로젝트와 영역이 모두 지정된 작업 행을 확인한다.
- 실제 결과: `9f6d641`에서 프로젝트는 폴더 아이콘과 이름, 영역은 `영역 {이름}` 접근성 이름을 가진 별도 badge로 구분되었다.
- 기대 결과: 프로젝트와 영역이 라벨, 아이콘, 구분자 또는 시각적 위계로 명확히 구분된다.
- 수용 기준: 색상만 의존하지 않고 데스크톱·모바일에서 두 메타데이터의 역할을 식별할 수 있으며 긴 이름도 레이아웃을 깨지 않는다.
- 상태: `Verified`
- 검증 명령: Task list component test, desktop/mobile Playwright, 가로 overflow 확인
- 커밋: `9f6d641`

### Q-009 — 일반 작업의 반복 안 함 제어

- 심각도: P2
- 사용자 여정: 일반 작업 상세 → 반복 안 함 확인 → 반복 켜기·끄기
- 재현 절차: 반복 설정이 없는 작업 상세를 열고 반복 섹션의 기본 상태와 제어 가능 여부를 확인한다.
- 실제 결과: `afcbc59`에서 기본 `반복 안 함` 모드와 명시적 전환이 추가됐고, `15247ee`에서 기존 E2E를 새 전환 순서에 맞춰 일반·반복 모드를 함께 검증했다.
- 기대 결과: 일반 작업은 `반복 안 함`으로 명시되고 설정 필드는 숨겨지며, 사용자가 반복을 켠 경우에만 주기·요일 검증이 활성화된다.
- 수용 기준: 반복 안 함 저장, 반복 켜기, 반복 해제, 기존 반복 작업 표시가 컴포넌트와 E2E에서 통과한다.
- 상태: `Verified`
- 검증 명령: `pnpm vitest run src/components/task-detail-sheet.test.ts`, 관련 데스크톱·모바일 E2E
- 커밋: `afcbc59`, `15247ee`

### Q-010 — Ledger 삭제 확인 경험 불일치

- 심각도: P2
- 사용자 여정: Ledger → 현금흐름 예정 항목 또는 반복 대출 → 삭제
- 재현 절차: 예정 항목과 대출 항목의 삭제 버튼을 누른다.
- 실제 결과: 브라우저 기본 `confirm`을 앱 `AlertDialog`로 교체했다. 확정 전 mutation 0건, 키보드 취소 뒤 원래 버튼 focus 복원, 요청 중 중복 방지, 네트워크 실패 뒤 같은 dialog 재시도를 검증했다.
- 기대 결과: 앱 공용 확인 dialog가 삭제 대상과 영향을 설명하고, 취소·삭제 focus와 진행 상태를 일관되게 제공한다.
- 수용 기준: 두 삭제 흐름 모두 키보드로 취소·확정할 수 있고, 확정 전 mutation이 발생하지 않으며 실패 후 dialog 또는 화면에서 재시도할 수 있다.
- 상태: `Verified`
- 검증 명령: 관련 component test, `pnpm typecheck`, desktop/mobile Playwright
- 커밋: `dafefcd`

### Q-011 — Today 집계 의미와 Calendar 중복

- 심각도: P1
- 사용자 여정: Today → 오늘 실행할 작업 확인 → 가용 시간 판단
- 실제 결과: 계획일·마감일이 오늘인 Inbox가 실행 목록에 섞이고, 이미 Calendar에 배치된 작업도 미배치 수요 시간에 다시 포함될 수 있었다. Calendar를 읽을 수 없을 때도 0시간처럼 보일 여지가 있었다.
- 기대 결과: Today에는 실행 가능한 상태만 나오고, 이미 배치된 작업은 남은 수요에서 빠지며, Calendar 상태를 모르면 계산 불가로 표시한다.
- 수용 기준: Inbox 제외, 배치 작업 중복 제외, 연결·권한 실패 시 계산 보류와 복구 경로가 단위·통합·E2E에서 확인된다.
- 상태: `Verified`
- 검증 명령: `pnpm test:coverage`, `pnpm test:integration`, `pnpm test:e2e`

### Q-012 — Calendar 연결 상태와 무음 기본 시간

- 심각도: P1
- 사용자 여정: Calendar → 연결 확인 → 작업을 빈 시간에 배치
- 실제 결과: 미연결·권한 상실·동기화 실패가 충분히 구분되지 않았고, 예상 시간이 없는 작업을 60분으로 조용히 간주할 수 있었다.
- 기대 결과: 사용자가 현재 Calendar 상태와 복구 방법을 알 수 있고, 예상 시간이 없는 작업은 15·30·45·60·90분 또는 직접 입력을 거쳐야 배치된다.
- 수용 기준: 상태별 안내와 쓰기 가능 여부가 일치하고, 시간 선택 전 드래그가 비활성화되며 선택한 시간이 작업 원본을 임의 수정하지 않는다.
- 상태: `Verified`
- 검증 명령: Calendar health·Today component test, 양 viewport Calendar E2E, 실화면 점검

### Q-013 — Today 현금 카드의 예측 기준 불일치

- 심각도: P2
- 사용자 여정: Today → 현금 전망 확인 → Ledger 상세 비교
- 실제 결과: Today와 Ledger가 서로 다른 계산 경로와 모호한 라벨을 사용해 같은 숫자의 기준 시점을 판단하기 어려웠다.
- 기대 결과: 두 화면이 동일한 회계월 말 projection을 사용하고 Today 카드가 기준 시점을 직접 설명한다.
- 수용 기준: 공유 순수 함수의 예정 수입·지출·반복 항목 계산 테스트가 통과하고 Today에 `회계월 말 예상 현금`으로 표시된다.
- 상태: `Verified`
- 검증 명령: `pnpm vitest run src/modules/ledger/cashflow.test.ts`, `pnpm test:coverage`

### Q-014 — Task 상세의 반복 로딩과 모바일 정보 과밀

- 심각도: P2
- 사용자 여정: Tasks → 상세 열기 → 이전·다음 작업 연속 검토
- 실제 결과: 작업 이동마다 동일한 프로젝트·영역·태그·후보 옵션을 다시 요청했고, 모바일에서 기본 정보와 고급 편집 항목이 한꺼번에 노출됐다.
- 기대 결과: 상세 세션에서 공통 옵션은 한 번만 불러오고 다음 작업은 상세 데이터만 갱신하며, 모바일은 기본 정보 이후 메모·분류·하위 작업·반복을 접어 둔다.
- 수용 기준: 두 작업을 연속 탐색할 때 네트워크 요청이 editor 1회와 detail 1회이며, 모바일 보조 섹션은 초기 접힘·데스크톱은 펼침 상태다.
- 상태: `Verified`
- 검증 명령: `pnpm vitest run src/components/task-detail-sheet.test.ts`, 양 viewport E2E와 실화면 점검

### Q-015 — 모바일 핵심 행동의 위계와 터치 접근성

- 심각도: P2
- 사용자 여정: Today·Tasks·Projects·Review 모바일 → 현재 행동 수행
- 실제 결과: 요약 카드가 실행 영역보다 먼저 나오거나 필터가 목록 공간을 차지했고, 일부 작은 버튼·입력의 터치 목표가 40px 미만이었다.
- 기대 결과: 현재 실행 영역을 먼저 보여주고 보조 정보는 접거나 뒤로 보내며, 주요 제어는 40px 이상 터치 목표와 하단 safe area를 지킨다.
- 수용 기준: Today 행동·Project 작업·Review 현재 단계가 요약보다 먼저 나오고, Tasks 필터는 bottom sheet로 열리며, Quick Add와 주요 제어가 하단 내비게이션과 충돌하지 않는다.
- 상태: `Verified`
- 검증 명령: `pnpm test:e2e`, `390×844` 실화면 점검

## 최종 검증 게이트

2026-08-05 안정화 배치에서 다음 게이트를 모두 통과했다.

```text
pnpm lint
pnpm typecheck
pnpm test:coverage
pnpm test:integration
pnpm build
pnpm test:e2e
```

추가 수동 게이트:

- 통과 — 핵심 변경 route의 `1440×900`·`390×844` 실화면 렌더링
- 통과 — 깨끗한 브라우저에서 console error와 page error 0건
- 통과 — 문서 가로 overflow 없음
- 통과 — Calendar 명시적 시간 선택, Task 필터 sheet와 편집기 반응형 정보 위계
- 통과 — 저장 전 변경, pending, 빈 상태, 실패 후 재시도, 화면 이동 중 상태 보존
- 통과 — 사용자 실데이터는 읽기 전용으로 유지하고 mutation 검증은 전용 DB에서만 실행
- 통과 — 기능·테스트·문서 작업을 분리 커밋하고 최종 작업 트리 상태 확인

## 종료 판정과 남은 제한

- 열린 P0/P1/P2는 0건이며 감사에서 별도 P3 결함은 확정되지 않았다.
- coverage 93.83% lines는 전체 `src`가 아니라 실패 영향이 큰 공용 요청, 오프라인 큐, 스키마, Calendar·Knowledge·Ledger·Tasks 순수 로직 범위다. UI와 route 동작은 양 viewport E2E, 서버 저장소와 transaction은 통합 테스트로 보완한다.
- 실제 Google·Push 계정에 파괴적인 쓰기를 수행하지 않았다. Calendar queue/lease·동기화 실패·재시도와 Push 설정 경계는 전용 DB·mock·수동 읽기 전용 점검으로 검증했다.
- 연결된 개인 Chrome의 확장 프로그램 주입 경고는 제품 코드의 열린 결함으로 분류하지 않았다. 같은 화면을 확장 프로그램 없는 E2E Chrome에서 재검증해 오류 0건을 확인했다.

## 2026-10-13 전반 안정화·기능 확장

기준점 `932d1c4`. Toolbox 자체와 개인 실데이터 변경, push·배포는 제외한다. 아래 검증은 `life_os_improvement_test` 전용 PostgreSQL과 mock 외부 서비스에서 수행한다.

| 영역 | 개선 및 회귀 범위 | 상태 |
| --- | --- | --- |
| 빠른 추가·오프라인 | 사용자별 durable 요청 식별자·입력 해시, 응답 유실/동시 재전송의 단일 생성, 사용자별 큐, 실패·대기 표시, 구형 큐 가져오기, 로그아웃 시 보존 | 구현·회귀 검증 완료 |
| Calendar·복구함 | event/block/reminder/intent 원자 저장, pending 합치기, processing 차단, lease/처리 토큰 비교, 원격 snapshot 보호, 412 비교·재편집·재적용·취소, 알 수 없는 operation 거부 | 구현·회귀 검증 완료 |
| 백업 v2 | 신규 데이터·검증된 변경 의도 포함, 실행 lease 제외, 모든 복원 의도 일시 중지, v1 orphan 보호, preview revision 잠금 재검사, 전체 원격 재동기화 예약 | 구현·회귀 검증 완료 |
| 가계부·기존 화면 | 무효한 실제 거래 연결을 planned로 복구, Today 전체 수요/표시 건수 분리·동일 ID 갱신, 상태 전이·필터 URL·프로젝트 실패 상태·계획일 문구 수정 | 구현·회귀 검증 완료 |
| 검색·조회 | 9종 통합 검색과 유형 필터/더 보기/직접 열기, 지식 30개 keyset·microsecond 보존, 게임 통계 DB 집계·요약/선택 상세 분리·schema 재사용 | 구현·회귀 검증 완료 |
| 목표·습관 | 완료 기준·수동 진행·프로젝트 연결, 반복 root 완료 기록 공유, 실제 완료일 중복 제거·취소·다음 주 목표 적용, 관계만 삭제/복구 | 구현·회귀 검증 완료 |
| 리포트·계획 지원 | 동일 길이 기간 비교·예상/실제 시간 구분·원본 연결·기록 없음 표시, 규칙 기반 빈 시간 제안, 서명된 미리보기·소유권/기간/변경 검사·원자적 선택 적용·멱등 재시도 | 구현·회귀 검증 완료 |

성능 fixture 실측(로컬 PostgreSQL, warmup 1회 후 3회 중앙값; 절대 시간은 환경에 따라 달라진다):

| 대상 | 관측 결과 |
| --- | --- |
| 게임 500개 | 전체 응답 18,592,893B → 요약 111,393B + 선택 상세 37,183B(약 99.2% 감소). 요약 120.28ms, 상세 3.14ms. 스키마 재사용 33.46ms / 행별 생성 494.39ms |
| 문서 100 / 1,000 / 5,000개 | 첫 응답 항상 30개·18,389B, DB 31행·14,967B. 중앙값 4.68 / 2.00 / 1.70ms. 인덱스 전 5,000개 13.93ms. 최종 EXPLAIN은 모두 Index Scan → Limit, 실제 31행 |
| 검색 10,000개 | 첫 응답 30개·4,520B, DB 31행·1,945B. 중앙값 7.75ms. 부분 문자열 검색의 스캔 비용은 데이터 크기에 따라 증가하나 본문/전체 데이터는 전송하지 않음 |

재현: `NODE_OPTIONS=--conditions=react-server TEST_DATABASE_URL=<전용 DB> DATABASE_URL=<동일 DB> pnpm exec tsx scripts/benchmark-query-performance.ts`. 문서만 재검사하려면 `--documents-only`. fixture는 별도 사용자 아래 생성하고 종료 시 삭제한다.

독립 읽기 전용 reviewer는 정확히 1명 실행했다. 수용한 지적은 v1 삭제 tombstone 보호, 하위 작업을 가진 습관 완료 확인, 오래된 Calendar sync 실패의 lease fence다. 각 지적의 집중 회귀를 추가했고 Calendar·백업 29개, 습관 완료 확인 3개를 통과했다. 추가 reviewer는 실행하지 않았다.

전체 회귀에서 발견한 가계부 일괄 분류의 추가 N+1 조회도 수정했다. 연결 자격이 변하지 않는 500개 분류 변경은 기존 6개 쿼리를 유지하며, 자격을 잃는 현금 예정 연결은 한 번의 조회·한 번의 갱신으로 복구한다. `ledger-performance`·`ledger-improvements` 18개 회귀를 통과했다.

Calendar 대기열은 DB timestamp의 microsecond 정밀도와 앱 시계 차이로 실행 대상이 누락되지 않도록 DB 시각으로 처리 가능 여부를 판단한다. 앱 시계를 1초 늦춘 회귀와 기존 Calendar mirror 검사를 포함한 39개를 통과했다.

검증 중 저장 공간 부족(`ENOSPC`)과 Docker PostgreSQL 연결 거부가 발생했다. 이는 환경 실패로 분류했다. 비활성 Next 빌드 캐시를 정리하고, 개인 데이터와 Docker 볼륨을 보존한 채 별도 포트의 임시 PostgreSQL 17.11에 전체 마이그레이션을 적용해 검증을 재개했다. 검증 종료 후 임시 DB를 정상 종료하고 합성 데이터 디렉터리를 정리했다. 테스트 서버 43118과 DB 55433 포트의 종료도 확인했다.

브라우저 회귀에서 게임 저장·삭제 뒤 뒤로 가기 시 허브 수치가 오래된 상태로 복원되는 문제를 수정했다. 성공한 mutation 후 라우터를 갱신하되 수동 새로고침은 요약 API 1회로 유지한다. 운영 빌드의 숨은 streaming 사본을 함께 선택하던 기존 E2E는 실제 main 영역으로 한정하고, 새 메뉴·검색 보조 정보·동기화 상태에 맞게 기대값을 갱신했다. 수동 새로고침의 RSC 검사는 trace에서 확인한 `next-router-prefetch: 1` 메타데이터 사전 로딩만 제외하며, 실제 refresh 요청과 요약 API 중복 호출은 계속 실패로 판정한다.

완료 검증 기록:

- `pnpm check` 통과: schema·lint·typecheck, 앱 850개, 전용 DB 통합 281개, 학습 411개와 실습 84개, notification-core 14개, Worker 단위 47개·DB 통합 17개, 운영 빌드와 학습 콘텐츠 검사. 정해진 핵심 로직 범위의 coverage는 statements 94.69%, branches 83.69%, functions 96.88%, lines 96.03%다(전체 src coverage가 아님).
- `pnpm learning:test:browser` 통과: 8개 실습의 실제 브라우저 흐름과 접근성 검사.
- 검색 새로고침·완료 작업 정렬 회귀는 데스크톱·모바일에서 각각 3회, 총 12회 반복 통과했다. 추가 본문 선택자 보정 파일의 ESLint와 전체 TypeScript 검사도 통과했다. 제품 코드가 바뀌지 않아 기존 `pnpm check` 결과를 재사용했다.
- 전체 Playwright E2E 484개 항목을 실행했다. 마지막 전체 실행은 401개 통과, 숨은 streaming 사본을 고른 테스트 오탐 8개, 해당 직렬 묶음의 후속 미실행 2개, 기기별 중복 범위 제외 73개였다. 오탐이 있던 7개 파일의 본문 선택자를 수정하고 파일 전체를 두 묶음으로 재실행해 각각 46개·36개가 모두 통과했다. 화면 전환 로딩 표시·토스트·portal은 본문 밖의 기존 범위를 유지했다.
- 최종 E2E 근거는 **전체 실행 + 영향 파일 재실행**이다. 로그의 프로젝트·파일·테스트명으로 중복을 제거하면 실행 대상 411개 전부에 통과 근거가 있으며, 원래 기기별 제외 73개만 남는다. 마지막 전체 명령 자체가 exit 0이었던 것으로 기록하지 않는다. 제품 코드는 동일하므로 나머지 통과 결과를 재사용했다.
- 보정 후 실행 명령: `pnpm test:e2e learning/tests/e2e/learning-drafts.spec.ts tests/e2e/growth-reports.spec.ts tests/e2e/hardening.spec.ts tests/e2e/ui-layout.spec.ts tests/e2e/weekly-review.spec.ts` 및 `pnpm test:e2e tests/e2e/shell.spec.ts tests/e2e/page-guide.spec.ts`.
- Galaxy Z Fold cover 344×882·main 768×882에서 목표 입력, 리포트, 복구함 스크린샷 6장을 확인했다. 키보드·focus 복원·저장 중 disabled·실패 재시도·가로 넘침을 검증했다. 실제 휴대폰 기기가 아닌 Chromium device emulation 결과다.

검증에 사용한 DB와 외부 서비스는 합성 데이터·mock 전용이다. 실제 Google·Push 쓰기는 수행하지 않았다. 운영 마이그레이션과 Worker 권한 변경, push·배포는 수행하지 않았다. 운영 반영 시 Worker는 `external_events`, `calendar_mutation_queue`의 SELECT 권한과 schema/앱 코드가 함께 갱신되어야 한다(`docs/notifications-worker.md`).

## 2026-10-13 배포 전 추가 리뷰

사용자의 추가 리뷰·검증·push·배포 요청으로 `bf2a828..ccb7277`을 읽기 전용 reviewer 한 명이 다시 검토했다. Calendar 의도를 claim한 처리기가 lease 획득 전에 복원과 겹치면, 복원된 일시정지 의도를 기존 처리기가 원격에 전송할 수 있는 P1 경합을 확인했다.

- 복원은 기존 테이블 잠금 안에서 해당 사용자의 `processing` 의도 또는 활성 Calendar lease를 확인하고, 있으면 모든 쓰기 전에 `409 BACKUP_CALENDAR_BUSY`로 중단한다. 오래된 `processing`도 진행 중인 원격 요청을 배제할 수 없으므로 보호한다. 큐 처리가 끝난 뒤 새 미리보기로 다시 복원할 수 있다.
- Calendar 처리기는 lease 획득 직후 status·처리 토큰·lease를 다시 확인한다. 취소되거나 대체된 claim은 원격 호출 없이 `superseded`로 끝내며, 원격 응답 이후의 기존 검사도 유지한다.
- 전용 PostgreSQL 17과 mock Google을 사용한 Calendar·백업 통합 4파일 62개가 통과했다. claim 직후 정지 → 복원 거부와 데이터 보존 → 처리 완료 → 새 미리보기에서 일시정지 복원, 오래된 claim, 다른 사용자 격리, 대체된 토큰의 원격 호출 0회를 검증했다. 대상 ESLint와 diff 공백 검사도 통과했다.
- 운영 DB의 기존 `life_os_worker` role에 두 테이블의 `SELECT` 권한이 없음을 확인하고 배포 사전 조치로 추가했다. 두 테이블 모두 `SELECT=true`, `INSERT/UPDATE/DELETE=false`를 트랜잭션 안에서 검증했다. 개인 업무 데이터는 변경하지 않았다.

수정 후 `pnpm check` 전체가 통과했다. schema·lint·typecheck, 앱 850개, DB 통합 288개, 학습 411개·실습 84개, notification-core 14개, Worker 단위 47개·DB 통합 17개, 운영 빌드를 포함한다. 이번 수정은 서버 동시성 경로에 한정되므로 기존 데스크톱·Galaxy Z Fold 실제 렌더링 및 E2E 근거를 재사용한다. push 이후 GitHub `quality`의 전체 브라우저 E2E, Vercel Deployment Checks와 Worker 준비 상태를 별도로 확인한다.

### 배포 검사에서 발견한 브라우저 회귀

첫 push `d6c0368`의 [GitHub CI](https://github.com/dielenol/life-os/actions/runs/38354761177)는 `pnpm check`와 학습 브라우저 검사를 통과했지만 전체 E2E에서 실패했다. Vercel 빌드는 완료됐으나 `quality` Deployment Check가 운영 별칭 갱신을 차단해 `lenol.me`는 이전 정상 배포를 유지했다. 이 빌드에서 운영 스키마 27개 마이그레이션과 신규 테이블·문서 조회 인덱스 적용은 확인했다.

- 알림 설정 테스트는 보이는 본문과 숨은 streaming 사본의 안내 버튼을 동시에 선택했다. 대출 상태 테스트도 같은 원인으로 간헐 실패했다. 두 선택자를 접근 가능한 `main`으로 한정했고, 운영 빌드에서 각 파일을 3회 반복해 27개 통과·기존 기기 중복 제외 3개를 확인했다.
- Calendar 시간 범위 테스트의 Galaxy Z Fold cover trace에서는 날짜 선택창의 닫힘 애니메이션 뒤 실행되는 포커스 복원이 이미 열린 시간 선택창을 닫았다. 첫 번째 기기에서 발생한 실제 포커스 경합이며 전체 테스트 시간 부족으로 분류하지 않았다. 테스트 fixture 정리는 브라우저 context와 독립된 인증 API context를 사용해 실패 원인을 추가 정리 오류가 가리지 않게 했다.
- 공용 Popover는 닫힘 콜백 실행 시 포커스가 다른 연결된 요소로 이미 이동했으면 기존 trigger로 강제 복귀하지 않는다. 일반 선택·Escape의 복귀, modal·상위 dialog 포커스, caller 콜백·`preventDefault`·ref를 보존한다. 이전 구현에서 실패한 두 선택창 간 포커스 이동 회귀를 포함해 Popover·DatePicker·TimePicker 13개가 통과했다. E2E에는 날짜 닫힘을 기다리는 우회나 timeout 증가를 추가하지 않았다.

포커스 수정 후 `pnpm check` 전체가 다시 통과했다. 앱 테스트는 신규 회귀 6개를 포함한 856개이며, DB 통합 288개·학습 411개·실습 84개·notification-core 14개·Worker 단위 47개와 DB 통합 17개, lint·typecheck·운영 빌드가 통과했다.

수정된 운영 빌드의 전체 E2E는 10.8분 동안 484개를 실행해 410개 통과·기존 중복 제외 73개·실패 1개였다. 마지막 실패는 `planning-improvements`의 작업 제목 선택자가 숨은 streaming 사본까지 고른 오탐으로, 작업 제목과 페이지 집계를 실제 `main`으로 한정했다. 제품 코드는 이 재실행에서 바꾸지 않았다.

선택자 보정 후 해당 파일은 데스크톱·모바일 각각 3회, 총 6회 모두 통과했다. 대상 ESLint·전체 TypeScript 검사·diff 공백 검사도 통과했다. 로컬 최종 근거는 전체 실행과 영향 파일 재실행을 합한 411개 실행 대상의 통과이며, 기존 중복 제외 73개를 유지한다. 전체 명령 자체의 exit 0과 혼동하지 않는다. 후속 push의 GitHub 전체 E2E·Vercel Deployment Check·Worker readiness는 운영 전환의 별도 필수 게이트다.

Calendar의 빠른 연속 선택·자정 넘김·저장값 검사는 데스크톱과 Galaxy Z Fold 7 Cover(360×764)·Fold 7(984×1016)에서 모두 통과했다. 세 기기의 실제 렌더링 캡처를 확인해 날짜·시간 표시와 가로 넘침에 문제가 없음을 확인했다. Fold cover의 긴 양식은 모달 내부 스크롤로 저장 버튼에 접근하며 저장 검증까지 통과했다. 실제 휴대폰이 아닌 Chromium device emulation 결과다.
