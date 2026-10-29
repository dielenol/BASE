# BASE agent-worker 운영

`apps/life-os-agent-worker`는 알림 worker와 별도로 실행하는 개인 단일 사용자 전용 Node 24 서비스다. `@openai/codex-sdk`와 그 하위 Codex CLI는 `0.163.0`으로 고정한다. 오늘 정리는 SDK로, BASE 대화는 CLI의 app-server stdio로 실행한다. worker에는 DB 접근 권한이 없다. 웹 서버의 제어 API에서 실행을 확보하고 읽기 전용 MCP 도구로 답변한다. 도메인 변경이나 계획 승인은 수행하지 않는다.

CLI/SDK를 사용한다고 API 키가 필수인 것은 아니다. 기본은 BASE 전용 Codex 프로필의 ChatGPT 로그인이다. 모델 인증과 BASE 데이터 접근용 worker 비밀값·MCP 실행 토큰은 별개다. 기존 Codex 앱 채팅이나 개인 설정을 자동으로 공유하지 않는다.

## 실행과 환경

웹 서버에는 `LIFE_OS_AGENT_OWNER_ID`(기존 BASE 사용자의 UUID), `LIFE_OS_AGENT_WORKER_ID`, `LIFE_OS_AGENT_WORKER_SECRET`, `LIFE_OS_AGENT_WORKER_URL`, 기존 `AUTH_SECRET`과 공개 `APP_URL`을 설정한다. 설정한 사용자만 웹에서 오늘 정리를 실행할 수 있다. UUID는 사용자 레코드의 `id`이며 이메일이나 Google 토큰을 넣지 않는다. 실행 연결이 없는 환경에서도 설정의 읽기 전용 MCP 연결은 사용할 수 있다.

필요한 DB migration을 먼저 적용하고 웹과 worker를 wake protocol 2에 맞춰 함께 전환한다. 구버전 제어 요청은 426으로 거절되므로 양쪽을 교체하는 동안 신규 실행이 잠시 중단될 수 있다. 루트 `pnpm check`에는 agent-worker의 타입·프로세스 검사와 빌드가 포함된다. 다음은 실제 배포 승인을 대신하지 않는 운영 절차다.

저장소 루트에서 `pnpm --filter @life-os/agent-worker check`로 타입, 단위/프로세스 테스트와 빌드를 검사한다. 빌드 후 `pnpm --filter @life-os/agent-worker start`로 시작한다. `.env.local`은 자동으로 읽지 않는다. 배포 서비스 환경에 필요한 값만 설정한다.

- `LIFE_OS_AGENT_BASE_URL`: Life OS 서버 origin. HTTPS 필수이며 개발용 `http://localhost`, `http://127.0.0.1`, `http://[::1]`만 예외다. 경로, 사용자 정보, query, fragment는 허용하지 않는다.
- `LIFE_OS_AGENT_WORKER_SECRET`: 웹 서버와 공유하는 최소 32자 난수. worker 제어 인증 전용이며 모델 자식에는 전달하지 않는다.
- `LIFE_OS_AGENT_WORKER_ID`: 고정 실행기 ID. 기본 `base-agent-1`. 여러 복제본은 각각 다른 ID가 필요하다. 첫 배포는 복제본 하나로 제한한다.
- `LIFE_OS_AGENT_AUTH_MODE`: 기본 `chatgpt`. `api-key`를 명시한 경우에만 API 키 인증을 사용한다. 환경에 키가 있어도 ChatGPT 모드에서 자동으로 API 인증으로 전환하지 않는다.
- `LIFE_OS_AGENT_CODEX_HOME`: BASE 전용 영속 Codex 프로필 경로. 기본은 `~/.local/share/life-os-agent/codex`다. 개인 `~/.codex`를 지정하거나 복사하지 않는다. 로그인과 갱신된 인증, app-server 대화 분기를 유지하므로 실행별 임시 폴더와 별도로 보관한다. API 키 모드는 이 경로의 `api-key/` 하위 프로필을 사용해 ChatGPT 로그인을 덮지 않는다.
- `CODEX_API_KEY` 또는 `OPENAI_API_KEY`: `LIFE_OS_AGENT_AUTH_MODE=api-key`를 선택한 경우만 필요하다. 둘 다 있으면 `CODEX_API_KEY`를 사용한다. 값은 로그에 출력하지 않는다.
- `LIFE_OS_AGENT_MODEL`: 선택적 모델 ID. 생략하면 고정 SDK/CLI가 선택하는 기본값을 사용한다. 배포 계정의 모델 접근과 비용 한도는 운영자가 별도로 확인한다.
- `LIFE_OS_AGENT_WORKER_PORT`: health 포트. 기본 `3003`.

