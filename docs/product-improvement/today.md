# Today 기능 명세

> 구현 상태: **Complete** (2026-07-14). 아래 기능·누락 목록은 계획 수립 당시 기준이다.

## 계획 수립 당시 기능

- 오늘 계획/마감 작업, 지연 작업, 오늘 일정과 빠른 추가를 표시한다.
- 작업 완료·삭제와 캘린더 시간 블록 생성을 일부 지원한다.

## 계획 수립 당시 누락 및 보완

- `Disconnected/P0`: 작업 예상시간 합계와 일정 사이의 실제 가용시간이 연결되지 않았다.
- `Partial/P1`: 작업 순서 변경, 내일/특정일 연기, 시간 블록 이동이 한 흐름으로 이어지지 않는다.
- `Missing/P1`: 미완료 작업을 처리하고 하루를 닫는 마감 흐름이 없다.
- `Polish/P2`: 과부하·빈 시간·충돌 상태와 모바일 조작 피드백이 부족하다.

## 기준과 UX 흐름

- 기준: [Sunsama Daily Planning](https://help.sunsama.com/docs/getting-started/basics/daily-planning-the-basics/), [Sunsama Timeboxing](https://help.sunsama.com/docs/getting-started/basics/timeboxing-the-basics/)
- 계획 시작 → 오늘 후보 선택 → 예상시간 확인 → 순서 조정 → 빈 시간에 배치한다.
- 마감 시작 → 완료/미완료 분리 → 미완료를 내일·날짜 지정·Inbox로 이동 → 마감 완료를 저장한다.

## API·스키마 영향

- 기존 `tasks.durationMinutes`, `tasks.plannedOn`, `timeBlocks`를 사용한다.
- 작업 PATCH와 time block create/update/delete를 공용 상세 UI에서 호출한다.
- 별도 daily planning 테이블은 만들지 않는다. 마감 완료 기록은 우선 파생 상태로 처리한다.

## 수용 기준

- 오늘 작업·일정의 총량과 충돌을 같은 화면에서 파악할 수 있다.
- 작업을 완료, 연기, Inbox 이동, 시간 배치할 수 있다.
- 키보드와 모바일에서 주요 동작이 가능하다.

## 체크리스트

- [x] 용량 요약과 과부하 상태
- [x] 작업 순서·연기·계획 해제
- [x] 빈 시간 추천과 시간 배치
- [x] 단계형 하루 마감
- [x] Today E2E

일정의 겹친 구간을 합산한 용량·빈 시간 계산은 DST 포함 unit test와 Today browser E2E로 검증했다.

## 비범위

- AI 일정 자동 편성, 팀 가용시간, 근무시간 캘린더 자동 학습
