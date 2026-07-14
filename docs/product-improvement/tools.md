# Tools 기능 명세

> 구현 상태: **Complete** (2026-07-14). 아래 기능·누락 목록은 계획 수립 당시 기준이다.

## 계획 수립 당시 기능

- loopback Toolbox 상태 확인, 단일 배경 제거, 기본 포맷 변환을 제공한다.

## 계획 수립 당시 누락 및 보완

- `Partial/P0`: 단일·벌크 누끼와 처리 진행률/결과 묶음 저장이 없다.
- `Disconnected/P1`: 원본 API의 model/quality/edge, resize, WebP 최적화, PNG/JPG/WebP/BMP/TIFF/ICO 옵션이 UI에 없다.
- `Missing/P1`: 다중 미리보기, 개별 저장, ZIP, 로컬 파일 시스템 저장이 없다.
- `Polish/P2`: 서비스 미실행/모델 로딩/부분 실패 안내가 부족하다.

## 기준과 UX 흐름

- 기준: 기존 `../toolbox`.
- 작업 탭 선택 → 파일 drag/drop → 옵션 설정 → 처리 진행 → 결과 비교/개별 저장/ZIP 또는 로컬 저장.

## API·스키마 영향

- Life OS 서버 API와 DB를 추가하지 않는다.
- 브라우저에서 허용된 `127.0.0.1` loopback endpoint만 호출한다.
- 파일 크기·개수·MIME allowlist를 클라이언트에서도 선검증한다.

## 수용 기준

- 원본 Toolbox의 지원 포맷과 옵션을 Life OS에서 사용할 수 있다.
- 파일이 Life OS 서버 또는 Blob 네트워크 요청에 포함되지 않는다.
- 개별 실패가 다른 파일 결과를 잃게 하지 않는다.

## 체크리스트

- [x] loopback API 계약 정리
- [x] drag/drop·다중 파일 큐
- [x] 누끼/WebP/변환 전체 옵션
- [x] 미리보기·진행률·부분 실패
- [x] 개별/ZIP/로컬 저장
- [x] mock E2E와 실제 smoke test

브라우저 요청이 `127.0.0.1:8000`에만 전달됨을 mock으로 확인하고 실제 `../toolbox`에서 health/model/format/PNG→WebP smoke test를 통과했다.

## 비범위

- 원격 이미지 처리, Life OS 서버 업로드, 처리 이력 영구 저장
