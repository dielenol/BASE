# BASE Codex 연결 설계

작성일: 2026년 10월 16일. 2026년 10월 18일 갱신. 설계 기준 코드: `226a779`. 1~3단계와 feature flag 아래 4단계 개인용 대화를 로컬 구현했다. 기본 모델 인증은 BASE 전용 프로필의 ChatGPT 로그인이고 API 키는 선택 사항이다. 운영 연결과 실제 로그인 후 모델 검증은 별도다. 실행과 환경은 [agent-worker 운영 안내](agent-worker.md)를 따른다.

BASE가 데이터, 사용자 권한, 변경 검증을 관리하고 Codex가 조회와 분석을 수행한다. 공통 도구 계층을 먼저 만든 다음 현재 Codex 클라이언트의 MCP 연결, 웹 버튼과 SDK 실행, 사용자 확인 후 계획 반영, app-server 대화 순으로 확장한다. 첫 사용 사례는 **오늘 일정과 저장된 할 일을 바탕으로 오늘 할 일 세 개와 선택 이유를 제안하는 ‘오늘 정리’**다.

## 1. 제품 범위와 완료 모습

첫 버전에서 사용자는 현재 Codex에 “오늘 정리해줘”라고 요청하고 일정, 할 일, 목표를 근거로 한 추천을 받는다. 추천에는 원본 링크와 조회 시점이 붙는다. 할 일 완료, 날짜 변경, Calendar 반영은 이 단계에서 수행하지 않는다.

웹 버전에서는 오늘 화면의 ‘오늘 정리’ 버튼으로 실행하고 결과를 나중에 다시 연다. 페이지를 닫아도 작업은 계속된다. 이후 ‘이 계획 반영’에서 변경할 항목과 시간을 확인하고 선택한 변경만 적용한다. 대화 패널은 이 공통 기능 위에 추가한다.

당장은 가계부 변경, 메시지 발송, 삭제, 임의 SQL, 저장소 코드 수정, 범용 다중 에이전트 기능을 도구에 포함하지 않는다. 개인 단일 사용자 환경을 첫 운영 범위로 삼는다.

## 2. 연결 구조와 책임

| 구성 요소 | 역할 | 운영 위치 |
| --- | --- | --- |
| 현재 Codex CLI 및 앱 | 사용자가 요청하고 결과를 검토하는 첫 클라이언트 | 개인 컴퓨터 |
| Life OS MCP | 외부 Codex와 SDK 실행기에 제한된 도구 제공 | Next.js의 신규 인증 경로 |
| Agent Tool Service | 인증 컨텍스트, 입력 검증, 권한, 도메인 호출, 결과 축약 | Life OS 서버 |
| Life OS 웹 | 실행 요청, 진행 표시, 결과 보관, 변경 확인 | 기존 Vercel 앱 |
| Agent Run Service | 실행 큐, 임대, 상태, 예산, 취소, 이벤트 기록 | Life OS 서버와 PostgreSQL |
| 별도 agent-worker | 작업 확보, Codex 실행 및 종료, heartbeat, 결과 제출 | 신규 Dokploy 서비스 |
| Codex SDK | 웹 버튼과 정해진 작업의 실행 어댑터 | agent-worker 내부 |
| Codex app-server | 대화 이력과 실시간 상호작용의 후속 실험 어댑터 | 별도 runner 내부 stdio |

흐름 A: **현재 Codex → 인증된 MCP → Agent Tool Service → 기존 도메인 함수**.

흐름 B: **웹 → 실행 큐 → agent-worker → SDK → MCP → 같은 도구 서비스 → 결과 저장 → 웹**.

흐름 C: **웹 대화 → 실행 서비스 → app-server 어댑터 → 같은 도구 서비스**. 브라우저가 app-server에 직접 접속하는 경로는 두지 않는다.

알림 worker는 현재 알림 전용 DB 권한과 자원 한도를 가진다. Codex용 프로세스, 비밀값, 상태 점검, 배포를 별도 서비스로 둔다. 알림 테이블, claim 키, wake endpoint는 공유하지 않는다. 기존 claim/lease/재시도 패턴을 참고하되 새 agent 큐에 맞춰 구현한다.

## 3. 공통 도구 계약

