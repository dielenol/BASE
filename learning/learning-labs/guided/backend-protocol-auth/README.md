# backend-protocol-auth 실행 가이드

서비스의 상세 가이드와 같은 절차입니다. 본문의 `/learning/workshops/` 링크는 Learning OS에서 엽니다.

## 목적과 개념

이 과제는 [API 흐름](/learning/workshops/guided-activity-backend-api)의 연습용 token을 왜 실제 로그인과 구분해야 하는지 설명하고, 독립된 작은 로그인 서버를 만듭니다. 서버는 난수 세션 ID를 발급하고 신원·만료 시각을 자기 Map에 보관합니다. 브라우저는 내용을 해석할 수 없는 ID만 cookie로 돌려줍니다. `alice.admin.9999999999999`처럼 사용자가 만든 문자열에는 권한이 없습니다.

| 용어      | 하는 일                               | 이번 선택과 비교                                                                                        |
| --------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| 세션      | 서버의 로그인 기록을 난수 ID로 찾음   | 서버에서 즉시 회수하고 최신 역할을 조회하기 쉬움. 여러 서버라면 공유 저장소 필요                        |
| JWT       | 서명된 claim을 운반하는 token 형식    | JSON decode는 서명 검증이 아님. 서명/허용 algorithm/issuer/audience/expiry 검증, 키 회전·회수 정책 필요 |
| OAuth 2.0 | 다른 서비스 자원 접근 권한 위임       | access token은 자원 API용이며 그 자체가 우리 서비스 로그인 증명이 아님                                  |
| OIDC      | OAuth 위에 사용자 신원 확인 규약 추가 | ID token을 우리 client 대상으로 검증한 뒤 우리 세션을 발급                                              |
| RBAC      | admin/member 같은 역할로 판정         | `/admin/reports`는 admin만 가능                                                                         |
| ABAC      | 소유자·tenant 등 속성으로 판정        | `/documents/doc-1`은 role보다 `owner === subject`를 확인                                                |

**CSRF**는 브라우저가 cookie를 자동으로 보내는 성질을 악용해 타 사이트에서 변경을 유도하는 공격입니다. 이 서버는 SameSite=Strict cookie와 세션별 CSRF 난수 헤더를 사용합니다. **회수(revocation)**는 세션 기록을 지워 만료 전에도 로그인 효력을 끝내는 일입니다. HttpOnly는 JavaScript의 cookie 읽기를 막습니다. 실제 HTTPS 서비스는 Secure cookie도 사용해야 합니다. 지금은 loopback HTTP 전용이라 Secure를 생략하며 이 설정을 외부 서비스에 복사하지 않습니다.

## 준비와 시작 위치

선수 지식은 HTTP 상태 코드와 JavaScript Map/조건문입니다. `learning-labs/guided/backend-protocol-auth/`의 `auth-server.mjs`, `auth.test.mjs`, `openapi.yaml`이 전체 starter입니다. 사용자 DB나 OAuth 계정 없이 실행됩니다. 서버 시작 때 공개 실습 비밀번호를 난수 salt와 scrypt로 해시해 저장합니다. 실제 로그인 요청의 scrypt는 비동기로 계산합니다.

```sh
cd learning-labs/guided/backend-protocol-auth
node --test auth.test.mjs
node auth-server.mjs
```

테스트는 3개 통과, 서버는 localhost4041을 출력합니다. 새 터미널도 같은 lab 디렉터리로 이동합니다. 비밀번호는 실습 전용 Alice `alice-lab-only`, Bob `bob-lab-only`입니다. 재시작하면 세션이 사라집니다. 운영 사용자·운영 비밀번호를 넣지 않습니다.

## 순서 1: 로그인 → cookie → 보호 자원

```sh
umask 077
mkdir -p artifacts
curl -s -D artifacts/login-headers.txt -c artifacts/alice.cookies \
  -H 'Content-Type: application/json' \
  --data '{"username":"alice","password":"alice-lab-only"}' \
  http://127.0.0.1:4041/sessions > artifacts/login.json
cat artifacts/login-headers.txt
curl -i -b artifacts/alice.cookies http://127.0.0.1:4041/admin/reports
curl -i -b artifacts/alice.cookies http://127.0.0.1:4041/documents/doc-1
```

