# Week 1 요청·문서·개인 landing 실습

전체 순서와 제출 기준은 [Week 1 워크숍](/learning/workshops/week-01)을 따릅니다. 고정 화면을 관찰한 뒤 제공된 파일의 개인 사본을 수정해 자신의 landing page를 만듭니다.

## 시작 위치와 HTTP 관찰

편집기에서 `life-os` 폴더를 열고 새 터미널을 시작합니다. `pwd`의 끝이 `life-os`인지 확인한 뒤 `cd learning`으로 **학습 패키지 루트**(`life-os/learning`)로 이동합니다. 아래 상대 경로는 이 위치를 기준으로 합니다. Week 0에서 실행한 Life OS 서비스가 켜져 있어야 고정 실습 화면을 볼 수 있습니다.

```sh
cd learning
curl -sS -D - -o /dev/null https://example.com
```

예상은 HTTP 상태 코드와 `content-type` 등의 응답 header입니다. Chrome에서 `http://127.0.0.1:43117/learning/practice/week-1-semantics`를 열고 Tab·Enter·Space로 링크·버튼을 관찰합니다. Network에서 문서 요청의 URL·method·status를 적습니다. `Could not resolve host`는 URL 철자·네트워크를, 43117 연결 실패는 Week 0의 서비스 실행 창을 확인합니다.

## 참조 landing과 개인 사본

같은 학습 패키지 루트에서 다음 테스트를 실행하고 서버를 시작합니다.

```sh
node --test learning-labs/week-01/landing-audit.test.mjs
node learning-labs/week-01/server.mjs
```

테스트가 통과한 뒤 서버는 `http://127.0.0.1:4051`을 출력하고 계속 실행됩니다. Chrome에서 문서·CSS·JS의 200 응답과 각각의 Content-Type을 확인합니다. 서버 창에서 Ctrl+C로 닫습니다. 그 창이 `life-os/learning`에 있는지 확인한 뒤 아래처럼 개인 사본을 만듭니다. 다른 폴더에서 작업했다면 편집기의 새 Life OS 루트 터미널에서 `cd learning`부터 다시 시작합니다.

```sh
practice_dir="$(mktemp -d "learning-labs/week-01-practice.XXXXXX")"
cp learning-labs/week-01/landing-audit.html "$practice_dir/landing-audit.html"
cp learning-labs/week-01/site.css "$practice_dir/site.css"
cp learning-labs/week-01/site.js "$practice_dir/site.js"
cp learning-labs/week-01/server.mjs "$practice_dir/server.mjs"
printf '개인 연습 폴더: %s\n' "$practice_dir"
node "$practice_dir/server.mjs"
```

출력된 개인 폴더의 HTML 제목·문구·section link·form label을 바꾸고 필요하면 CSS를 고칩니다. 같은 4051 주소를 새로고침하면 이 사본이 제공됩니다. h1 하나, header/nav/main/footer, label과 input 연결, 링크·버튼의 역할은 유지합니다. Tab·Shift+Tab·Enter·Space의 동작, 390px과 200% 확대의 잘림·초점, HTML·CSS·JS 요청을 다시 관찰합니다. `EADDRINUSE`이면 앞서 켠 자신의 4051 서버가 종료됐는지 확인합니다.

원본 자동 브라우저 검사는 별도 Life OS 루트 터미널에서 `cd learning` 후 `node learning-labs/week-01/browser-check.mjs`로 실행합니다. 이 검사는 원본을 검증하므로 사본의 변경은 위 수동 절차로 확인합니다. 사본 서버는 끝나면 Ctrl+C로 닫고 개인 폴더는 제출 증거와 함께 보관합니다.

결과물: 변경 파일·문구와 이유, landmark·heading·label, 키보드 순서, 390px·200% 결과, 요청별 status·Content-Type·Initiator를 남깁니다. 고정 fixture 관찰과 자신의 파일 구현 증거를 각각 기록합니다.