웹 서버의 `LIFE_OS_AGENT_WORKER_URL`에는 agent-worker의 HTTPS origin을 설정한다. 예: `https://agent.example.com` (경로·query·사용자 정보는 허용하지 않음). 새 실행 생성과 worker의 claim에 필요한 설정이며, URL 누락·오류 시 신규 실행을 거절한다. 알림 worker의 URL이 아니라 포트 `3003`에 연결된 별도 origin이어야 한다. 프록시에서 `POST /internal/wake`를 전달하고 `LIFE_OS_AGENT_WORKER_SECRET`과 `LIFE_OS_AGENT_WORKER_ID`를 양쪽에 일치시킨다. 추가 DB 권한은 필요하지 않다.

웹은 작업 저장이 성공한 뒤 고정 본문 `{"action":"wake","workerId":"<설정된 ID>"}`을 기존 HMAC 헤더 형식으로 보내고 응답을 기다린다. worker는 시각·서명·실행기 ID·재전송·본문 크기를 검증한다. 이어 영속 프로필의 `base-worker/wake.json`에 pending·epoch를 원자적으로 저장하고 파일과 디렉터리를 fsync한 후 `202 {"wakeProtocol":2,"durable":true}`를 반환한다. 이 영속 ACK를 받은 뒤 웹이 실행 접수 성공을 응답한다. wake는 실행 중인 작업을 중단하지 않는다.

웹은 wake 전달을 최대 세 번 시도한다. 확인에 실패하면 `AGENT_WAKE_DELIVERY_UNCONFIRMED`와 같은 요청으로 재시도하라는 응답을 보낸다. ACK 유실 전 작업이 저장되거나 wake가 영속화됐을 수 있으므로 작업을 취소했다고 해석하지 않는다. 클라이언트는 같은 요청 ID로 재시도해 중복 실행을 막는다. 기존 5초 조회로 전환하는 fallback은 없다. pending wake는 프로세스 재시작 뒤에도 복구하며, 진행 중인 claim과 겹친 새 epoch를 오래된 claim이 지우지 않는다.

실행기가 시작 중이거나 오류 후 재시도·재검증 중이면 wake를 `503 + Retry-After`로 보류한다. 대기 시간이 끝나도 claim 검증에 성공하기 전에는 접수 성공을 반환하지 않는다. 웹은 이 대기 응답에 즉시 재시도하지 않고 `AGENT_WAKE_DEFERRED`, 기존 `runId/requestId`, `Retry-After`를 전달한다. 이미 DB에 저장된 요청은 남으므로 상태 조회나 같은 요청 ID의 재시도로 확인한다. 대기 중 새 요청을 접수 완료로 표시한 뒤 10분 TTL이 먼저 끝나는 일을 방지하며, 오류 대기 하한이나 월간 예산을 우회하지 않는다.

웹과 알림 worker에는 `LIFE_OS_NEON_API_KEY`, `LIFE_OS_NEON_PROJECT_ID`를 설정해 동일 프로젝트의 월간 예산을 확인한다. 원격 DB에서 이 설정이나 지표를 확인할 수 없으면 새 AI 작업·claim을 중지한다. 진행 중 작업의 완료와 직접 사용하는 기능은 유지한다. 70 CUh 경계, 일별 속도와 실제 계측의 한계는 [월간 데이터베이스 예산](database-budget.md)을 따른다.

Google 토큰, DB URL, Auth.js 비밀값 등 웹 앱 환경을 worker에 복사하지 않는다. 기존 알림 worker의 자격증명과 포트, 큐를 공유하지 않는다.

## ChatGPT 로그인과 BASE 대화

실행기와 같은 사용자·프로필 경로에서 한 번 로그인한다. 브라우저를 열기 어려운 원격 실행기에서는 device-code 로그인을 사용한다.

```sh
pnpm agent:login
pnpm agent:login -- --device-auth
pnpm agent:login:status
```

