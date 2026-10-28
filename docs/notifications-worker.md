# BASE notification worker 운영 가이드

## 책임과 배포 경계

`BASE Worker`는 BASE Web Push 예약과 전달만 처리하는 장기 실행 프로세스다. Next.js는 사용자 인증, 설정, 시간 블록 mutation과 durable job 생성을 맡고 worker는 PostgreSQL에서 due job을 claim한다. StarGate worker나 다채봇과는 물리 호스트만 공유하며 컨테이너, 환경변수, DB role, 배포와 롤백을 공유하지 않는다.

- Dokploy Project: `BASE`
- Dokploy Application: `BASE Worker`
- Git repository: `git@github.com:dielenol/BASE.git`
- Docker build context: 저장소 root
- Dockerfile: `apps/life-os-worker/Dockerfile`
- replica: `1` (DB lease가 배포 중 start-first overlap을 보호한다)
- internal port: `3002`; host port는 publish하지 않는다
- resource: CPU `0.5`, memory reservation `128–256MiB`, limit `512MiB`
- Docker log rotation: `max-size=10m`, `max-file=5`
- Traefik에는 전용 HTTPS origin을 연결하고 `/healthz`, `/readyz`, `/internal/wake`만 노출한다

## 환경변수

Dokploy Application에는 아래 값만 주입한다. 값 자체를 build arg, GitHub 로그, readiness 응답에 포함하지 않는다.

```text
DATABASE_URL=<worker 전용 pooled PostgreSQL URL>
VAPID_PUBLIC_KEY=<웹과 같은 public key>
VAPID_PRIVATE_KEY=<웹과 같은 private key>
VAPID_SUBJECT=mailto:owner@example.com
LIFE_OS_WORKER_MODE=shadow
LIFE_OS_WORKER_HOST=0.0.0.0
LIFE_OS_WORKER_PORT=3002
LIFE_OS_WORKER_READY_TOKEN=<32바이트 이상 랜덤 값>
LIFE_OS_WORKER_WAKE_SECRET=<32바이트 이상 랜덤 값>
HEALTHCHECKS_PING_URL=<선택, Life OS 전용 check URL>
LIFE_OS_DISCORD_WEBHOOK_URL=<선택, Life OS 전용 운영 채널 webhook>
```

운영 기본값은 `DATABASE pool max=2`, connection idle `20s`, recovery scan `10m`, lease `2m`,
batch `50`, job/Push 동시성 `5`, Push timeout `10s`, 최대 delivery attempt `8`이다.
큐가 비었거나 미래 예약만 남았을 때는 recovery scan을 `60m`까지 늦춰 Neon이
자동 일시 중지될 시간을 확보한다. 기본 `shadow` 모드와 owner가 `legacy`·`paused`인
active 모드도 같은 idle 규칙을 적용한다. active 모드이고 owner가 `worker`일 때는
DB에서 읽은 정확한 due 시각과 recovery 시각 중 빠른 시각에 처리하므로
예약이 있다는 이유만으로 `10m`마다 DB를 깨우지 않는다.
processing lease, 만료된 job, 원래 예약 시각이 지난 재시도·지연 job이 있으면 기존 recovery 간격을 유지한다.
인증된 Wake는 대기를 즉시 중단하고 새 due 시각을 읽는다. DB 실패는 `30s`부터
지수 backoff로 재시도하며 상한은 idle `60m`가 아닌 기존 recovery 간격이다.
Wake가 유실된 새 작업·설정 변경은 다음 recovery까지 최대 `60m` 지연될 수 있으므로,
짧은 유효기간의 알림은 Wake 실패 동안 만료될 수 있다. 이미 읽은 예약과 재시도·lease 복구의
타이머는 이 유실 복구 지연과 별개다. 이 절약은 worker의 주기적 조회에 한정되며
웹 요청이나 다른 DB 사용자가 Neon을 깨우는 경우까지 막지는 않는다.
기존 Wake 유실 복구 허용치 `10m`를 유지하려면
`LIFE_OS_WORKER_IDLE_SCAN_INTERVAL_MS=600000`으로 설정한다. 허용 범위는
`60000–3600000ms`이며 기본값은 `3600000ms`다. idle 간격을 recovery 간격보다 작게
설정하면 recovery 간격으로 올려 적용한다. 짧게 설정할수록 idle DB 조회가 늘어난다.
조정이 필요할 때만 `LIFE_OS_WORKER_DATABASE_IDLE_TIMEOUT_MS`,
`LIFE_OS_WORKER_DATABASE_CONNECTION_TIMEOUT_MS`, `LIFE_OS_WORKER_RECOVERY_INTERVAL_MS`,
`LIFE_OS_WORKER_IDLE_SCAN_INTERVAL_MS`,
`LIFE_OS_WORKER_LEASE_MS`, `LIFE_OS_WORKER_BATCH_SIZE`,
`LIFE_OS_WORKER_JOB_CONCURRENCY`, `LIFE_OS_WORKER_PUSH_CONCURRENCY`,
`LIFE_OS_WORKER_PUSH_TIMEOUT_MS`, `LIFE_OS_WORKER_MAX_DELIVERY_ATTEMPTS`를 설정한다.