201 응답의 Set-Cookie에 sid/HttpOnly/SameSite=Strict/Max-Age=60이 있고 두 조회는 200입니다. cookie 파일은 curl이 브라우저 대신 보관하는 세션 ID입니다. 브라우저 localStorage에 token을 넣는 단계는 없습니다. 난수 ID·CSRF 값은 기록물이나 Git에 복사하지 않습니다. 아래 공격은 cookie 내용을 읽어 role을 바꿀 수 없다는 것을 확인합니다.

```sh
curl -i -H 'Cookie: sid=alice.admin.9999999999999' http://127.0.0.1:4041/admin/reports
curl -i -H 'Cookie: sid=alice.admin.NaN' http://127.0.0.1:4041/admin/reports
curl -i -H 'Content-Type: application/json' \
  --data '{"username":"bob","password":"bob-lab-only","role":"admin"}' \
  http://127.0.0.1:4041/sessions
```

앞 두 요청은 401, role 추가는 422입니다. Bob으로 정상 로그인하려면 순서 1의 username/password와 저장 파일을 `bob.cookies`, `bob-login.json`으로 바꿉니다. Bob cookie로 reports와 doc-1을 조회하면 둘 다 403입니다. reports는 RBAC, doc-1은 소유자 ABAC 때문에 거절됩니다.

## 순서 2: 만료·역할 변경·회수·CSRF

아래 로그아웃은 403이어야 합니다. cookie만 있는 변경 요청을 허용하지 않기 때문입니다.

```sh
curl -i -X POST -b artifacts/alice.cookies http://127.0.0.1:4041/logout
```

로그인한 지 60초가 지났으면 먼저 순서 1 로그인 명령을 다시 실행합니다. 아래 Node 명령은 로컬 연습 응답에서 CSRF를 읽습니다. 이 값도 서버가 만든 세션에만 유효합니다.

```sh
lab_csrf=$(node -e "console.log(JSON.parse(require('node:fs').readFileSync('artifacts/login.json','utf8')).csrf)")
curl -i -X POST -b artifacts/alice.cookies \
  -H "X-CSRF-Token: $lab_csrf" http://127.0.0.1:4041/logout
unset lab_csrf
curl -i -b artifacts/alice.cookies http://127.0.0.1:4041/admin/reports
```

순서대로 204, 401입니다. 이미 복사해 둔 cookie도 서버 기록 삭제로 무효가 됩니다. `auth.test.mjs` 둘째 테스트는 주입 시계를 전진시켜 실제 HTTP에서 만료401을 확인하고, 셋째는 `server.lab.users.get('alice').role='member'`로 서버 역할을 회수해 기존 세션도403이 되는지 확인합니다. 실제 권한은 클라이언트 claim을 복사하지 않고 현재 서버 정보로 정합니다.

## 순서 3: 로그인 프로토콜과 위협 모델 작성하기

먼저 이번 구현을 `사용자 → POST /sessions → 비밀번호 해시 비교 → 서버 sessions 저장 → Set-Cookie → GET 자원 → 서버 세션 조회 → 역할/소유자 검사`로 그립니다. 각 화살표에 cookie가 생기는 시점, 보관 위치, 거절 상태를 적습니다.

이어서 **OIDC를 선택할 경우의 별도 설계**를 아래 완성 순서로 그립니다. 외부 로그인을 실행했다는 증거는 아닙니다. 서버가 state(요청과 callback 짝), nonce(ID token 재사용 방지), PKCE verifier/challenge(인가 코드 탈취 대응)를 생성해 짧게 보관 → provider authorization redirect → callback의 state 비교 → 서버가 code와 verifier로 token 교환 → 허용 issuer의 서명 키로 ID token 서명/iss/aud/exp/nonce 검증 → 검증된 subject로 우리 사용자 조회 → 우리 세션 발급입니다. `access_token`을 decode한 이름만으로 로그인시키는 화살표는 없습니다.

