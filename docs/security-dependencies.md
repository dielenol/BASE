# 보안 의존성 유지 기준

2026-09-10 보완 기준이다. `pnpm audit`의 경고가 없어도 애플리케이션 전체가
안전하다는 뜻은 아니다. 런타임 입력, 인증 경계와 저장 결과를 함께 검증한다.

## 버전과 배포 원본

- Next.js, `@next/mdx`, `eslint-config-next`는 16.3.3으로 맞춘다.
  이미지 처리의 `sharp`는 0.35.4 이상이어야 한다.
  오류 화면과 실습 템플릿은 16.3에서 정식화된 `retry`를 사용한다.
  서버 데이터를 다시 읽는 동작을 단순 경계 초기화인 `reset`으로 대체하지 않는다.
- Auth.js는 `next-auth` 5.0.0-beta.32 / `@auth/core` 0.41.3을 사용한다.
- SheetJS는 npm의 오래된 0.18.5 대신
  [공식 Node.js 설치 안내](https://docs.sheetjs.com/docs/getting-started/installation/nodejs/)의
  0.20.3 tarball을 사용한다. `pnpm-lock.yaml`의 SHA-512 integrity도 유지한다.
  URL 의존성을 갱신할 때는 원본·버전·해시를 다시 확인한다.
- SheetJS의 ESM 빌드는 구형 XLS 한글 인코딩을 자동 등록하지 않는다.
  서버 파서는 공통 초기화 모듈을 사용하며 CP949 고정 바이트 회귀로 확인한다.

## 간접 의존성 override

`package.json`의 버전 범위가 붙은 override는 취약한 하위 버전만 수정 버전으로
올린다. Undici 6/7, brace-expansion 1/5 등 서로 다른 major를 합치지 않는다.
상위 패키지가 수정 버전을 정상 선택하게 되면 해당 override를 제거하고 검증한다.

- Tiptap `core`와 `pm`은 같은 버전으로 맞춰 peer 의존성을 충족한다.
  BlockNote 자체 및 다른 확장은 기존 호환 범위를 유지한다.
- PostCSS와 브라우저 데이터, URI·YAML·query 파서, Hono/MCP 관련 패키지는
  빌드/개발 도구 경로까지 포함한다. `shadcn/tailwind.css`는 실제로 사용하므로
  CLI 패키지를 제거하거나 dev 의존성으로 옮겨 경고를 숨기지 않는다.
- 예외적으로 `@esbuild-kit/core-utils>esbuild`는 0.25.12로 지정한다.
  Drizzle Kit의 구형 TypeScript loader가 요구하는 `~0.18.20` 범위를 넘는다.
  해당 취약점은 esbuild 개발 서버에 관한 것으로 이 loader의 변환 경로와는
  다르지만, 오래된 취약 바이너리를 남기지 않기 위해 실제 CLI 호환 검증을
  조건으로 사용한다. Drizzle Kit가 loader를 교체하면 이 override부터 재검토한다.

## 갱신 시 필수 확인

저장소 루트에서 수행한다. DB 명령은 개인/운영 DB가 아닌 별도 `_test` DB를 사용한다.
필요 환경값과 전체 실행 방법은 기존 CI 및 프로젝트 안내를 따른다.

1. `pnpm install --frozen-lockfile`, `pnpm audit`: lock 재현과 알려진 경고를 확인한다.
2. `DATABASE_URL=<전용 테스트 DB URL> pnpm exec drizzle-kit check --config=drizzle.config.ts`:
   TypeScript 설정과 migration snapshot 호환성을 확인한다. 실제 migration도 테스트 DB에 적용한다.
3. `pnpm check`: 타입·단위·DB·학습 실습·worker·production build를 확인한다.
4. `pnpm test:e2e`: 학습 기록, 지식 편집·재조회, XLS/XLSX 업로드·중복 방지,
   데스크톱·모바일 여정을 확인한다. 개발 로그인 우회는 실제 OAuth 검증이 아니다.
5. 이미지 native codec 실행과 배포 환경의 인증 세션·보호 API를 별도로 확인한다.
   실제 모델 호출·외부 OAuth 제공자·운영 배포 결과는 로컬 mock 통과와 구분한다.