Next.js/Vercel에는 다음 두 값을 함께 설정한다.

```text
LIFE_OS_WORKER_URL=https://<worker 전용 origin>
LIFE_OS_WORKER_WAKE_SECRET=<Dokploy과 동일한 값>
```

GitHub Environment `life-os-worker-deploy`에는 다음 secrets를 설정한다.

```text
DOKPLOY_LIFE_OS_WORKER_WEBHOOK
LIFE_OS_WORKER_READY_URL=https://<worker 전용 origin>/readyz
LIFE_OS_WORKER_READY_TOKEN
```

worker에는 `AUTH_SECRET`, Google OAuth/token 암호화 키, Blob·backup 비밀을 주입하지 않는다. Worker용 PostgreSQL role에는 아래 범위만 부여한다.

- `SELECT`: `users`, `tasks`, `projects`, `time_blocks`, `external_events`, `calendar_mutation_queue`, `notification_preferences`, `today_digest_schedules`, `today_digest_acknowledgements`, `notification_dispatch_control`
- `SELECT/UPDATE/DELETE`: `push_subscriptions`
- `SELECT/INSERT/UPDATE/DELETE`: `notification_jobs`, `notification_job_deliveries`, `worker_heartbeats`
- migration 및 Auth/Google/backup 테이블 권한 없음

role과 password는 DB 관리 채널에서 생성하고 저장소에 SQL password나 연결 문자열을 남기지 않는다. migration은 계속 Vercel production build 한 곳에서만 실행한다.

## CI 배포 판정

`main` push의 `quality`가 통과하면 운영 워커의 상태를 목표 상태와 대조한다. 최근 커밋의 변경 파일만 비교하지 않으므로, 앞선 커밋의 품질 검사 실패로 누락된 워커 배포도 다음 성공한 실행에서 복구한다.

- 목표 `sourceRevision`은 `apps/life-os-worker/source-revision.mjs`가 워커·공유 패키지·의존성 파일 내용으로 계산한 해시이며 Git 커밋 SHA와는 다르다.
- 인증된 `/readyz`가 HTTP 200, `ready: true`, 목표 해시 일치를 모두 만족할 때만 재배포를 건너뛴다. 불일치·일시적인 연결 실패·미준비 상태면 배포한 뒤 준비 상태와 정확한 해시를 다시 검증한다. 인증 오류(401/403)는 즉시 실패 처리하며 웹훅으로 우회하지 않는다.
- `workflow_dispatch`에서 `deploy_worker=true`를 선택하면 같은 해시여도 강제로 재배포한다. false, PR, `main` 외 브랜치는 워커 배포를 실행하지 않는다.
- 워커 배포 단계는 직렬 실행한다. 현재 원격 `main` SHA를 확인할 수 없으면 실패하고, 이미 새 커밋에 밀린 CI 실행은 배포를 건너뛰며 최신 실행이 상태를 맞춘다. 이 순간의 SHA 확인이 이후 push와의 원자성을 보장하지는 않으므로 최종 해시 검증도 생략하지 않는다.

## 모니터링

- `GET /healthz`: 프로세스 생존만 확인하며 dependency 장애 때문에 컨테이너 재시작을 반복하지 않는다.
- `GET /readyz`: `Authorization: Bearer <LIFE_OS_WORKER_READY_TOKEN>`이 필요하며 DB scan freshness, scheduler, VAPID, mode, source revision을 확인한다.
  성공한 실제 scan과 메모리의 `nextScanAt`을 함께 사용하므로 계획된 idle 대기 중에는
  ready를 유지하고 예정 scan을 `2m` 넘기면 미준비로 바뀐다. Settings는 DB heartbeat의
  `next_scan_at`으로 같은 예정 시각을 확인한다. 새 컬럼 migration을 worker 배포 전에 적용한다.
  구 worker의 `next_scan_at = null`에는 기존 `10m + 2m` freshness를 적용한다.