| 공격 입력/상황                            | 이번 방어와 검사                     | 남는 운영 조건                                        |
| ----------------------------------------- | ------------------------------------ | ----------------------------------------------------- |
| role 문자열·NaN 만료 위조                 | 서버 난수 ID 조회, 테스트 첫째401    | 세션 저장소 접근 통제                                 |
| member가 admin 또는 다른 소유자 문서 요청 | 역할·소유자별403                     | tenant가 있으면 tenant 조건도 추가                    |
| 탈취한 cookie 재사용                      | 짧은 만료/명시적 회수                | HTTPS, 로그인 제한, 탐지, 계정 복구 필요              |
| 타 사이트 로그아웃 유도                   | SameSite + CSRF 헤더403              | XSS 방어는 별도이며 HttpOnly가 XSS 자체를 막지는 않음 |
| decode만 한 JWT 수용                      | 이 서버는 그런 token을 수용하지 않음 | JWT 선택 시 검증 라이브러리와 issuer별 정책 필요      |

## 실패와 복구

`auth-server.mjs`에서 `/admin/reports`의 `if(actor.role !== 'admin')`에 해당하는 거절 조건을 임시로 제거합니다. 파일 서식에 따라 공백은 다를 수 있으므로 `/admin/reports` 분기 하나만 찾습니다. `node --test auth.test.mjs`에서 Bob이 403 대신200으로 통과하는 실패를 확인합니다. 조건을 되돌린 뒤 3개 테스트가 통과해야 합니다. 단독 테스트도 실행해 다른 로그인 테스트에 기대지 않는지 확인합니다.

```sh
node --test --test-name-pattern='서버 세션 정상' auth.test.mjs
```

직접 작성할 검사는 첫 테스트에 Bob의 `/documents/missing` 조회404를 추가하는 것입니다. `login` 보조 함수의 사용 예를 같은 테스트에서 복사하고, 반환된 cookie를 headers에 넣습니다. 없는 리소스와 다른 소유자의 리소스가 다르게 응답하는 현재 정책을 테스트로 고정합니다. 운영에서는 존재 자체를 숨기기 위해403도404로 통일할 수 있으나 계약·테스트를 함께 바꿔야 합니다.

## 공식 자료: 읽을 범위와 질문

[OWASP Session Management의 Session ID Properties와 Cookies](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)를 읽고 “ID에 role을 넣지 않아도 인가가 가능한 이유”를 설명합니다. [OIDC Core의 Authorization Code Flow와 ID Token Validation](https://openid.net/specs/openid-connect-core-1_0.html#CodeFlowAuth)을 읽고 “ID token의 audience는 어떤 client여야 하는가?”에 답합니다. [OAuth PKCE RFC7636 4절](https://www.rfc-editor.org/rfc/rfc7636#section-4)에서 verifier를 보내는 시점을 위 화살표에 표시합니다.

## 완료 증거와 과제 연결

완성 예시: “세션 선택: 즉시 회수와 최신 역할 반영 필요. Alice201→reports200, Bob403, 위조401, CSRF누락403, 회수204→401. OIDC는 외부 신원 검증 후 자체 세션을 발급하는 설계로 분리.” 다음 빈 양식을 채웁니다.

```text
선택 session/JWT의 이유와 보관·만료·회수 정책:
현재 로그인 sequence / OIDC 선택 시 sequence:
RBAC 자원 / ABAC 자원 / 허용·거절 실제 결과:
위조·role 추가·만료·회수·CSRF 결과:
제거한 인가 조건 / 실패 로그 / 복구 결과 / 직접 추가한404검사:
실행한 범위(local session) / 외부 OIDC 미실행 여부:
```

프로토콜 선택·시퀀스는 순서 3, 입력/OpenAPI·저장 경계는 순서 1, RBAC/ABAC는 순서 1/3, 만료·회수·위협·권한 상승 검사는 순서 2/복구에 대응합니다. 완료 체크는 이 결과가 있을 때만 표시합니다. 끝나면 자신이 실행한 서버를 Ctrl+C로 종료하고 `artifacts`의 연습 cookie를 삭제합니다.
