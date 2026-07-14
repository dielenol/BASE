# Tasks / Upcoming 기능 명세

> 구현 상태: **Complete** (2026-07-14). 아래 기능·누락 목록은 계획 수립 당시 기준이다.

## 계획 수립 당시 기능

- active/waiting/someday/done/canceled/trash/upcoming 보기를 제공한다.
- 생성·완료·soft delete 일부와 반복 series 생성 API가 있다.

## 계획 수립 당시 누락 및 보완

- `Disconnected/P0`: 전체 작업 필드, 태그, 하위 작업, 반복 series가 목록 UI와 연결되지 않았다.
- `Partial/P0`: 정렬·그룹·필터와 일괄 이동/일정 변경이 부족하다.
- `Missing/P1`: 휴지통 복원·영구 삭제, 반복 series 수정·비활성화가 없다.
- `Polish/P2`: 저장된 보기와 대량 목록 성능을 보완해야 한다.

## 기준과 UX 흐름

- 기준: [Todoist 보기 사용자화](https://www.todoist.com/help/articles/customize-views-in-todoist-AoHhBxFdZ)
- 보기 선택 → 필터/그룹/정렬 → 항목 상세 편집 또는 다중 선택 일괄 작업으로 이어진다.
- `/upcoming`은 `/tasks?view=upcoming`으로 리다이렉트한다.

## API·스키마 영향

- task detail API에 parent, children, tags, series를 포함한다.
- task series 상세 GET/PATCH/DELETE(비활성화)를 추가한다.
- soft-deleted task 복원과 영구 삭제 동작을 명시한다.

## 수용 기준

- 모든 task 필드를 목록에서 열어 편집할 수 있다.
- 하위 작업과 반복 series의 생성·수정·중지가 일관되게 동작한다.
- trash에서 복원과 확인 후 영구 삭제가 가능하다.

## 체크리스트

- [x] 상세/요약 타입 분리
- [x] 필터·정렬·그룹
- [x] 하위 작업
- [x] 반복 series 관리
- [x] 일괄 작업 및 trash 수명주기
- [x] Tasks E2E

`/upcoming`은 별도 화면 없이 `/tasks?view=upcoming`으로 307 전환되며 같은 결과를 렌더링한다.

## 비범위

- 팀 공유 프로젝트, 외부 Todoist 양방향 동기화
