# Life OS 페이지별 기능 완성 로드맵

## 목적

Life OS의 현재 데이터 모델과 화면을 유지하면서, 화면에 연결되지 않았거나 부분 구현된 기능을 실사용 가능한 흐름으로 완성한다. 경쟁 제품은 정보 구조와 상호작용의 기준으로만 참고하고 시각적 복제는 하지 않는다.

## 상태 기준

- `Missing`: 데이터·API·UI가 모두 없거나 핵심 흐름이 없다.
- `Disconnected`: 데이터나 API는 있으나 화면에서 사용할 수 없다.
- `Partial`: 핵심 흐름 일부만 동작한다.
- `Polish`: 기능은 동작하고 접근성·빈 상태·모바일·성능 보완이 남았다.
- `Complete`: 이 로드맵에서 정한 기능·수용 기준과 검증을 완료했다.

## 우선순위와 의존성

| 단계 | 페이지 | 계획 당시 상태 | 구현 상태 | 우선순위 | 주요 의존성 | 완료 기준 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Ledger | Disconnected | Complete | P0 | 기존 ledger 스키마, 원본 Household Ledger | 거래·반복·대출·가용현금·파일 가져오기의 실사용 흐름 |
| 2 | Inbox / Tasks | Partial | Complete | P0 | 공용 작업 상세, task API | 모든 필드 편집, 하위·반복 작업, 일괄 정리 |
| 2 | Projects | Partial | Complete | P0 | 작업 상세, 프로젝트 API | 실제 진행률, 상태·영역·검토 관리 |
| 3 | Calendar | Partial | Complete | P0 | task/time block API, Google mutation queue | 일정 CRUD와 시간 블록 이동·크기 조정·해제 |
| 3 | Today | Partial | Complete | P1 | 작업 상세, 캘린더 | 용량 계획, 순서·연기·시간 배치, 하루 마감 |
| 3 | Review | Partial | Complete | P1 | 프로젝트 검토 필드 | 단계형 주간 검토와 완료 저장 |
| 4 | Knowledge | Disconnected | Complete | P1 | 기존 Notion importer, knowledge repository | 문서·컬렉션 열람/검색과 재가져오기 |
| 4 | Tools | Partial | Complete | P1 | loopback Toolbox API | 원본 Toolbox의 단일·벌크 처리와 저장 |
| 5 | Settings | Partial | Complete | P1 | 백업·캘린더·알림 모듈 | 상태 진단, 시간대, 백업 이력·안전 복원 |

## 구현 결과 (2026-07-14)

- 페이지별 체크리스트는 모두 구현됐으며 아래 명세의 `현재 기능`과 `누락`은 계획 수립 당시 기준을 보존한다.
- 검증 결과: unit 48개, integration 14개, desktop/mobile E2E 6개, 주요 14개 route 브라우저 순회, lint, typecheck, production build를 통과했다.
- Household Ledger 원본 385건과 26개 회계월 집계가 일치했고, Toolbox는 mock 브라우저 흐름과 실제 loopback 서비스 smoke test를 분리해 통과했다.
- Google/Notion의 외부 API 성공 여부는 실제 계정·토큰 상태에 의존한다. 소유권, queue, 충돌, 재가져오기와 rollback은 로컬·통합 테스트로 검증했다.

## 구현 원칙

1. Server Component에서 사용자별 데이터를 읽고, 상호작용이 필요한 작은 경계만 Client Component로 둔다.
2. 모든 mutation API는 인증 사용자 소유권과 same-origin을 다시 검증한다.
3. 금융 가져오기·백업 복원은 `preview → confirm/commit` 두 단계로 분리하며 preview는 DB를 쓰지 않는다.
4. destructive action은 확인 UI와 서버 트랜잭션을 사용한다.
5. `/upcoming`은 `/tasks?view=upcoming`으로 유지해 중복 구현하지 않는다.
6. Toolbox 파일은 Life OS 서버나 Blob에 저장하지 않고 브라우저와 `127.0.0.1` loopback 서비스 사이에서만 이동한다.

## 커밋 및 검증 단위

1. 문서 명세
2. Ledger 도메인·파서·API
3. Ledger 3개 화면
4. 작업·프로젝트·리뷰
5. 캘린더·Today
6. Knowledge·Tools·Settings
7. 전체 회귀 검증

각 단위는 focused test와 `pnpm lint`, `pnpm typecheck`, 필요 시 `pnpm build` 및 Playwright E2E를 통과해야 한다.

## 명세 목록

- [Today](./today.md)
- [Inbox](./inbox.md)
- [Tasks / Upcoming](./tasks.md)
- [Projects](./projects.md)
- [Calendar](./calendar.md)
- [Ledger](./ledger.md)
- [Knowledge](./knowledge.md)
- [Tools](./tools.md)
- [Review](./review.md)
- [Settings](./settings.md)