- `POST /internal/wake`: timestamp와 raw body의 HMAC을 검증한다. payload는 고정된 `{"reason":"jobs_changed"}`이며 사용자 데이터는 없다.
- Healthchecks.io check는 period 1분, grace 2분으로 설정하고 새 Life OS 전용 Discord 채널에 연결한다.
- worker는 task title, Push endpoint, key, token을 로그나 운영 알림에 기록하지 않는다.

Settings에서 다음 값도 함께 본다.

- Today 요약 master toggle, 복수 현지 시각, 시각별 사용 여부와 `오늘 확인 후 건너뛰기` 정책
- 사용자 현지 날짜의 Today 확인 상태와 시각별 최근 job 상태
- 최근 worker DB scan과 성공 시각
- pending/overdue/dead/partial job 수
- active Push subscription 수
- 최근 실패 오류 코드와 수동 retry 결과

## 최초 배포와 cutover

1. 과거 도구 출력에 노출 정황이 있는 Discord webhook, OAuth client secret, DB credential, `AUTH_SECRET`을 서비스별로 새로 발급한다. 새 값 반영과 재배포를 확인한 뒤 이전 값을 폐기한다. `AUTH_SECRET` 교체는 기존 세션을 로그아웃시킬 수 있으므로 별도 점검 시간에 수행한다.
2. Vercel을 먼저 배포해 migration과 job 생성 경로를 활성화한다. dispatch owner 기본값은 `legacy`다.
   이 기간에 legacy가 먼저 보낸 미래 시간 블록은 같은 durable job을 `sent`로 기록해
   worker 전환 뒤 다시 발송되지 않으며, 양쪽 sender는 같은 notification tag를 사용한다.
3. Dokploy worker를 `LIFE_OS_WORKER_MODE=shadow`로 배포하고 `/readyz` source revision, Settings의 예약·지연 수, test job 생성까지 확인한다. shadow는 Push를 보내지 않는다.
4. worker 환경을 `active`로 바꾸어 재배포한다. DB owner가 아직 `legacy`이므로 발송은 시작되지 않는다.
5. owner를 `paused`로 전환하고 processing job이 사라졌는지 확인한다.
   이 명령은 진행 중인 legacy sender와 같은 PostgreSQL advisory lock을 사용하므로,
   이미 시작된 legacy 발송과 worker 전환이 겹치지 않는다.

   ```bash
   pnpm notifications:owner paused --confirm-production
   ```

6. owner를 `worker`로 바꾸고 Settings에서 테스트 알림을 보낸다.

   ```bash
   pnpm notifications:owner worker --confirm-production
   ```

7. 14일 동안 oldest pending age, overdue/dead/partial, Healthchecks heartbeat와 stale subscription 정리를 관찰한다. 그 뒤 legacy sender와 `notification_deliveries` 제거를 별도 migration으로 진행한다.

### 다중 Today 요약 기능으로 업그레이드

기존 worker는 `today-digest:{localDate}`만 이해하므로 새 canonical key를 먼저 claim하게 두면 안 된다. 이미 worker owner가 운영 중인 환경에서는 아래 순서로 짧은 발송 중지 구간을 둔다.

1. owner를 `paused`로 전환하고 processing lease가 없는지 확인한다.
2. Vercel 배포로 `today_digest_schedules`, `today_digest_acknowledgements` migration과 새 API를 적용한다. migration은 기존 Today 설정을 첫 schedule로 백필하고 기존 digest job key/source를 해당 schedule로 원자 변환하며, worker role에 두 테이블의 `SELECT`를 조건부 부여한다.
3. canonical key와 acknowledgement를 지원하는 새 Dokploy worker를 배포하고 인증된 `/readyz`에서 기대 source revision을 확인한다.
4. owner를 `worker`로 되돌리고 Wake한 뒤 Settings에서 같은 날짜의 schedule별 job, Today 확인 후 conditional job 취소, 테스트 Push를 확인한다.

migration 이후에도 구 app 인스턴스가 늦게 만든 legacy digest job이 있을 수 있다. 새 worker는 이를 동일 날짜·시각의 backfill schedule로 소진하고 다음 horizon부터 `today-digest:{scheduleId}:{localDate}`를 사용한다. 이미 발송된 legacy 날짜에 canonical job을 다시 만들어 중복 발송하지 않는다.

운영 DB 명령은 production `DATABASE_URL`이 명시된 제한된 셸에서만 실행한다. 명령 출력에는 owner 전환 결과만 남고 연결 문자열은 출력하지 않는다.

