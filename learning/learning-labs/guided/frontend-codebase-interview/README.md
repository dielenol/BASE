# 낯선 코드 읽기 면접 실습

상세 안내: `/learning/workshops/guided-activity-frontend-codebase-interview`.

Life OS 루트가 아닌 `learning/`에서 실행합니다.

```sh
node learning-labs/guided/frontend-codebase-interview/setup.mjs
```

출력된 **개인 연습 폴더**를 편집기에서 엽니다. 설치된 Next·React와 UI
Input/Button/Label을 재사용하고, 가상 자료만 조회합니다. 계정·DB·환경 파일은
필요하지 않습니다. `node_modules`만 기존 설치 위치를 가리킵니다.

생성 폴더에서 `pnpm dev`를 실행하고 `Local`에 표시된 주소를 엽니다.
빈 포트를 자동 배정하므로 다른 서버를 종료할 필요가 없습니다.
`Ctrl+C`로 자신의 서버를 종료합니다. `pnpm test:browser`를 실행하기 전에는
직접 연 서버를 종료하세요. 자동 검사는 자체 서버·브라우저를 종료합니다.

- `pnpm test:practice`: 시작 코드에서 **8개 중 4개 실패**해야 정상입니다.
  `lib/search-controller.ts`를 고친 뒤 8개 통과를 확인합니다.
- `pnpm typecheck`: 별도 사본의 타입 검사입니다.
- `pnpm test:browser`: 실제 HTTP·React 화면으로 기본 흐름을 확인합니다.
- `pnpm test:browser -- card-a`: 추가 요구 A, “30분 이하만” 토글을 검사합니다.
- `pnpm test:browser -- card-b`: 추가 요구 B, “제목순 정렬” 토글을 검사합니다.
  추가 요구 검사는 구현 전 실패합니다. 선택한 카드 1종을 구현하세요.

실습 원본의 `checks.mjs`는 reference와 실제 API 계약을 검사합니다.
학습자의 의도적 실패 파일 `practice.mjs`는 기본 test:labs 수집에서 제외됩니다.
reference가 해결하는 범위는 기본 검색 버그입니다. 추가 요구 카드의 완성 구현은
제공하지 않으며, API의 선택 매개변수와 별도 브라우저 검사로 결과를 확인합니다.

콘텐츠 유지보수자는 `learning/`에서 다음을 실행합니다.

```sh
node --import tsx --test learning-labs/guided/frontend-codebase-interview/checks.mjs
node learning-labs/guided/frontend-codebase-interview/verify-browser.mjs
```

브라우저 검사는 새 개인 폴더 2개에서 시작 코드의 실제 결함과 reference의
정상 흐름을 순서대로 확인한 뒤 **그 검사에서 만든 폴더만** 정리합니다.
설정이 끝난 개인 실습은 OS 임시 폴더에 있으므로 결과를 보관하려면 코드·기록을
본인 문서 폴더에 복사하세요. `node_modules`, `.next`, 비밀정보는 보관하지 않습니다.
