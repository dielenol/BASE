# Review 기능 명세

> 구현 상태: **Complete** (2026-07-14). 아래 기능·누락 목록은 계획 수립 당시 기준이다.

## 계획 수립 당시 기능

- Inbox/지연/대기/언젠가/프로젝트 수를 한 화면에 요약한다.
- 실제 리뷰 단계를 진행하거나 완료 상태를 저장하지 않는다.

## 계획 수립 당시 누락 및 보완

- `Missing/P0`: 검토 예정 프로젝트와 마지막/다음 검토일이 없다.
- `Partial/P1`: Inbox 정리 → 지연 → 대기 → 프로젝트 → 언젠가를 단계적으로 완료할 수 없다.
- `Missing/P1`: 프로젝트별 검토 완료 저장과 다음 프로젝트 이동이 없다.

## 기준과 UX 흐름

- 기준: [OmniFocus Review](https://support.omnigroup.com/documentation/omnifocus/universal/4.8.11/en/perspectives/)
- Review 시작 → 단계별 대상 처리 → 검토 예정 프로젝트를 한 개씩 확인 → 완료 저장 → 다음 검토일 표시.

## API·스키마 영향

- projects의 `lastReviewedAt`, `reviewIntervalDays`를 사용한다.
- 프로젝트 PATCH에 review 완료 동작을 지원한다.
- 별도 review session/history 테이블은 만들지 않는다.

## 수용 기준

- 검토 예정 프로젝트만 명확히 표시되고 한 개씩 처리할 수 있다.
- 완료 후 last/next review가 즉시 갱신된다.
- 중간에 나갔다 돌아와도 DB 상태에서 다음 대상을 계산한다.

## 체크리스트

- [x] 단계형 Review UI
- [x] 검토 대상 계산
- [x] 프로젝트 단위 완료 저장
- [x] 마지막/다음 검토일 표시
- [x] Review E2E

프로젝트 완료 후 다음 대상을 즉시 표시하는 흐름을 desktop/mobile E2E에서 검증했다.

## 비범위

- 당시 비범위였던 리뷰 세션 기록과 개인 인사이트는 [주간 리뷰 2.0](./review-v2.md)에서 확장한다.
- 팀 회고, 자동 회고문 생성