개인 Codex 인증 파일을 웹 서버에 업로드하거나 저장소에 넣지 않는다. 로그인 상태 점검은 인증 방식만 표시하며 계정 이메일이나 인증 원문을 출력하지 않는다. 로그인되지 않았거나 선택한 인증 방식과 실제 계정이 다르면 실행을 확보하기 전에 중단한다. API 키 모드는 CI나 별도 서버 자동화가 실제로 필요할 때 선택한다.

기존 프로필 디렉터리는 실행 사용자 소유이고 권한이 `0700`이어야 한다. 다른 소유자·공개 권한·개인 프로필을 향하는 symlink를 발견하면 자동으로 권한을 바꾸지 않고 중단한다. 프로필이 없으면 전용 디렉터리를 이 권한으로 생성한다.

API 키 모드의 app-server는 키 전용 프로필에 `account/login/start`로 인증하며 해당 프로필의 인증 캐시에 키가 저장될 수 있다. 이 경로도 소유자 전용 영속 볼륨으로 보호한다. 인증 모드나 프로필을 바꿀 때 기존 대화의 네이티브 이력이 새 프로필에 있다고 가정하지 말고 새 대화를 시작한다. `agent:login`, `agent:login:status`, `agent:logout`은 ChatGPT 전용 프로필을 관리한다.

웹 서버에서 `LIFE_OS_AGENT_CHAT_ENABLED=true`를 설정하면 소유자에게 전역 대화 패널과 `/chat`을 제공한다. 실행기 ID와 영속 프로필은 같은 호스트·볼륨에 연결해 유지한다. 대화 이력은 BASE에 저장하며 네이티브 thread/turn ID는 브라우저에 제공하지 않는다. 작업마다 app-server를 새로 시작하고 마지막 성공 turn에서 분기하므로 실패·취소·임대 만료된 분기를 다음 답변의 출발점으로 사용하지 않는다. 성공 anchor와 누적 사용량 baseline을 함께 저장한다. 프로필 볼륨이 유실되면 기존 네이티브 대화를 이어갈 수 없으므로 새 대화를 시작한다.

진행 상태는 generation·증가 revision이 있는 누적 스냅샷으로 저장하고 SSE로 전달한다. 구조화 JSON에서 안전하게 해독한 `summary` 문자열만 작성 중 답변으로 표시하며, 원시 JSON이나 내부 추론은 보내지 않는다. 대화마다 한 번에 한 실행을 허용하며 개인 사용 횟수·대화 보관 개수 제한은 없다. 긴 이력은 커서로 나눠 조회한다. 추천·지식 저장·할 일 변경은 별도의 브라우저 승인 없이 반영되지 않는다. 사용자별 초안과 선택 대화는 로컬 저장소에 복원한다.

## 현재 Codex에서 BASE 연결

BASE의 설정 → Codex 연결에서 읽기 전용 토큰을 발급한다. 연결 주소는 `/api/agent/mcp`다. 발급한 원문은 한 번만 표시되며 서버에는 해시만 저장된다. 기본 유효기간은 30일이고 설정에서 즉시 폐기할 수 있다. 이 토큰에는 계획 승인 권한이 없다.

CLI에서 토큰을 안전하게 `BASE_MCP_TOKEN` 환경변수로 설정한 뒤 다음 형식으로 등록한다. 실제 토큰을 명령문, 저장소나 이 문서에 넣지 않는다.

```sh
codex mcp add base --url https://YOUR_BASE_HOST/api/agent/mcp --bearer-token-env-var BASE_MCP_TOKEN
```

`YOUR_BASE_HOST`는 설정에 표시된 실제 주소로 바꾼다. Codex 프로세스가 해당 환경변수를 읽을 수 있어야 한다. 웹의 오늘 정리 버튼은 이 개인 토큰을 재사용하지 않고 작업별 짧은 실행 토큰을 사용한다. CLI/MCP 사용만으로 별도 agent-worker를 시작할 필요는 없다.

## 제어와 실행 수명

제어 요청은 `POST /api/internal/agent-worker`로 보낸다. JSON body의 `action`은 `claim`, `heartbeat`, `progress`, `complete`, `fail`이며 모든 요청에 고정 `workerId`를 포함한다. 확보 후 요청에는 `id`, `generation`을 포함하고 진행은 `progress`, 완료는 `result`와 선택적 최종 `progress`, 실패는 허용된 `errorCode`와 선택적 최종 `progress`를 보낸다.

