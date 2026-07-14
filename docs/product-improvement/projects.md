# Projects 기능 명세

> 구현 상태: **Complete** (2026-07-14). 아래 기능·누락 목록은 계획 수립 당시 기준이다.

## 계획 수립 당시 기능

- 프로젝트 생성과 상태별 카드 목록을 제공한다.
- 표시되는 진행률은 실제 작업 수와 무관한 임시 값이다.

## 계획 수립 당시 누락 및 보완

- `Disconnected/P0`: 프로젝트별 작업과 통계가 상세 화면에 연결되지 않았다.
- `Missing/P0`: 이름·설명·영역·기한·색·상태 수정 및 보관 흐름이 없다.
- `Missing/P1`: 영역 생성·수정·보관 UI와 프로젝트 검토 날짜가 없다.
- `Polish/P2`: 빈 프로젝트 시작 안내와 완료 프로젝트 복원 흐름이 부족하다.

## 기준과 UX 흐름

- 기준: [Todoist Projects](https://staging.todoist.com/help/articles/introduction-to-projects-TLTjNftLM)
- 프로젝트 카드 → `/projects/[projectId]` → 개요/작업/설정 → 상태 변경·검토 완료로 이어진다.

## API·스키마 영향

- `GET/PATCH/DELETE /api/v1/projects/[projectId]`를 추가한다.
- projects에 `lastReviewedAt`, `reviewIntervalDays`(기본 7)를 추가한다.
- 진행률은 deleted가 아닌 전체 작업 대비 done 작업으로 계산하며 분모·분자를 함께 표시한다.

## 수용 기준

- 프로젝트 상세에서 속성과 작업을 관리할 수 있다.
- 진행률과 작업 수가 DB 상태와 일치한다.
- 보류·완료·보관·복원이 사용자 확인과 함께 동작한다.

## 체크리스트

- [x] 프로젝트 상세 route/API
- [x] 실제 진행률 집계
- [x] 전체 속성/상태 수정
- [x] 영역 관리
- [x] 검토 필드 migration
- [x] Projects E2E

desktop/mobile E2E에서 작업을 프로젝트에 배치하고 상세 목록과 검토 흐름까지 확인했다.

## 비범위

- 팀 권한, 간트 차트, 프로젝트 템플릿 마켓
