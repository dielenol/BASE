# Inbox 기능 명세

> 구현 상태: **Complete** (2026-07-14). 아래 기능·누락 목록은 계획 수립 당시 기준이다.

## 계획 수립 당시 기능

- Inbox 상태 작업 목록, 빠른 추가, 완료·삭제를 제공한다.
- DB는 프로젝트·영역·태그·날짜·예상시간·대기 정보를 이미 저장할 수 있다.

## 계획 수립 당시 누락 및 보완

- `Disconnected/P0`: 제목 외 작업 속성을 화면에서 편집할 수 없다.
- `Missing/P0`: 여러 항목을 선택해 프로젝트·상태·날짜를 일괄 지정하는 정리 흐름이 없다.
- `Partial/P1`: 대기·언젠가 전환과 하위 작업 작성이 없다.
- `Polish/P2`: 정리 완료 상태와 키보드 이동이 부족하다.

## 기준과 UX 흐름

- 기준: [Todoist 시작하기](https://www.todoist.com/help/articles/get-started-with-todoist-OgNNJR), [OmniFocus Perspectives](https://support.omnigroup.com/documentation/omnifocus/universal/4.8.11/en/perspectives/)
- 항목 선택 → 공용 작업 상세 Sheet → 프로젝트/영역/태그/상태/날짜/예상시간 지정 → 다음 항목으로 이동한다.
- 다중 선택 시 공통으로 적용 가능한 필드만 일괄 수정한다.

## API·스키마 영향

- `GET/PATCH /api/v1/tasks/[taskId]`가 상세과 태그를 반환/수정한다.
- 기존 task, taskTags, tags, projects, areas를 사용한다.

## 수용 기준

- Inbox에서 작업의 모든 지원 필드를 편집할 수 있다.
- 일괄 정리 후 선택한 작업만 정확히 변경된다.
- 필터 결과가 0개면 정리 완료 상태를 표시한다.

## 체크리스트

- [x] 공용 Task Detail Sheet
- [x] 대기·언젠가·계획 상태 전환
- [x] 다중 선택 및 일괄 수정
- [x] 다음 항목 키보드 이동
- [x] Inbox E2E

상세 Sheet는 이전·다음 버튼과 `⌥↑`/`⌥↓` 이동을 제공하며 desktop/mobile E2E에서 프로젝트 배치까지 검증했다.

## 비범위

- 이메일 자동 수집, 팀 위임, 자연어 AI 분류