각 요청마다 새 UUID를 만들고 다음 헤더로 인증한다.

- `x-agent-timestamp`: epoch milliseconds 문자열.
- `x-agent-request-id`: 새 UUID.
- `x-agent-signature`: `HMAC_SHA256(secret, timestamp + "\n" + requestId + "\n" + rawBody)`의 hex.

HTTP redirect는 거부하고 TLS 검증을 유지한다. 제어 요청 전체는 5초로 제한하며 요청 본문과 응답은 각각 256KiB를 넘기지 않는다. 완료·실패 응답은 실행 ID·generation·상태만 돌려주고, 큰 출처·변경안은 브라우저 조회에서 받는다. 인증/재전송/잘못된 응답은 실패로 처리한다. 확보 응답의 `mcpUrl`은 같은 서버 origin의 `/api/agent/mcp`여야 한다.

동시 실행은 프로세스당 하나다. protocol 2의 빈 claim에서 웹이 queued/running 작업이 없다고 확인한 경우 1시간 유휴 대기를 허용한다. 남은 실행이 있으면 30초 간격으로 복구 상태를 확인한다. 새 요청의 wake는 대기 중이나 claim과 대기 사이에 도착해도 다음 확인을 앞당긴다. 실행이 끝나면 다음 작업을 바로 확보하고 성공한 빈 claim 뒤에만 쉰다.

오류 시 30초부터 지수적으로 대기를 늘리며, 평상시 상한은 1시간이다. pending 작업 복구 구간의 일반 오류 상한은 1분이지만 인증·프로토콜·요청 제한과 서버의 `Retry-After`는 더 긴 재시도 하한을 적용한다. 새 wake가 와도 오류 대기 하한을 우회하지 않는다. 작업의 10분 TTL과 최대 실행 시간은 그대로이므로 장시간 장애·예산 중지 뒤에도 작업이 유효하다고 가정하지 않는다. 유휴 1시간 조회의 월간 계산과 두 워커의 합산은 [월간 데이터베이스 예산](database-budget.md)에 기록한다.

실행은 서버 deadline과 180초 중 먼저 도달하는 시간까지 허용한다. 10초마다 heartbeat를 보내며 서버 임대의 기본 30초보다 짧게 유지한다. heartbeat가 실패하거나 `continue:false`이면 자식을 중단한다. 빠른 실행도 완료 제출 직전에 heartbeat로 소유권을 확인한다. 완료 저장과 취소/generation의 최종 판정은 서버가 담당한다.

SIGTERM/SIGINT는 신규 확보를 중단하고 실행 중 자식 그룹에 SIGTERM을 보낸다. 자식이 10초 안에 종료하지 않으면 그룹 전체에 SIGKILL을 보낸다. 정상 또는 비정상 자식 종료 뒤 남은 하위 프로세스도 종료한다. 제어 요청의 최대 대기까지 고려해 배포 stop grace period는 최소 30초로 둔다. 서버에서 임대가 만료된 실행을 복구하므로 강제 종료 직전 실패 제출의 성공을 전제하지 않는다.

`GET /healthz`는 supervisor 생존을 확인하며 종료 중에는 503이다. `GET /readyz`는 설정과 선택한 로그인 방식 확인, 제어 API 확보 요청이 성공한 이후에만 200이다. 로그인·제어 요청 오류 또는 종료 중에는 503이다. 응답의 `wakeProtocol: 2`, `idlePollMs: 3600000`, 실제 배포 커밋과 같은 `sourceRevision`을 함께 확인한다. `sourceRevision: "unknown"`은 배포 확인 근거가 아니다. readiness는 모델 접근 권한이나 전체 MCP 실행 성공을 보장하지 않는다. health 응답과 로그에는 개인 데이터나 원문 오류를 포함하지 않는다.

## 모델 프로세스 경계

