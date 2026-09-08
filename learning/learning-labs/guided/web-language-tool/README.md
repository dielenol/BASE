# URL 진단 도구 lab

`src/inspect-url.ts`는 http/https URL만 runtime validation하고 credential·query·fragment를 출력에서 제거한다. `inspect`는 3초 AbortController, manual redirect, headers timing, unread body cancel을 사용한다. 이 client CLI는 server-side SSRF 방어를 구현하지 않는다.

```sh
pnpm exec tsc -p "tsconfig.json" --noEmit
pnpm exec tsx --test "test/inspect-url.test.ts"
pnpm exec tsc -p "tsconfig.build.json"
node verify-build.mjs
```

local test 3개는 protocol/credential/timeout, body cancel/query redaction, abort를 확인한다. build verifier는 emitted NodeNext CLI를 local 200 server에서 실행해 content-length `2`, query 미노출, invalid·missing argument exit `2`를 검사한다.

```sh
pnpm exec tsx src/inspect-url.ts "https://example.com/?token=do-not-log"
pnpm exec tsx src/inspect-url.ts "file:///tmp/nope"
printf 'exit=%s\n' "$?"
```

공개 URL의 status·headers timing은 network observation이며 test evidence가 아니다. 이 폴더 안에서 dependency를 추가 설치하지 않는다.
