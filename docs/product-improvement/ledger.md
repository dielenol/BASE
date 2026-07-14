# Ledger 기능 명세

> 구현 상태: **Complete** (2026-07-14). 아래 기능·누락 목록은 계획 수립 당시 기준이다.

## 계획 수립 당시 기능

- PostgreSQL에 거래, 예산 설정, 카드 sync 메타데이터, 가용현금 항목을 저장한다.
- `/ledger`에서 회계월 요약·원장 목록·예산 진행률·대출 진행률과 최소 거래 추가를 제공한다.
- 회계월은 전월 14일~당월 13일, 통화는 KRW, 시간대는 Asia/Seoul이다.

## 계획 수립 당시 누락 및 보완

- `Disconnected/P0`: 거래 수정·삭제·검색·필터, 검토함, 일괄 분류, 예산 편집이 API/데이터와 연결되지 않았다.
- `Missing/P0`: 현대카드 HTML과 KB Excel 미리보기/확정 가져오기가 없다.
- `Disconnected/P0`: 반복 수입/지출·대출 생성/수정/활성화·종료와 계산기가 없다.
- `Disconnected/P0`: 가용현금 날짜 범위·기초잔액·예정 원장·수기 항목·누적잔액·달력이 없다.
- `Partial/P1`: 기간 분석, 6개월 추이, 일평균 지출, runway, 할부 진행률, 월별 지출 요약 복사가 없다.

## 기준과 UX 흐름

- 기준: 기존 `../household-ledger`, [YNAB Scheduled Transactions](https://support.ynab.com/scheduled-transactions-a-guide-BygrAIFA9?mobile-help=true), [Monarch Rules](https://help.monarchmoney.com/hc/en-us/articles/360048393372-Transaction-rules), [Actual Import](https://actualbudget.org/docs/transactions/importing/)
- `/ledger`: 회계월/기간 분석 → 검색·필터 → 거래 상세 편집 → 검토함/규칙 → 예산 설정 → 파일 가져오기.
- `/ledger/recurring`: 반복 수입·지출과 대출을 탭으로 관리하고 대출 계산 결과를 새 항목에 적용한다.
- `/ledger/cashflow`: 날짜 범위와 기초잔액 지정 → 원장·수기 예정 항목 통합 → 누적 잔액과 달력 확인.
- 가져오기: 파일 선택 → 서버 parse preview → 사용자가 건수/검토 항목 확인 → 같은 파일 재업로드·확정 → transaction commit.

## API·스키마 영향

- 기존 ledgerEntries, ledgerSettings, cardSyncs, availableItems를 유지한다.
- `ClassificationRule`, `CardSyncRecord`, `LedgerAnalytics`, `InstallmentProgress`, loan 타입을 명시한다.
- `POST /api/v1/ledger/imports/preview`: multipart 파일을 parse하고 분류 규칙 적용 결과·중복 예상·검토 건수를 반환하며 쓰지 않는다.
- `POST /api/v1/ledger/imports/commit`: 파일을 다시 parse하고 `sourceKey` 중복을 제거한 뒤 entries와 cardSyncs를 단일 transaction으로 저장한다.
- settings 저장은 분류 규칙과 예산 전체를 검증한다.

## 수용 기준

- 검색·필터·수정·삭제·검토·일괄 분류 후 새로고침해도 같은 상태다.
- 같은 현대카드/KB 파일 확정을 다시 실행하면 신규 거래가 0건이다.
- parser 오류는 사용자에게 안전한 메시지를 주고 DB를 변경하지 않는다.
- 반복·할부·대출·가용현금 계산이 원본 앱과 fixture 기준으로 일치한다.

## 체크리스트

- [x] 전체 도메인 타입/분석 복구
- [x] 분류 규칙 검증/적용
- [x] 현대카드·KB parser와 fixture test
- [x] preview/commit API와 transaction/idempotency test
- [x] `/ledger` 거래·분석·예산·검토 UI
- [x] `/ledger/recurring` 반복·대출·계산기 UI
- [x] `/ledger/cashflow` 누적잔액·달력 UI
- [x] `ledger:verify`, lint, typecheck, build, E2E

`ledger:verify`는 원본 385건, 설정 4건, card sync 5건, 가용현금 5건과 26개 회계월 집계 일치를 확인했다.

## 비범위

- 오픈뱅킹, 웹 스크래핑, 샘플 데이터 초기화, 클라이언트 localStorage 원장, AI 자동분류