### 작업 마감·프로젝트 검토 알림으로 업그레이드

기존 worker role에도 `projects`의 `SELECT` 권한을 추가해야 한다. 작업·프로젝트 알림 설정이 꺼져 있어도 recovery scan은 이 테이블을 조회하므로 권한이 빠지면 PostgreSQL `42501` 오류가 발생하고 `/readyz`가 HTTP 503을 반환한다. 테이블 migration만으로 기존 role의 ACL이 자동 갱신되지는 않는다.

1. Vercel 배포로 새 알림 종류를 포함한 migration을 적용한다.
2. DB 관리 연결에서 대상 DB와 worker role을 확인하고 아래 권한만 추가한다. 운영 role 이름이 다르면 실제 worker role로 바꾼다.

   ```sql
   GRANT SELECT ON TABLE public.projects TO life_os_worker;

   SELECT
     has_table_privilege('life_os_worker', 'public.projects', 'SELECT') AS can_read,
     has_table_privilege('life_os_worker', 'public.projects', 'INSERT') AS can_insert,
     has_table_privilege('life_os_worker', 'public.projects', 'UPDATE') AS can_update,
     has_table_privilege('life_os_worker', 'public.projects', 'DELETE') AS can_delete;
   ```

   기대 결과는 `can_read = true`, 나머지는 `false`다. `projects` 변경 권한이나 전체 schema 권한을 추가하지 않는다.
3. 새 worker를 배포하고 성공한 DB scan 뒤 인증된 `/readyz`의 HTTP 200, `ready: true`, 목표 `sourceRevision`을 확인한다. Settings에서도 최근 scan과 `42501` 오류 해소를 확인한다. 이미 배포된 worker에 권한을 보완했다면 재시작 또는 다음 recovery scan 뒤 같은 검증을 수행한다.

## 롤백

1. owner를 `paused`로 바꾼다.
2. `/readyz`와 DB diagnostics에서 active processing lease가 없음을 확인한다.
3. worker를 `shadow`로 내리거나 Dokploy Application을 중지한다.
4. owner를 `legacy`로 되돌린다.
5. 올바른 `CRON_SECRET`으로 calendar reconcile을 한 번 수동 실행한다.

   ```bash
   pnpm notifications:owner legacy --confirm-production
   ```

Dokploy image rollback은 이미 전송된 Push를 취소하지 않는다. 동일 job의 provider 재전송 가능성은 DB revision/dedupe와 service-worker notification tag로 완화한다.

## 한계

공용 Dokploy 호스트는 단일 failure domain이다. Healthchecks는 장애를 감지하지만 발송을 대신하지 않는다. 알림이 개인 생산성 기능을 넘어 절대 누락 불가 수준이 되면 worker를 별도 호스트 또는 managed queue/scheduler로 이전하고, 네이티브 기상 알람 수준이 필요하면 APNs/FCM 및 기기 로컬 알림을 별도로 설계한다.

### 캘린더 복구함·백업 v2로 업그레이드

복원 보류·ETag 충돌·복구 필요 일정은 시간 블록 알림을 보내지 않는다. Worker의 배치 scan과 발송 직전 검사가 `external_events`, `calendar_mutation_queue`를 조회하므로 새 Worker 배포 전에 위의 두 테이블 `SELECT` 권한을 기존 전용 role에 추가한다.

```sql
GRANT SELECT ON TABLE public.external_events, public.calendar_mutation_queue TO life_os_worker;
SELECT name,
  has_table_privilege('life_os_worker', name, 'SELECT') AS can_read,
  has_table_privilege('life_os_worker', name, 'INSERT') AS can_insert,
  has_table_privilege('life_os_worker', name, 'UPDATE') AS can_update,
  has_table_privilege('life_os_worker', name, 'DELETE') AS can_delete
FROM (VALUES ('public.external_events'), ('public.calendar_mutation_queue')) AS tables(name);
```

사용자 지정 role도 동일하며, 기대 결과는 `can_read = true`, 나머지는 `false`다. migration `0025`는 기존 role의 ACL을 자동 변경하지 않는다. 두 테이블은 기존 schema에 있으므로 새 Worker 배포 전에 조회 권한을 보완할 수 있다. migration과 앱 배포 후 인증된 `/readyz`의 HTTP 200, `ready: true`, 목표 `sourceRevision`을 확인한다. 보류 알림 미발송 회귀는 전용 테스트 DB에서 검증한다.