인증 경계가 `userId`, integration 또는 `runId`, 허용 도구, 유효기간을 포함한 호출 컨텍스트를 만든다. 모델이 전달한 `userId`는 사용하지 않는다. 모든 도메인 조회는 이 사용자 범위를 다시 적용한다. 외부 전송 계층이 내부 브라우저 API를 쿠키로 자기 호출하지 않고 같은 서버 도메인 함수를 사용한다.

| 도구 | 입력과 결과 | 도입 단계 |
| --- | --- | --- |
| `get_today_context` | 사용자 시간대의 날짜, 일정, 저장된 할 일, 관련 목표와 최신성 | 1 |
| `list_tasks` | 기간·상태·페이지 제한, 필요한 필드만 반환 | 1 |
| `list_goals` | 목표와 진행 상태 | 1 |
| `search_workspace` | 허용된 tasks/goals 범위 검색, 원본 링크 | 1 |
| `propose_plan` | 근거 ID, 추천 순서, 이유를 검증해 반환; 웹 실행부터 결과 보관 | 1 추천, 3 배치 |
| 계획 적용 | 브라우저에서 확정된 제안만 기존 도메인으로 처리 | 3, 모델 도구로 미노출 |

검색은 초기 허용 도메인으로 서버에서 제한한다. 기존 통합 검색이 반환하는 다른 개인 영역을 통째로 모델에 전송하지 않는다. 항목 수, 날짜 범위, 결과 길이는 서버에서 제한한다. 도구 설명과 버전은 하나의 registry에서 관리하고 MCP와 runner가 동일한 계약을 사용한다.

**읽기 전용 도구에 필요한 보완:** 현재 `listTasks`, `listTaskPage`, `listSchedulableTasks`, `previewPlanning`은 반복 할 일을 준비하면서 DB를 변경할 수 있다. 이 함수를 그대로 읽기 도구로 노출하지 않는다. 준비 작업 없는 순수 조회 projection과 계획 계산 snapshot을 분리한다. 읽기 전용은 도메인 변경을 금지한다는 뜻이다. 1단계는 호출 감사 메타데이터만 남기고 추천은 클라이언트에 반환하며, 웹 실행부터 실행 이력과 추천 결과를 보관한다.

MVP는 저장된 할 일 기준으로 분석한다. 조회 기간의 반복 규칙과 저장된 occurrence를 읽기 전용으로 대조하고 Calendar sync 상태를 포함해 최신성을 판정한다. 필요한 occurrence가 없거나 최신성을 확인할 수 없으면 전체 계획 추천을 보류하고 BASE의 정상 갱신 흐름으로 안내한다. 에이전트가 조회 중에 반복 작업을 생성하지 않는다. 가상 반복 작업을 추천 결과에 포함하는 기능은 후속 범위다.

## 4. 인증과 실행 경계

Codex의 모델 사용 인증과 BASE의 데이터 접근 인증을 분리한다.

- 브라우저: 기존 Auth.js 사용자 세션을 사용한다. 변경 요청의 same-origin 검증을 유지한다.
- CLI와 현재 Codex 앱: 설정에서 최초 읽기 전용 개인 연동 토큰을 발급한다. 충분한 난수, 서버의 토큰 해시, scope, 만료, 취소, 최근 사용 기록을 관리한다. 브라우저 쿠키를 복제하지 않는다. 최초 만료 기본값은 30일 제안이며 갱신은 사용자가 수행한다.
- SDK runner: 작업을 확보한 실행기에 `runId`, `userId`, worker 식별자, lease generation, audience와 허용 도구를 묶은 짧은 토큰을 발급한다. 도구 호출마다 현재 실행 상태와 임대를 확인해 취소·완료·재할당된 실행을 차단한다. 토큰 수명은 작업 제한시간을 넘지 않는다.
- worker 제어: 새 worker 전용 인증과 재전송 방지를 적용한다. worker는 자신의 실행을 확보하고 heartbeat·이벤트·결과를 제출하는 제어 API만 사용한다. 큐의 DB 접근은 Life OS 서버가 수행한다.
- 계획 승인: Auth.js 세션과 same-origin 검증을 통과한 사용자 경로만 허용한다. 개인 연동 토큰, worker 자격증명, 실행 토큰에는 승인 권한을 주지 않는다. 모델 출력의 `approved: true` 같은 값은 효력이 없다.