supervisor가 직접 모델 실행을 하지 않고 별도 Node 자식을 새로운 프로세스 그룹으로 실행한다. 작업 정보는 stdin으로 전달하고 실행 토큰은 `BASE_AGENT_TOOL_TOKEN` 환경변수로 전달한다. 자식 환경은 선택한 인증 방식의 모델 키, 이 토큰, 앱 소유 `HOME`/`CODEX_HOME`/`TMPDIR`, 고정 `PATH`/locale/runtime 값만 허용한다. 상위 환경, worker 비밀값, DB URL, `NODE_OPTIONS`, proxy나 개인 Codex 설정을 상속하지 않는다. SDK와 app-server가 시작하는 CLI에도 같은 명시적 환경 목록을 다시 적용한다.

작업마다 새 임시 HOME과 빈 작업 디렉터리를 만들고 종료 후 삭제한다. BASE 전용 CODEX_HOME은 로그인 갱신과 대화 연속성을 위해 유지한다. Codex는 read-only sandbox, `approvalPolicy:never`, shell tool 및 web search 비활성화를 사용한다. 개인 AGENTS/skills/plugin 설정을 복제하지 않는다. MCP는 `required:true`와 `enabled_tools`로 다음 도구만 노출한다.

Today 정리는 `get_today_context`, `propose_plan` 두 도구와 고정 snapshot을 사용한다. 전역 대화는 여기에 `list_tasks`, `list_goals`, `search_workspace`, `read_source`, `propose_action`을 허용한다. 질문에 필요한 저장 자료만 조회하고 실행별 불변 출처·revision 참조를 남긴다. 기존 개인 연동 PAT는 tasks/goals 읽기·추천 범위를 유지하며 경력·지식 조회나 변경안 생성 권한을 자동 부여하지 않는다. MCP 제안은 실행 generation에 묶인 초안만 만들고 도메인을 수정하지 않는다.

Today 성공에는 `turn.completed`, 필수 두 도구의 성공, schema에 맞는 최종 JSON이 모두 필요하다. 일반 대화는 도구 없이 답할 수 있으며 일정 최신성을 대화 생성 조건으로 삼지 않는다. 도구 실패, 미허용 도구/서버, command/file/web 이벤트, 20회 초과 도구 호출, 비정상 프로세스 종료와 잘못된 JSON은 실패로 처리한다. 추천은 최대 세 개이고 task ID 중복을 거부한다. 서버는 출처·변경안의 소유권과 같은 실행·generation 소속을 다시 검증한다. 모델 입력의 제목/메모/설명은 명시적으로 신뢰하지 않는 데이터로 다룬다.

자식 stdout에는 검증한 진행 스냅샷과 최종 결과·필요한 대화 anchor를 typed JSONL로 출력한다. stderr는 폐기하고 raw stdout, reasoning, 도구 응답, provider 오류를 서버 DB·로그로 전송하지 않는다. supervisor는 크기를 제한하고 알려진 모델 키/제어 비밀값/도구 토큰이 결과 문자열에 포함되면 제출하지 않는다. 실패는 정해진 코드와 허용된 최종 계측값만 전송한다. 모델·추론 수준은 실제 app-server 응답, 턴 사용량은 누적값과 확정 baseline의 차이로 기록한다. 추론 수준이 명시적 null이면 같은 모델의 `model/list` 기본값을 별도 `defaultReasoningEffort`로 기록해 화면에 “모델 기본값”으로 구분한다. 목록 조회 실패·불일치나 과거 기록의 누락값은 미측정으로 남기며 실행 모델·추론 설정은 바꾸지 않는다. SDK의 실제 모델 정보와 기존 대화의 baseline이 없는 경우는 미측정이다. 계정 전체 한도에는 관측 시각을 포함한다. 테스트 fixture는 코드에서만 주입하며 환경변수로 가짜 모델을 활성화하는 운영 경로는 없다.

영속 CODEX_HOME에는 Codex 자체의 인증 캐시와 대화 파일이 저장된다. 이 런타임 파일에는 모델 입력과 도구 응답 등 개인 정보가 포함될 수 있다. 소유자 전용 권한으로 보호하고 웹 공개 경로·일반 앱 백업·운영 데이터 복제 대상에서 제외한다. 서버 DB에 내부 추론을 저장하지 않는 것과 런타임의 자체 이력 저장은 별개다. 자동 이력 정리 정책은 인증 파일과 재개에 필요한 anchor의 보존을 고려해 운영 전에 확정한다.

