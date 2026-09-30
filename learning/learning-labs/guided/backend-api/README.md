# backend-api 실행 가이드

서비스의 상세 가이드와 같은 절차입니다. 본문의 `/learning/workshops/` 링크는 Learning OS에서 엽니다.

## 목적과 개념

API는 다른 코드가 정해진 입력을 보내고 결과를 받는 접점입니다. 이 실습의 사용자 흐름은 **Alice가 자기 작업을 읽고, 완료 증거를 보내고, 처리가 끝났는지 다시 읽는 것**입니다. 앞으로 이 흐름을 구현하는 능력을 익힙니다. 시작 전에 이미 인증 시스템을 만들 줄 알아야 한다는 뜻은 아닙니다. 선수 지식은 [HTTP 요청과 응답](/learning/workshops/week-01), [입력 검증](/learning/workshops/week-05)입니다.

REST는 작업을 `/tasks/task-1` 같은 리소스 주소와 GET/POST 같은 동작으로 표현하는 방식입니다. OpenAPI는 주소·입력·응답을 기계도 읽을 수 있게 적은 계약입니다. `openapi.yaml`은 실제 서버와 같은 3개 경로, 본문 규칙, 응답 필드를 제공합니다. 확장자가 YAML이어도 JSON 문법은 유효한 YAML이므로 그대로 읽으면 됩니다.

**인증**은 요청자가 누구인지 확인하고, **인가**는 그 사람이 해당 작업을 바꿀 수 있는지 확인합니다. 여기서는 공개된 연습용 token 두 개를 Map에서 찾습니다. 실제 로그인·세션은 [인증 워크숍](/learning/workshops/guided-activity-backend-protocol-auth)에서 구현합니다. 요청자가 보낸 소유자 필드를 믿지 않고 서버의 `task.ownerId`와 비교합니다.

**background job**은 HTTP 응답을 먼저 보낸 뒤 처리하는 작업입니다. 202는 접수되었다는 뜻이며 완료 성공은 아닙니다. 서버는 job을 `queued → running → succeeded`로 바꾸고 실제 `task.status`와 `completedEffects`를 변경합니다. 이 작은 서버는 메모리에 저장하므로 재시작하면 작업·기록이 초기화됩니다. 재시작에도 남는 전달·효과는 [실제 RabbitMQ/DB 워크숍](/learning/workshops/guided-activity-cache-queue-data-operations)의 필수 절차로 확인합니다.

## 준비와 시작 위치

Life OS 루트(`life-os`)에서 `node --version`을 실행해 Node 24 계열을 확인합니다. 별도 계정·DB·유료 서비스는 필요 없습니다. 다음 파일은 모두 제공되므로 파일 이름을 추측해 만들 필요가 없습니다.

| 파일                                                    | 읽을 위치와 역할                                              |
| ------------------------------------------------------- | ------------------------------------------------------------- |
| `learning-labs/guided/backend-api/openapi.yaml`         | `paths`의 요청·응답, `components.schemas`의 Task/Job/Error    |
| `learning-labs/guided/backend-api/server.mjs`           | `createServer`, 토큰·소유자 검사, 본문 검사, `idle` 작업 처리 |
| `learning-labs/guided/backend-api/integration.test.mjs` | 실제 HTTP 요청과 DB 대신 사용하는 메모리 상태 비교            |

편집기에서 `life-os` 폴더를 열고 **새 터미널**을 시작합니다. `pwd`의 끝이 `life-os`인지 확인하세요. 이전 실습의 임시 폴더나 다른 lab에 있다면 그 터미널을 재사용하지 말고 새 터미널을 엽니다. 아래 `cd learning` 뒤의 실행 위치는 **학습 패키지 루트**(`life-os/learning`)입니다.

```sh
cd learning
cd learning-labs/guided/backend-api
node --test integration.test.mjs
node server.mjs
```

첫 명령은 테스트 3개가 통과하고 종료됩니다. 두 번째는 `http://127.0.0.1:4011`을 출력하고 계속 실행됩니다. 아래 curl은 **새 터미널**에서 실행합니다. 다른 프로그램이 4011을 사용 중이면 그 프로그램을 임의로 끄지 말고 `server.mjs` 마지막 listen 포트를 빈 값으로 바꾼 뒤 아래 URL도 맞춥니다.

## 순서 1: 계약대로 조회하고 실패를 구분하기

```sh
curl -i http://127.0.0.1:4011/tasks/task-1
curl -i -H 'Authorization: Bearer bob-token' http://127.0.0.1:4011/tasks/task-1
curl -i -H 'Authorization: Bearer alice-token' http://127.0.0.1:4011/tasks/task-1
curl -i -H 'Authorization: Bearer alice-token' http://127.0.0.1:4011/tasks/missing
```

순서대로 401, 403, 200, 404입니다. 200의 `data.ownerId`는 alice, `status`는 open입니다. 오류 본문은 모두 `error.code`, `error.message`, `error.requestId`가 있으며 `x-request-id` 헤더와 같은 ID를 돌려줍니다. 이 ID로 한 요청의 화면 오류와 서버 관찰 기록을 연결합니다. 요청마다 달라지는 UUID 문자열을 예제와 똑같이 맞출 필요는 없습니다.

## 순서 2: 완료 요청과 실제 효과 확인하기