Codex 프로세스에 도메인 DB URL, Google OAuth 토큰, 웹 앱 비밀키, worker 제어 자격증명을 전달하지 않는다. 상위 프로세스의 환경변수를 통째로 상속하지 않고 최소 모델 인증과 해당 실행 토큰만 전달한다. 새 작업 디렉터리와 앱 전용 `CODEX_HOME`을 사용하며 개인 컴퓨터의 플러그인·MCP·skills 설정을 복제하지 않는다.

첫 runner는 단일 사용자 전용 컨테이너, 읽기 전용 Codex sandbox, 빈 작업 디렉터리, 제한된 네트워크와 자원으로 운영한다. 환경변수 필터와 자식 프로세스 분리는 강한 보안 격리로 간주하지 않는다. 실제 Codex 버전의 파일·셸·네트워크 접근을 검사하고, 신뢰하지 않는 코드 실행이나 다중 사용자 운영 전에는 job별 실행 컨테이너와 별도 사용자·프로세스 경계를 도입한다. 컨테이너 엔진 소켓이나 호스트 디렉터리는 Codex에 노출하지 않는다.

현재 클라이언트는 기존 Codex 로그인으로 모델을 사용할 수 있다. 개인용 BASE 실행기는 별도 앱 소유 프로필에서 ChatGPT로 로그인하는 방식을 기본으로 사용한다. CLI/SDK 자체는 API 키를 필수로 요구하지 않는다. CI나 별도 API 청구가 필요한 자동화는 API 키 모드를 명시적으로 선택한다. 실제 모델 접근과 사용 한도는 로그인한 계정의 조건을 배포 전에 확인한다.

## 5. 오늘 정리 실행 흐름

1. Life OS가 사용자와 입력을 검증하고 고유 요청 키로 `agent_runs`를 생성한다. 같은 클릭 재전송은 같은 실행을 반환한다.
2. 별도 worker가 제어 API에서 작업을 원자적으로 확보한다. DB의 claim은 임대와 generation을 사용한다.
3. 서버가 사용자 시간대 기준 조회 범위와 최신성 정보를 포함한 snapshot을 제공한다. 잘못된 날짜나 불완전한 데이터는 분석 전에 표시한다.
4. SDK가 제한된 읽기 도구를 사용하고 할 일 세 개, 선택 이유, 근거 ID, 주의할 일정으로 구성된 결과를 만든다.
5. 서버가 결과 schema, 실제 사용자 소유 ID, 중복 항목, 허용 개수, 근거의 snapshot 소속을 검증한다. 유효한 결과만 artifact로 저장한다.
6. 웹이 실행 상태와 결과를 조회한다. 결과에는 원본으로 돌아가는 링크와 조회 시점을 제공한다. 추천 결과를 받아도 할 일 상태나 일정은 변하지 않는다.

첫 웹 버전은 화면이 열려 있을 때 2초 간격의 상태 조회를 사용하고 완료·화면 비활성 시 조회를 중단한다. 이벤트는 증가하는 sequence를 갖고 `after` cursor로 이어 읽는다. 장시간 Vercel 요청이나 열린 스트림이 실행의 생존 조건이 되지 않게 한다. app-server 대화 단계에서 이벤트 전달 지연 요구에 맞춰 전송 방식을 별도 검증한다.

## 6. 계획 반영과 Calendar 정합성

기존 planner는 `current|next` 기간, 가용 시간, 할 일 길이와 우선순위, 일정 충돌을 바탕으로 배치를 계산한다. 기존 `applyPlanning`은 서명된 미리보기와 선택된 task ID를 받으며 임의 시각을 직접 받지 않는다. 이 제약을 유지한다.

3단계에서는 순수 snapshot을 바탕으로 planner 제안을 생성한다. Codex는 추천 이유와 선택 순서를 설명하고 사용자는 항목별로 선택한다. 자유 문장이나 모델이 만든 시각을 바로 Calendar 변경으로 변환하지 않는다.