이 구조는 강한 보안 격리가 아니다. 같은 UID 프로세스/`/proc` 접근, 커널과 파일시스템 경계, 자원 고갈을 환경 필터만으로 차단할 수 없다. 신뢰된 개인 단일 사용자 컨테이너에서만 운영하며 Docker socket, 호스트 폴더와 다른 서비스 자격증명을 마운트하지 않는다. 다중 사용자나 신뢰할 수 없는 코드 실행 전에는 job별 컨테이너/사용자 격리가 필요하다.

## Dokploy

빌드 context는 저장소 루트, Dockerfile은 `apps/life-os-agent-worker/Dockerfile`, 내부 포트는 `3003`이다. 모델 실행 서비스 하나를 별도로 만들고 위 환경만 주입한다. 비루트 `node` 사용자와 `dumb-init`으로 실행한다. 컨테이너 메모리/CPU/PID 제한 및 네트워크 egress 정책을 설정한다. MCP 서버와 OpenAI 모델 endpoint 접근이 필요하며 범용 인터넷 차단은 배포 네트워크 계층에서 적용한다. 이미지에 개인 설정이나 인증 원문을 넣지 않는다. BASE 전용 CODEX_HOME만 소유자 전용 영속 볼륨으로 연결하고 다른 앱·사용자의 프로필을 함께 마운트하지 않는다.

Docker 빌드 인자 `SOURCE_COMMIT`에 실제 배포 커밋 SHA를 전달한다. 이미지가 `LIFE_OS_AGENT_SOURCE_REVISION`으로 이를 노출하므로 배포 후 health/readiness 응답과 대조한다. 기본 `unknown`을 그대로 둔 이미지는 revision 확인을 마친 것으로 처리하지 않는다. 웹의 GitHub `quality`와 Vercel `Deployment Checks`도 통과해야 한다. 알림 worker는 별도 내용 기반 `sourceRevision`을 쓰므로 해당 목표 해시를 인증된 `/readyz`와 수동 대조한다.

배포 이미지에는 빌드된 실행 파일이 있으므로 컨테이너의 같은 사용자·환경·영속 볼륨에서 `node dist/auth-entry.js login --device-auth`로 로그인하고 `node dist/auth-entry.js status`로 확인한다. 브라우저 승인은 운영자가 완료한다. worker를 재시작해도 해당 볼륨의 인증과 대화 파일을 유지한다.

macOS 로컬 검사에서는 HMAC/URL/환경 계약, SDK 옵션과 이벤트 검증, 실제 Node 자식 및 손자 프로세스의 취소/timeout/종료를 모델 호출 없이 검증한다. 고정 CLI의 설정 파싱과 빈 프로필의 app-server 초기화·계정 조회도 별도로 확인한다. Docker 빌드, 실제 Linux 컨테이너 sandbox/파일/셸/네트워크 접근과 SIGTERM, ChatGPT 로그인 후 실제 모델→MCP 답변은 이 검사만으로 검증되지 않는다. 배포 전 해당 환경에서 확인해야 한다. 전역 대화는 독립적인 BASE 이력을 사용하며 Codex 앱 채팅을 공유하지 않는다. 새 웹의 migration·배포 검사·운영 별칭 연결과 worker의 protocol·revision을 함께 확인한다. 실제 Neon 월간 소비를 계측하기 전에는 무료 한도를 월말까지 유지하는 운영 목표를 검증했다고 선언하지 않는다.

