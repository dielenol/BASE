# Calendar 기능 명세

> 구현 상태: **Complete** (2026-07-14). 아래 기능·누락 목록은 계획 수립 당시 기준이다.

## 계획 수립 당시 기능

- 일/주/월 보기, Google mirror 일정 표시, 작업 드래그로 시간 블록 생성을 제공한다.
- 외부 일정 PATCH/DELETE API와 mutation queue가 있으나 화면에서 사용할 수 없다.

## 계획 수립 당시 누락 및 보완

- `Partial/P0`: 시간축이 시간 단위 칩이라 분 단위 위치·길이·겹침을 표현하지 못한다.
- `Disconnected/P0`: 일정 상세·수정·삭제 API가 UI에 연결되지 않았다.
- `Missing/P0`: 시간 블록 이동·크기 조정·해제와 queue 연동이 없다.
- `Partial/P1`: 종일 영역, 캘린더 필터, sync/error 상태 표현이 부족하다.

## 기준과 UX 흐름

- 기준: [Google Calendar 도움말](https://support.google.com/calendar/), [Sunsama Timeboxing](https://help.sunsama.com/docs/getting-started/basics/timeboxing-the-basics/)
- 일정 클릭 → 상세 Dialog → 편집/삭제/Google에서 열기.
- 작업 드래그 → 시간 블록 생성 → 이동·resize → queue 반영 → 성공/실패 상태 표시.

## API·스키마 영향

- calendar item 응답에 `etag`, `editable`, `timeBlockId`, `taskId`, `syncState`를 포함한다.
- `PATCH/DELETE /api/v1/calendar/time-blocks/[timeBlockId]`를 추가하고 기존 Google mutation queue를 사용한다.
- DB 구조는 기존 externalEvents/timeBlocks를 유지한다.

## 수용 기준

- 분 단위 시작·길이와 겹치는 일정을 읽을 수 있다.
- 권한 있는 일정만 수정/삭제할 수 있다.
- 시간 블록 이동·resize·해제가 로컬 DB와 Google queue에 일관되게 반영된다.

## 체크리스트

- [x] 분 단위 grid/overlap layout
- [x] 종일 영역과 캘린더 필터
- [x] 일정 상세 CRUD
- [x] 시간 블록 PATCH/DELETE
- [x] DST/충돌/실패 통합 테스트

시간 블록은 drag 이동과 상세 시각 편집으로 길이를 조정하며, 해제까지 동일한 Google mutation queue를 사용한다.

## 비범위

- 반복 일정 편집, 초대·참석자, 회의실, 화상회의 생성