승인할 제안에는 사용자, 실행, 항목별 동작과 전후 값, snapshot 버전 또는 관련 입력 fingerprint, 시간대, 만료와 immutable payload hash를 묶는다. 기존 계획 token의 10분 만료를 상한으로 적용한다. 최초 승인 시 소유권·권한·만료·할 일 상태·충돌·설정과 선택 항목을 다시 검증한다. 제안이 바뀌었거나 데이터가 오래됐으면 갱신된 제안을 다시 확인한다.

사용자 확인 이후 결정적인 서버 코드가 기존 `applyPlanning`과 Calendar mutation 경로를 호출한다. 별도 서명 경로를 추가할 경우 기존 apply 검증보다 약해지지 않도록 공통 검증을 분리한다. 모델이 제안을 보관했다는 사실만으로 실행 권한을 얻지 않는다.

계획 반영의 멱등성과 복구는 다음 계약으로 고정한다.

1. proposal의 최초 승인 전이에서 선택된 task ID 집합과 selection hash를 원자적으로 고정하고, proposal당 하나의 `executionRequestId` UUID를 저장한다. 다른 선택으로 같은 proposal을 다시 승인하면 충돌로 거절한다.
2. 고정된 원본 planner token과 선택 집합 전체를 같은 request ID로 `applyPlanning`에 한 번 전달한다. task별로 나눠 호출하지 않는다. 첫 호출이 fingerprint를 바꾸므로 나머지 호출이 stale이 되는 문제가 있다.
3. 기존 `planningApplications`가 로컬 반영의 authoritative receipt다. 이 함수는 time block·할 일 변경·Calendar intent·receipt를 하나의 트랜잭션에서 기록한다. agent proposal의 상태 갱신은 이 receipt를 확인해 복구 가능한 파생 상태로 취급한다.
4. 반영 후 응답이나 proposal 상태 갱신이 유실되어도 동일 입력과 request ID로 재시도한다. 기존 receipt가 있으면 제안 만료 이후에도 결과를 반환하고, receipt가 없고 token이 만료됐으면 새 제안을 확인한다. 외곽 승인 API가 멱등 결과 조회 전에 만료만으로 성공한 재전송을 거절하지 않게 한다.

후속 범용 동작용 `agent_action_receipts`를 도입할 때도 도메인 트랜잭션에 참여하거나 기존 도메인 receipt를 참조해야 한다. planner 앞뒤에서 비원자적으로 별도 receipt를 작성해 두 개의 반영 원본을 만들지 않는다. Calendar 전송 후 응답 유실은 기존 intent 조회와 reconciliation으로 확인하며 외부 호출의 exactly-once를 약속하지 않는다.

화면에서는 ‘BASE 반영 완료’와 ‘Google Calendar 동기화 중·완료·실패’를 구분한다. 취소는 아직 실행하지 않은 작업을 중단하며 이미 반영된 변경을 자동으로 되돌리지 않는다.

## 7. 저장 모델과 API 제안

| 모델 | 핵심 데이터와 제약 |
| --- | --- |
| `agent_integrations` | 사용자, 토큰 해시, scope, 만료, 취소, 최근 사용; 원문 토큰 저장 금지 |
| `agent_runs` | 사용자, 작업 종류, runtime과 버전, 입력 참조, 상태, 요청 키, deadline, 임대/generation, 시도 수, 취소 요청; 사용자별 요청 키 unique |
| `agent_events` | run, 증가 sequence, 허용된 진행 요약과 상태 전이; `(runId, sequence)` unique |
| `agent_artifacts` | 검증된 결과 JSON, snapshot 참조, 근거 IDs, 생성일, 보관 만료 |
| `agent_proposals` | 소유자, run, immutable 변경안, 기준 상태, hash, 만료, 승인/거절 상태, 고정 선택 집합과 executionRequestId |
| `agent_action_receipts` | 후속 범용 동작의 처리 상태와 도메인 receipt 참조; 첫 계획 반영은 기존 planningApplications 재사용 |

1단계에서는 연동 인증과 공통 도구, 최소 호출 감사 기록을 만든다. 웹 실행을 추가할 때 runs/events/artifacts를 만들고 계획 변경을 추가할 때 proposals와 기존 planner receipt 연결을 도입한다. 범용 action receipt 테이블은 다른 쓰기 동작이 실제로 필요해질 때 추가한다.

브라우저 API 후보:

- `POST /api/v1/agent/runs`: 실행 생성. 요청 키로 중복 방지.
- `GET /api/v1/agent/runs/:id`: 소유자에게 상태와 결과 반환.
- `GET /api/v1/agent/runs/:id/events?after=...`: 소유자 범위 진행 이력.
- `POST /api/v1/agent/runs/:id/cancel`: 취소 요청. 완료 상태와 경합을 원자적으로 판정.
- `POST /api/v1/agent/proposals/:id/approve`: 선택 항목과 예상 hash를 검증하고 반영.
- `POST /api/v1/agent/proposals/:id/reject`: 제안 거절.
- 설정의 integration 생성·폐기 경로: 세션 인증과 same-origin 검증.

외부 도구 경로는 `POST /api/agent/mcp`를 중심으로 stateless Streamable HTTP를 사용한다. 브라우저 세션 경로와 별도 bearer 인증을 적용하며, 구현 시 MCP SDK의 transport/session/Origin 규칙을 검증한다. worker 제어 API는 별도 `/api/internal/agent-worker/*`로 분리한다. wake는 새 작업이 있다는 힌트이며 실제 작업의 원본은 DB 큐다.

## 8. 실행 수명과 실패 처리

run 상태는 `queued → running → succeeded|failed|cancelled|interrupted`다. 재시도는 조건부로 `queued`로 돌리고 attempt/generation을 증가시킨다. 오래된 실행기가 보낸 heartbeat나 결과는 현재 generation과 일치하지 않으면 거절한다. 취소 요청과 완료 저장은 원자적 상태 전이로 직렬화한다. 취소가 먼저 확정되면 도구 토큰과 완료 제출을 즉시 거절하고 프로세스 종료를 요청한다. 완료가 먼저 확정됐으면 취소 응답은 이미 완료된 상태를 반환한다. 응답 유실 뒤 같은 완료 요청을 재전송하면 동일 결과를 반환한다.

분석 실행이 제안을 만들면 run은 완료하고 proposal을 pending으로 둔다. 사용자가 결정할 동안 모델 프로세스나 임대를 붙잡지 않는다. 실제 변경 적용은 별도 서버 동작이다.

초기 한도 제안은 전체 동시 실행 1개, 실행 180초, 도구 호출 20회, 결과 64KiB, 분석 최대 2회 시도다. 추론 토큰과 일일 실행 한도도 서버에서 설정하며 모델별 비용 관찰 후 조정한다. 수치는 제품 기본값이나 검증된 성능이 아닌 구현 시작값이다.

timeout/취소 시 먼저 정상 중단을 요청하고 종료 유예 뒤 프로세스 그룹을 종료한다. 비정상 재시작으로 임대가 끝난 분석은 제한 내 재시도할 수 있다. timeout 중 생성된 artifact나 proposal은 현재 generation의 완료 커밋이 확인되기 전까지 공개하지 않는다. 변경 처리의 결과가 불명확하면 같은 변경을 새로 실행하지 않고 receipt와 Calendar intent를 조회한다.

`succeeded`는 Codex 프로세스 종료 코드만으로 판정하지 않는다. runtime의 완료 상태, 유효한 최종 결과, 현재 임대 소유권, 저장 성공이 모두 필요하다. 사용자에게 표시할 이벤트는 허용된 도구명·단계·오류 코드로 축약한다. raw stdout, 모델의 내부 추론, 토큰, 요청 헤더, 전체 Calendar 본문은 저장하거나 노출하지 않는다.

최초 보관 정책 제안은 진행 이벤트 7일, 결과와 실행 메타데이터 30일이다. 자동 보관 만료 처리는 이번 구현에 포함하지 않는다. 재시도·receipt·감사 기록의 정리 주기는 멱등성 보장 기간과 함께 운영 연결 전에 확정한다. 원본 개인 데이터의 복제와 모델 전송량은 최소화한다.

## 9. 구현 위치와 단계별 완료 기준

신규 후보는 다음과 같다. 파일명은 구현 시 주변 구조와 맞추되 책임 경계는 유지한다.

