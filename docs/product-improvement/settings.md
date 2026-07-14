# Settings 기능 명세

> 구현 상태: **Complete** (2026-07-14). 아래 기능·누락 목록은 계획 수립 당시 기준이다.

## 계획 수립 당시 기능

- Google Calendar 연결/선택/동기화, Push 토글, 테마, JSON export, 암호화 백업 verify를 제공한다.

## 계획 수립 당시 누락 및 보완

- `Partial/P0`: 캘린더·알림의 연결/권한/마지막 성공/오류를 한눈에 진단하기 어렵다.
- `Missing/P1`: 사용자 시간대 변경이 없다.
- `Disconnected/P1`: 백업 수동 실행 route는 있으나 이력과 실행 UI가 없다.
- `Missing/P1`: 안전한 백업 복원 preview/confirm이 없다.

## UX 흐름

- 통합 상태 카드 → 실패 원인/해결 동작 → 최근 동기화 재실행.
- 백업 파일 선택 → 서버 관리 키로 암호·소유권 검증/변경 건수 preview → 같은 파일 재업로드·명시 확인 → transaction restore.

## API·스키마 영향

- 사용자 timeZone PATCH를 추가하고 `Intl`로 IANA time zone 식별자 유효성을 검증한다.
- backup run 목록과 수동 실행을 기존 backup metadata에서 읽는다.
- restore preview/commit API를 추가한다. commit은 파일을 다시 검증한다.
- 복원 제외: 인증 토큰, push subscriptions, 알림 발송 이력, backup metadata, calendar channels/mutation queue.
- calendar mirror 복원 후 sync token을 제거해 full resync한다.

## 수용 기준

- 캘린더/알림/백업의 현재 상태와 다음 조치를 Settings에서 알 수 있다.
- 복원 preview는 DB를 변경하지 않는다.
- 잘못된 사용자·암호·손상 파일·commit 실패는 전체 rollback된다.

## 체크리스트

- [x] 상태 진단 카드
- [x] 시간대 변경
- [x] 백업 이력/수동 실행
- [x] restore preview/confirm
- [x] 교차 사용자/rollback 통합 테스트

브라우저에서 preview 전후 데이터 동일성, 재업로드 전 확정 잠금, desktop/mobile overflow와 hydration 오류 0건을 확인했다.

## 비범위

- 다중 사용자 관리자 화면, 외부 백업 공급자 선택, 자동 충돌 병합
