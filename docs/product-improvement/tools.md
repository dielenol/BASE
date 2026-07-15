# Tools 기능 명세

> 구현 상태: **Complete** (2026-07-15).

## 현재 기능

- 독립 로컬 앱인 `../toolbox`의 실행 방법과 진입 링크를 제공한다.
- Toolbox를 제외한 사이드 프로젝트의 카탈로그와 실행 위치를 표시한다.

## UX 흐름

- `../toolbox`에서 `pnpm dev` 실행 → Life OS에서 `Toolbox 열기` → 새 탭의 독립 앱에서 파일 처리와 저장.
- Toolbox URL은 `side_projects`의 `toolbox` 레코드를 사용하고, 레코드가 없으면 `http://127.0.0.1:8000`을 사용한다.

## API·스키마 영향

- Life OS 서버 API와 DB 스키마를 추가하지 않는다.
- 기존 `side_projects` 레코드를 런처 데이터로 재사용한다.
- Life OS에서 Toolbox API를 호출하거나 연결 상태를 확인하지 않는다.
- 페어링 토큰을 생성·저장·전송하지 않는다.

## 수용 기준

- `/tools`에 Toolbox 실행 안내와 새 탭 링크가 표시된다.
- Toolbox가 일반 사이드 프로젝트 목록에 중복 표시되지 않는다.
- 페이지 진입 시 `127.0.0.1` 네트워크 요청이 발생하지 않는다.
- 토큰 입력과 이미지 처리 UI가 Life OS에 남지 않는다.

## 체크리스트

- [x] 독립 Toolbox 런처 카드
- [x] 기존 side project URL 재사용
- [x] 중복 처리 UI와 페어링 토큰 제거
- [x] 일반 사이드 프로젝트 목록과 중복 방지

## 비범위

- Toolbox 연결 상태 확인과 API 호출
- Life OS 안에서의 이미지 처리, 파일 업로드와 처리 이력 저장