```sh
curl -i -X POST http://127.0.0.1:4011/tasks/task-1/complete \
  -H 'Authorization: Bearer alice-token' \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: complete-0001' \
  --data '{"note":"API 실습 완료 증거"}'
curl -s -H 'Authorization: Bearer alice-token' http://127.0.0.1:4011/tasks/task-1
```

첫 응답은 202와 `data.jobId`입니다. 그 ID를 복사해 다음 주소의 `복사한-ID`만 바꿉니다.

```sh
curl -s -H 'Authorization: Bearer alice-token' http://127.0.0.1:4011/jobs/복사한-ID
```

job은 `succeeded`, task는 `completed`, `completedEffects`는 1이어야 합니다. 첫 POST를 그대로 다시 보내면 같은 jobId와 `duplicate:true`이며 효과는 여전히 1입니다. **멱등성**은 같은 요청을 재시도해도 같은 효과가 중복되지 않는 성질입니다. 같은 키에 다른 note를 넣으면 409입니다. 하나의 키를 서로 다른 행동에 재사용하면 안 됩니다.

## 순서 3: 입력, 자원 제한, 관찰을 코드에서 연결하기

첫 POST의 `--data`만 `null`, `[]`, `{"note":3}`으로 바꾸면 422입니다. `{`처럼 JSON 자체가 깨졌으면 400, 4096바이트를 넘으면 413입니다. 문자열 길이뿐 아니라 객체 여부부터 검사해야 `null.note` 접근으로 서버가 죽지 않습니다. 실제 검사 순서는 토큰 → 사용자별 요청 횟수 → 리소스/소유자 → 본문 크기/JSON/필드 → 멱등 키 → 접수입니다.

rate limit은 한 사용자가 60초 동안 30회를 넘기면 429와 `Retry-After: 60`을 주는 제한입니다. 테스트 마지막 부분은 `limit:2`와 주입한 시계를 써서 세 번째 요청 429, 60초 뒤 200을 실제 HTTP로 확인합니다. 실습 시간을 1분 기다릴 필요 없이 이 부분을 실행합니다.

```sh
node --test --test-name-pattern='rate limit' integration.test.mjs
```

서버 `audit` 배열은 요청 ID·method·경로·status·latency와 실제 `job_succeeded`를 기록합니다. 로그에 note나 토큰 원문을 넣지 않습니다. 두 번째 테스트가 같은 job ID, `completedEffects === 1`, `job_succeeded` 한 건을 함께 확인하는 줄을 찾고 “202 한 번 확인”과 차이를 한 문장으로 적습니다.

## 실패와 복구: 소유자 검사 제거가 어떤 테스트를 깨는가

`server.mjs`에서 `if (task.ownerId !== actor)`로 시작하는 return 줄 하나를 임시로 주석 처리합니다. `node --test integration.test.mjs`를 실행하면 Bob 조회가 403 대신 200이 되어 첫 테스트가 실패해야 합니다. 줄을 복구하고 다시 실행해 3개 통과를 확인합니다. 실패 로그에 `200 !== 403`이 없으면 다른 줄을 바꾼 것입니다. 서버 curl도 다시 확인하려면 실행 중인 **자신의** 서버를 Ctrl+C로 끝내고 재시작합니다.

전체 검사가 초록이어도 케이스가 빠질 수 있습니다. `integration.test.mjs` 첫 테스트의 입력 배열에 `{"note":"abcd"}`를 추가해 4자는 거절되는지 직접 테스트를 작성합니다. 이어 `note:"12345"`와 새 키 `complete-0002`로 202를 확인하는 요청을 두 번째 테스트에 추가하거나 독립된 새 fixture 테스트로 작성합니다. 새 테스트는 자기 서버를 만들고 `t.after`로 닫아야 단독 실행도 됩니다.

## 공식 자료: 읽을 범위와 질문

[OpenAPI 3.1 Parameter Object, Request Body Object, Responses Object](https://spec.openapis.org/oas/v3.1.0.html#parameter-object)를 읽고 “taskId와 note는 각각 어디에 선언되는가?”에 답합니다. [Node HTTP server.requestTimeout](https://nodejs.org/api/http.html#serverrequesttimeout)에서는 요청 본문을 끝내지 않는 연결의 제한을 확인합니다. 외부 문서는 위 실행 절차를 대신하지 않습니다.

## 완료 증거와 과제 연결

완성 예시: “Alice 조회200 → 완료202(job A) → job succeeded/task effect1. 같은 키 재요청은 job A/effect1, 다른 note409. Bob403/없는 리소스404/null422. 소유권 검사 제거 때200≠403 실패, 복구 뒤 통과.” 이 예시의 상태·ID·검사 결과를 자신의 실행 값으로 다시 작성합니다.

```text
사용자/시작 상태/행동/도착 상태:
OpenAPI 경로·필드와 실제 curl 응답:
401 / 403 / 404 / 422 / 429 각각의 입력과 결과:
접수 job ID / 완료 상태 / 중복 효과 횟수:
requestId로 연결한 오류·관찰 기록:
직접 추가한 경계 테스트 / 실패 주입과 복구:
메모리 저장의 재시작 한계 / durable queue 실습 결과:
```

체크는 숙련도 인증이 아니라 위 증거를 남겼는지 확인하는 기록입니다. API 계약·Node 검증은 순서 1/3, 인증·소유자 인가는 순서 1, 일관된 오류·rate limit은 순서 3, background job·멱등성은 순서 2, 통합 테스트와 관찰은 순서 3/복구에 연결됩니다. 실행하지 않은 durable 운영 처리를 완료했다고 기록하지 않습니다.
