# Knowledge 기능 명세

> 구현 상태: **Complete** (2026-07-14). 아래 기능·누락 목록은 계획 수립 당시 기준이다.

## 계획 수립 당시 기능

- Notion URL preview/confirm 가져오기와 게임·문서·컬렉션 카드 요약을 제공한다.
- 문서 본문과 컬렉션 레코드는 DB에 있으나 클릭해 탐색할 route가 없다.

## 계획 수립 당시 누락 및 보완

- `Disconnected/P0`: 문서 본문과 컬렉션 레코드를 열람할 수 없다.
- `Missing/P1`: 제목·본문·레코드 검색, 게임별 필터/상세, 컬렉션 정렬·필터가 없다.
- `Partial/P1`: 같은 Notion 소스 재가져오기 시 변경 preview와 이력이 부족하다.
- `Missing/P1`: 게임 생성·수정·보관 UI가 없다.

## 기준과 UX 흐름

- 기준: [Notion Search](https://www.notion.com/help/search), [Notion Views, filters and sorts](https://www.notion.com/help/views-filters-and-sorts)
- Knowledge 홈 검색/게임 선택 → 게임 상세 → 문서 또는 컬렉션 상세로 이동한다.
- Notion 재가져오기 preview에서 생성·수정·삭제 예정 건수를 확인한 뒤 확정한다.

## API·스키마 영향

- `/knowledge/games/[gameId]`, `/knowledge/documents/[documentId]`, `/knowledge/collections/[collectionId]`를 추가한다.
- knowledge GET에 q/game/type/filter/sort를 지원하거나 상세 repository 함수를 추가한다.
- 기존 games/documents/collections/collectionRecords/notionImports를 사용한다.

## 수용 기준

- 가져온 문서 본문과 컬렉션 레코드를 탐색·검색할 수 있다.
- 다른 사용자의 ID를 URL에 넣어도 데이터가 노출되지 않는다.
- 재가져오기 preview와 확정 결과가 일치한다.

## 체크리스트

- [x] 검색과 게임 상세
- [x] 문서 renderer/상세
- [x] 컬렉션 표·필터·정렬
- [x] 게임 관리
- [x] 재가져오기 diff/history
- [x] Knowledge E2E

제목·본문·레코드 검색, 소유권 차단과 stable reimport는 integration test와 상세 route browser smoke로 검증했다.

## 비범위

- Life OS 내부 본문 편집기, 실시간 협업, Notion 양방향 동기화