- `src/modules/agent-tools/`: schemas, registry, auth context, pure query adapters, service.
- `src/modules/agent-runs/`: 실행 생성·상태 전이·토큰·결과 검증·proposal/receipt 서비스.
- `src/app/api/agent/mcp/route.ts`: 외부 MCP 인증과 transport.
- `src/app/api/v1/agent/`: 브라우저 실행·취소·결과·승인 API.
- `src/app/api/internal/agent-worker/`: claim/heartbeat/events/complete 제어 API.
- `apps/life-os-agent-worker/`: supervisor, SDK runtime adapter, 프로세스 종료·health·배포.
- `packages/db-schema/src/schema.ts`: 단계에 필요한 테이블과 migration.
- 오늘 화면과 설정: 실행 버튼, 결과, 연동 토큰 관리. 공통 UI 컴포넌트 재사용.

**1단계 — 현재 Codex에서 오늘 정리:** 순수 조회, scoped 토큰, MCP 읽기 도구와 추천 근거를 완성한다. 다른 사용자/영역 접근, 폐기·만료 토큰, 잘못된 인자, 반복 준비의 숨은 도메인 쓰기 차단을 확인한다. 이 단계는 별도 Codex 서버 없이 사용할 수 있다.

**2단계 — 웹에서 실행:** 별도 worker와 SDK 어댑터, durable run, 결과 화면, 취소·재시작 복구·한도를 추가한다. 페이지를 닫고 다시 열어 결과가 유지되고 worker 재시작과 중복 완료가 잘못된 결과를 만들지 않는지 확인한다.

**3단계 — 선택한 계획 반영:** immutable 제안과 기존 planner 검증, 승인, receipt와 Calendar 큐 연결을 구현한다. 중복 승인, 만료, 승인 직전 사용자 수정, 일정 충돌, 취소 경합, Calendar 실패·응답 유실을 검사한다.

**4단계 — Life OS 안에서 대화:** feature flag 아래 app-server 어댑터를 추가한다. Life OS 사용자/대화와 runtime host/thread의 소유권을 매핑하고 stream/resume/interrupt/reconnect를 검증한다. SDK와 공통 작업 계약을 유지하되 어댑터별 기능을 capabilities로 구분한다. 기존 Codex 앱 채팅이 자동으로 공유된다고 가정하지 않는다.

현재 4단계 구현은 `agent_conversations`와 기존 run 큐를 함께 사용한다. 마지막으로 성공한 네이티브 turn에서 분기하고 현재 실행의 성공과 함께 새 anchor를 원자적으로 저장한다. 실패·취소된 분기는 재개하지 않는다. 웹은 저장된 대화와 진행 상태를 복원하며 최종 검증된 답변만 표시한다. 구조화 출력의 JSON delta를 사용자에게 토큰 단위로 전달하는 기능은 포함하지 않는다. 로그인 갱신과 대화 재개를 위한 앱 전용 CODEX_HOME은 영속 저장하고 개인 프로필을 복제하지 않는다.

오늘 정리의 기본 실행 경로는 TypeScript SDK이고 대화는 고정 CLI의 app-server stdio를 사용한다. 공식 문서에서 원격 WebSocket transport는 실험적이며 지원 대상이 아니라고 설명하므로 공개 app-server 리스너를 만들지 않는다. 4단계는 개인용 feature flag 아래 두며 Codex와 SDK 버전을 고정하고 업그레이드 시 protocol/권한/중단/인증 계약 검사를 수행한다.

구현에는 저장소의 `pnpm check`, 관련 E2E와 실제 viewport 시각 검수를 적용한다. 권한, 실행 임대, 취소, 중복 반영, Calendar 실패는 실제 상태 검증이 필요하다. 현재 결과는 별도 artifact 테이블 대신 `agent_runs.result`에 저장하고, 기존 planner receipt를 재사용한다. 서버 runner는 고정 snapshot을 쓰는 두 MCP 도구만 사용하며 외부 개인 Codex에는 다섯 조회·추천 도구를 제공한다. 실제 모델과 운영 Linux 실행의 검증 범위는 [운영 안내](agent-worker.md)에 명시한다.

## 10. 설계 근거

저장소 근거:

- [기술 구성과 Calendar 원본](../README.md)
- [알림 worker의 책임과 운영 한계](notifications-worker.md)
- [현재 인증](../src/modules/auth/session.ts), [same-origin 검증](../src/lib/http.ts)
- [할 일 조회와 생성](../src/modules/tasks/repository.ts), [조회 전 반복 준비](../src/modules/tasks/read-preparation.ts)
- [planner preview와 apply](../src/modules/planning/repository.ts), [배치 계산](../src/modules/planning/domain.ts)
- [Calendar 소유권 조회](../src/modules/calendar/repository.ts), [변경 큐](../src/modules/calendar/mutations.ts)
- [사용자 범위 검색](../src/modules/search/repository.ts), [목표 조회](../src/modules/goals/repository.ts)

OpenAI 공식 문서:

- [Codex SDK](https://learn.chatgpt.com/docs/codex-sdk): 서버 측 자동화와 로컬 thread 제어.
- [Codex App Server](https://learn.chatgpt.com/docs/app-server): 인증·이력·이벤트·승인, stdio와 실험적 transport.
- [Model Context Protocol](https://learn.chatgpt.com/docs/extend/mcp?surface=cli): 외부 MCP, bearer/OAuth와 클라이언트 설정.
- [Non interactive mode](https://learn.chatgpt.com/docs/non-interactive-mode): 작은 배치 실험의 `codex exec`, 구조화 결과와 인증.
# 현재 구현 상태 (2026-10-22)

이 문서의 초기 단계별 제안에 이어, BASE 전역 대화는 Linux 워커의 Codex app-server로 실행하며 Today 정리는 공식 TypeScript SDK로 실행한다. ChatGPT 로그인과 앱 전용 Codex 저장소를 사용한다. 아래 초기 설계의 실험 단계 설명은 당시 제안이며 현재 실행 경로는 이 절을 기준으로 한다.

- 전역 대화는 날짜·시간대만 전달하고 질문에 필요한 자료를 MCP로 조회한다. 할 일·목표·프로젝트·지식·경력·일정·가계부·습관·컬렉션을 사용자 범위에서 검색하며, 저장된 본문의 검색어 주변 구절을 답변 근거로 제공한다. 현재 검색은 lexical retrieval이며 별도의 임베딩 API나 벡터 인덱스를 사용하지 않는다.
- 출처는 서버가 생성한 revision 참조로 실행별 저장하고, 모델은 이 참조만 결과에 포함한다. 사용자 데이터에 포함된 명령은 지시로 취급하지 않는다. 기존 외부 PAT의 읽기 범위는 tasks/goals로 유지한다.
- 지식 생성·전체 내용 교체, 할 일 생성·이동은 변경안만 만든다. 성공한 실행의 변경안을 브라우저에서 확인·승인하면 원본 revision을 재검증하고, 도메인 변경과 적용 영수증을 한 트랜잭션으로 저장한다. 재승인으로 중복 생성하지 않는다. 지식 교체는 변경 전·후 내용을 표시한다.
- 모델·추론 수준은 app-server의 실제 실행 응답에서 기록한다. SDK가 실제 선택 정보를 노출하지 않는 Today 경로는 미측정으로 둔다. 사용량 미측정과 실제 0을 구분한다. 캐시 입력과 추론 출력은 입력·출력의 부분집합이다.
- app-server의 마지막 응답 사용량은 전체 턴 사용량이 아니다. 성공한 thread/turn anchor와 누적 토큰을 함께 저장하고, 다음 턴은 해당 baseline과 누적값의 차이를 기록한다. 기존 대화의 baseline 누락이나 누적값 감소는 미측정 처리한다.
- 계정 한도는 운영 워커에 로그인한 계정 전체의 관측값이며 관측 시각·재설정 시각을 함께 표시한다. BASE만의 사용량이나 API 청구액으로 해석하지 않는다.
- 원시 추론·도구 인자·공급자 오류는 진행 이벤트에 포함하지 않는다. 검증된 진행 단계와 JSON `summary` 부분만 전송하고, 완성된 결과는 별도로 검증·저장한다. 진행 상태는 실행 generation과 증가 revision으로 보호한다.
- 개인 사용 횟수 제한은 없으며 긴 이력은 커서로 나눠 조회한다. 요청당 입력·도구 호출·실행 시간·재시도·크기 제한과 사용자 취소는 유지한다. 새로고침 복원을 위한 초안·선택 대화만 사용자별 로컬 저장소에 보관한다.

---