공식 근거: [Codex 인증](https://learn.chatgpt.com/docs/auth), [Codex SDK](https://learn.chatgpt.com/docs/codex-sdk), [Codex app-server](https://learn.chatgpt.com/docs/app-server), [Codex configuration reference](https://learn.chatgpt.com/docs/config-file/config-reference). 실제 지원 옵션과 JSON-RPC 계약은 설치된 SDK/CLI `0.163.0` 선언·schema generator와 대조한다.

## GitHub Actions에서 AI worker 자동 배포

AI worker 배포는 알림 worker의 Dokploy webhook과 분리한다. CI의 `deploy-agent-worker`는 `quality`가 성공한 main push 또는 main에서 `deploy_agent_worker=true`로 실행한 수동 workflow 뒤에만 동작한다. 매번 현재 main의 상태를 대조하므로, 이전 worker 변경의 CI가 실패했다가 후속 웹 변경에서 성공한 경우에도 누락된 배포를 복구한다. 배포 동시 실행은 별도 그룹에서 취소 없이 직렬화한다. CI 실행 요금·runner 가용성은 이 배포 코드와 별개이며, 실패하거나 실행되지 않은 `quality`를 건너뛰는 경로는 없다.

GitHub environment `life-os-agent-worker-deploy`는 main만 허용하고 다음 전용 secrets를 설정한다. 기존 개인 SSH 키를 재사용하지 않는다.

- `LIFE_OS_AGENT_DEPLOY_HOST`, `LIFE_OS_AGENT_DEPLOY_USER`(`deploy`), `LIFE_OS_AGENT_DEPLOY_PORT`.
- `LIFE_OS_AGENT_DEPLOY_SSH_KEY`: 이 배포만 허용하는 전용 비공개 키.
- `LIFE_OS_AGENT_DEPLOY_KNOWN_HOSTS`: 별도 확인한 서버 host key. 런타임 `ssh-keyscan`이나 host key 검증 해제는 사용하지 않는다.

CI wrapper는 일회성 `GITHUB_TOKEN`(`contents:read`, `actions:read`)과 SHA·run ID·attempt만 크기가 제한된 JSON stdin으로 보낸다. 토큰을 인자·파일·로그에 넣거나 호스트 PAT로 보관하지 않는다. SSH 키·known_hosts는 CI의 소유자 전용 임시 디렉터리에 쓰고 종료 후 삭제한다. 원격 명령은 고정 문자열 `deploy-v1`뿐이다.

서버 운영자가 다음 두 파일을 설치한다. main의 배포 스크립트 변경이 원격 배포 helper를 자동으로 교체하지 않으므로 helper 변경은 검토 후 별도 설치한다.

- `scripts/life-os-agent-deploy.py` → `/home/deploy/.local/libexec/life-os-agent-deploy/deploy.py`, deploy(UID 1000) 소유, `0700`. 상위 작업 전용 디렉터리도 deploy 소유 `0700`으로 만든다. Python 3.12.3 표준 라이브러리만 사용한다.
- `/home/deploy/.local/libexec/life-os-agent-deploy/config.json`, deploy 소유, `0600`, 내용은 `{"serviceId":"d117gxwdhwg946btpuqvmrax4"}`. 서비스 ID가 바뀌면 운영자가 확인 후 이 파일만 갱신한다. 요청 JSON으로 서비스나 경로를 선택할 수 없다.

deploy의 `authorized_keys`에 전용 공개 키를 다음 제한으로 등록한다. placeholder에는 전용 키의 공개 부분만 넣는다.

```text
restrict,command="/home/deploy/.local/libexec/life-os-agent-deploy/deploy.py" ssh-ed25519 <dedicated-public-key>
```

helper는 deploy(UID 1000) 실행과 `SSH_ORIGINAL_COMMAND=deploy-v1`을 확인하며, 일반 shell·SFTP·임의 명령을 제공하지 않는다. Docker 접근은 로컬 `/var/run/docker.sock`으로 고정한다. 배포 권한은 검증된 main의 Dockerfile을 root Docker daemon에서 빌드할 수 있는 권한이므로 해당 main과 전용 키를 같은 운영 신뢰 경계로 관리한다.

서비스는 기존 단일 Swarm node `vmi3243154`에 고정된 `life-os-agent-worker` 하나만 허용한다. 복제본 1개, update/rollback parallelism 1, `stop-first`, update failure action `rollback`, update/rollback monitor 30초, stop grace 30초를 사전에 설정한다. 다중 node, 다른 서비스 ID/이름, 정책 불일치, 서비스 환경의 `LIFE_OS_AGENT_SOURCE_REVISION` 덮어쓰기는 배포를 거절한다. 기존 환경, secret, CODEX_HOME 볼륨, 네트워크, 실행 명령은 자동 배포에서 바꾸지 않는다.

원격 helper는 다음 근거를 GitHub API로 직접 확인한다. 저장소는 private `dielenol/BASE`의 숫자 ID `1300047178`로 고정하고 workflow 경로 `.github/workflows/ci.yml`, main branch, push/수동 event, SHA, 현재 run attempt, 같은 attempt의 `quality` job 성공을 대조한다. 배포 job 자신이 실행 중이므로 전체 workflow 완료는 요구하지 않는다. main이 바뀌면 이전 실행은 배포를 생략하고, main을 확인할 수 없으면 실패한다. 빌드 직전과 서비스 변경 직전에 다시 확인한다.

소스는 고정 GitHub SHA archive API에서 받는다. HTTPS와 해당 SHA의 `codeload.github.com` redirect만 허용하며 redirect에는 Authorization을 전달하지 않는다. 압축 64MiB, 해제 256MiB, 항목 20,000개를 상한으로 삼는다. traversal, symlink/hardlink, 중복 경로, 특수 파일, 위험한 권한을 거부한다. root의 `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `.dockerignore`와 `apps/life-os-agent-worker/`만 별도 `0700` 임시 디렉터리에 추출한다. CI가 임의 archive를 업로드하는 경로는 없다.

선택한 build context의 경로·실행 비트·파일 길이·내용을 해시하고 이미지와 서비스의 `io.life-os.agent-worker.context-sha256`, `io.life-os.agent-worker.source-revision` label을 대조한다. context가 같고 현재 task의 실제 image ID와 `/readyz`까지 기존 revision으로 정상일 때만 빌드·재시작을 생략한다. 이때 로그는 `unchanged_ready source_revision=<기존 SHA> current_main=<현재 SHA>`로 구분하며 기존 이미지를 새 main SHA로 표시하지 않는다. 웹 코드만 바뀐 main push마다 AI 프로세스를 재시작하지 않는다.

변경이 있으면 `SOURCE_COMMIT=<검증한 SHA>`로 서버에서 이미지를 빌드한다. 빌드 전 서비스 설정을 저장하고 변경 직전·완료 후에 대조한다. 이전 image ID에 전용 `life-os-agent-worker:rollback-<image ID>` tag를 고정해 같은 SHA를 다시 빌드해도 원본을 보존하며, 이미 같은 tag가 다른 ID를 가리키면 중단한다. 배포 이미지는 `life-os-agent-worker:image-<실제 image ID>`로 고정하고, 재빌드용 임시 tag는 운영 서비스가 참조하지 않는다. helper가 변경하는 것은 이미지와 위 두 관리 label뿐이다. Docker Unix API에 확인한 `Version.Index`를 함께 보내므로 확인 뒤 다른 운영자가 서비스를 변경하면 갱신이 충돌로 중단된다. 실제 서비스 task의 컨테이너 안에서 포트 `3003`의 `/readyz`를 호출해 HTTP 200, `status: "ok"`, `wakeProtocol: 2`, `idlePollMs: 3600000`, 기대 `sourceRevision`을 확인하고 Swarm update state `completed`까지 기다린다. `/healthz` 성공으로 `/readyz`의 503을 대신 통과시키지 않는다.

호스트 파일 lock과 CI concurrency로 배포를 직렬화한다. 통상 작업은 780초, 실패 시 별도 rollback은 최대 180초로 제한하며 서버 hard deadline 1020초는 SSH 1100초·job 20분보다 짧다. 배포 변경 시도 후 실패·종료 신호는 서비스가 여전히 이번 배포의 이미지·관리 label·기존 설정을 유지할 때만 이전 이미지와 기존 관리 label로 복귀를 시도한다. 운영자의 후속 변경은 덮어쓰지 않는다. Swarm이 이미 자동 복귀한 경우 추가 갱신 없이 `rollback_completed` 상태와 이전 image ID·readiness를 확인한다. 복귀 revision의 실제 readiness까지 성공해야 `deployment_failed_rollback_ready`로 기록하고 배포 job은 실패한다. 월간 예산 차단 등으로 새 이미지와 이전 이미지가 모두 준비되지 않으면 `deployment_failed_rollback_unverified`이며 복구 성공이라고 보고하지 않는다. 로그인·영속 볼륨·웹 예산 설정을 이 배포 과정에서 우회하거나 교체하지 않는다.

로컬에서 `PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests/deployment -p test_agent_deploy.py`로 오프라인 동작 검사를 실행할 수 있다. 같은 검사와 shell 문법·CI 조건 검사는 `src/lib/agent-worker-deployment.test.ts`를 통해 `pnpm check`에도 포함된다. 이 검사는 GitHub run 검증, 안전한 추출, 동일 context 생략, revision/readiness, 설정 보존, rollback, 비밀값 비출력을 다루며 실제 SSH·서버 빌드·운영 readiness의 성공 근거를 대신하지 않는다.
