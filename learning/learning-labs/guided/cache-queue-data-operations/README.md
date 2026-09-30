# cache-queue-data-operations 실행 가이드

서비스의 상세 가이드와 같은 절차입니다. 본문의 `/learning/workshops/` 링크는 Learning OS에서 엽니다.

## 목적과 개념

사용자가 상품 가격을 조회하고 재고 입고 작업을 보내는 흐름을 다룹니다. [DB 무결성 실습](/learning/workshops/guided-activity-data-reliability)의 트랜잭션·멱등 키를 먼저 익힙니다. Redis/RabbitMQ를 이미 운영할 줄 알아야 하는 과제는 아닙니다. 세 제품을 설치만 하는 것으로 완료하지 않고, **DB가 바뀌었을 때 화면에 쓰일 캐시 값과 작업 효과가 어떻게 달라지는지** 확인합니다.

| 저장 방식         | 적합한 접근/일관성/질의              | 이 실습의 선택                                                                                         |
| ----------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| 관계형 PostgreSQL | 여러 행의 제약·transaction·JOIN/집계 | 상품 원본, 처리 ID, 재고 효과를 같이 보존                                                              |
| key-value Redis   | 키로 빠르게 복사본 조회, TTL 만료    | 상품 조회 캐시. 원본이나 유일한 재고 기록으로 쓰지 않음                                                |
| document 저장소   | 문서 단위 가변 구조와 문서 키 조회   | 이 흐름은 관계·원자적 재고 변경이 우선이라 채택하지 않음. 문서 유연성만 보고 일관성 요구를 버리지 않음 |

**cache-aside**는 cache miss(키 없음) 때 DB를 읽어 캐시에 채우고, cache hit(키 있음) 때 복사본을 읽는 방법입니다. **invalidation**은 쓰기 후 오래된 복사본을 지우는 일입니다. **TTL**은 자동 만료 시간입니다. 동시에 진행 중이던 옛 읽기가 쓰기 직후 캐시를 다시 채우는 경쟁도 있으므로, 이 예제는 버전 번호와 Redis Lua의 원자적 비교로 그 재게시를 막습니다. Lua는 Redis 안에서 여러 명령을 하나의 끊기지 않는 실행으로 묶는 작은 스크립트입니다.

**queue**는 나중에 처리할 메시지를 보관하고, **consumer**는 메시지를 꺼내 실제 효과를 만드는 코드입니다. **ack**는 처리 완료 통지, **nack**는 처리하지 못했다는 통지입니다. publisher confirm은 broker가 발행을 받아들였다는 뜻이며 DB 업무 성공의 증거는 아닙니다. 같은 메시지가 다시 올 수 있으므로 DB transaction의 `processed_jobs` PK와 payload hash로 중복 효과와 같은 ID의 다른 입력을 구분합니다. **DLQ**는 정해진 재시도 횟수 뒤 실패한 메시지를 조사·수정·재처리할 별도 queue입니다.

## 준비와 시작 위치

Node24/pnpm10, 실행 중인 Docker Desktop, Life OS 루트(`life-os`) `pnpm install`이 필요합니다. lab의 의존성은 서비스 package와 분리했습니다. 루트 workspace는 `apps/*`, `packages/*`, `learning`을 포함하지만, 이 중첩 lab은 workspace package에 포함하지 않습니다. lab 자체의 `package.json`과 lockfile로 의존성을 설치하므로 아래 `--ignore-workspace`가 필요합니다.

편집기에서 `life-os` 폴더를 열고 **새 터미널**을 시작합니다. `pwd`의 끝이 `life-os`인지 확인하세요. 이전 실습의 임시 폴더나 다른 lab에 있다면 그 터미널을 재사용하지 말고 새 터미널을 엽니다. 아래 `cd learning` 뒤의 실행 위치는 **학습 패키지 루트**(`life-os/learning`)입니다.

```sh
cd learning
cd learning-labs/guided/cache-queue-data-operations
pnpm install --ignore-workspace --frozen-lockfile
docker compose -p guided-cache-queue up -d --wait --wait-timeout 120
```

PostgreSQL localhost55442, Redis56379, RabbitMQ AMQP55672(메시지 protocol), 관리 화면55673을 사용합니다. `lab/lab`은 이 loopback 실습 전용 계정입니다. 모두 Healthy가 되어야 진행합니다. 기존 서비스의 5432/6379/5672를 사용하지 않습니다.

| 전체 starter                                           | 살펴볼 부분                                                                     |
| ------------------------------------------------------ | ------------------------------------------------------------------------------- |
| `sql/00-schema.sql`                                    | products의 price/stock/version, processed_jobs의 PK와 payload_hash, job_effects |
| `scripts/queue-drill.mjs`                              | readProduct → writePrice/invalidate → applyJob → consumer → DLQ 복구            |
| `scripts/backup-restore.mjs`                           | custom dump, 새 복원 DB, 전체 행 비교, 백업 이후 쓰기 손실                      |
| `docker-compose.yml`, `package.json`, `pnpm-lock.yaml` | 전용 포트·healthcheck·실제 amqplib/redis/postgres client                        |

## 순서 1: DB→cache miss 채우기→hit→쓰기 무효화

```sh
node scripts/queue-drill.mjs
```

명령은 실제 세 서버에 연결해 전체 흐름을 실행하고 assertion(예상과 실제를 비교하는 검사)에 모두 맞을 때만 `passed:true`를 출력합니다. `runId`는 실행마다 바뀌고, 새 run은 이전 재고에서 시작합니다. 콘솔의 `cache` 첫 두 값은 miss/hit입니다. 다음 순서가 코드의 같은 이름 함수에 대응합니다.

1. readProduct: Redis GET 없음 → PostgreSQL SELECT → Redis SET EX60 → 가격 확인.
2. 두 번째 readProduct: Redis에 있던 같은 가격 조회 → hit.
3. writePrice: DB 가격+100/version+1 → invalidate로 Redis floor 버전 갱신과 캐시 삭제 → 다음 읽기 miss/새 가격.
4. 이미 DB에서 옛 행을 읽은 순간 가격을 다시+100으로 바꾸기 → 옛 버전의 SET 차단 → 다음 읽기는 새 버전.

floor는 이미 반영한 최소 버전입니다. 이 실습은 진행 중인 읽기가 floor TTL120초보다 짧다는 조건입니다. Redis 장애가 DB commit 직후 발생하면 두 저장소가 원자적으로 같이 commit된 것은 아니므로 일시적 stale 값이 가능하고, TTL60초가 상한 복구 수단이 됩니다. 엄격한 재고 확정 판단은 PostgreSQL에서 합니다. 강한 일관성이 꼭 필요하면 캐시를 건너뛰거나 outbox 같은 별도 전달 설계를 선택해야 합니다.

## 순서 2: 재전달에도 재고 효과는 한 번

같은 실행의 `jobs` 배열에서 `-good` ID를 찾습니다. 첫 건은 `changed:true`, 의도한 broker 재전달은 `redelivered:true, changed:false`, 같은 ID의 추가 발행도 `changed:false`입니다. 실제 프로세스를 죽인 것은 아니며 **DB commit 뒤 nack/requeue**로 “commit했지만 ack가 전달되지 않은 경우의 재전달”을 재현합니다.

`applyJob`의 순서는 transaction 시작 → processed_jobs INSERT → 같은 ID면 hash 비교 → stock+quantity/version+1 → job_effects INSERT → commit → Redis invalidate입니다. consumer는 그 뒤에만 ack합니다. DB commit 뒤 Redis 무효화가 실패해 재시도되면 DB 효과를 중복하지 않으면서 invalidate를 다시 수행합니다. `effects:1`, `stockAfter=stockBefore+3`이 실제 DB 근거입니다. 이어 readProduct.stock과 DB.stock까지 비교하므로 단순히 DB 숫자만 맞고 화면 캐시가 오래된 문제를 놓치지 않습니다.

## 순서 3: 실패 횟수 제한→DLQ→원인 수정→재처리

`-bad` ID는 `fail:true`로 외부 의존 실패를 주입했습니다. 최초 attempt0 실패 → attempt1을 publisher confirm으로 재발행한 뒤 이전 것을 ack → attempt1도 실패하면 nack(requeue=false) → DLQ입니다. 무한히 재시도하지 않습니다.

코드 마지막은 DLQ 메시지를 실제로 꺼내 ID를 확인하고, 원인 `fail`을 false로 바꿔 재발행합니다. **재발행 confirm 후** DLQ delivery를 ack하고, consumer가 재고+4를 한 번만 반영합니다. 예상값은 `replayedEffects:1`, `recoveredStock=stockBefore+7`입니다. 따라서 처음 재고10이면 정상 작업 뒤13, DLQ 복구 뒤17입니다. 운영의 원인은 실제 의존 서비스 상태나 잘못된 payload일 수 있으므로 조사 없이 모든 DLQ를 일괄 재발행하는 명령은 제공하지 않습니다.

추가로 같은 good ID에 quantity99를 넣으면 `IDEMPOTENCY_CONFLICT`이며 재고를 바꾸지 않는 assertion도 확인합니다. queue/DLQ 이름은 runId로 격리하고 실행 종료 때 자기 queue·exchange·cache key만 제거합니다. PostgreSQL 처리 이력은 남으므로 다음 실행은 새로운 runId로 검증합니다.

## 순서 4: 직접 무효화 오류를 만들고 복구하기

`queue-drill.mjs`의 `async function invalidate(product)` 첫 줄에 임시 `return;`을 넣습니다. 나머지 코드를 삭제하지 않습니다. 다시 실행하면 가격 쓰기 뒤에도 Redis GET이 null이 아니어서 assertion이 실패해야 합니다. `return;`을 제거하고 재실행해 `passed:true`로 복구합니다. 쓰기 자체는 DB에 남을 수 있으므로 다음 run의 절대 가격/재고를10으로 가정하지 말고 `stockBefore`와 변화량을 비교합니다.

직접 과제 수정은 good 작업의 `quantity:3`을2로 바꾸는 것입니다. 이에 대응하는 DB 변화 검사 `initial.stock+3`은+2, DLQ+4까지의 최종 `initial.stock+7`은+6으로 바꿉니다. 결과 출력과 문서의 변화량도 함께 맞춥니다. 업무 입력만 바꾸고 완료 기준을 그대로 두면 실패한다는 것을 확인한 뒤 원래3/+3/+7로 복구합니다.

## 순서 5: 전체 데이터 복원과 RPO/RTO

다른 queue run이 끝난 상태에서 실행합니다.

```sh
node scripts/backup-restore.mjs
```

PG의 products/processed_jobs/job_effects를 custom dump로 보관하고 **새 빈 restore_숫자 DB**에 `pg_restore --exit-on-error`로 복원합니다. 정렬된 전체 행이 같아야 통과합니다. 같은 행 수만 세는 검사는 가격·재고가 달라진 오류를 놓칠 수 있습니다. 백업 후 원본에 만든 probe1건은 복원 DB에 없음을 `postBackupWritesAbsent:1`로 확인합니다. 원본 probe·복원 DB는 정리되고 `artifacts/backup.dump`가 남습니다. Redis 캐시는 원본 백업 대상이 아니며 재시작 뒤 DB에서 다시 채웁니다. Rabbit 메시지까지 PG dump가 보존하는 것은 아닙니다.

RPO는 허용 데이터 손실 시간, RTO는 서비스 복구까지 허용 시간입니다. “RPO5분/RTO30분”을 목표 예시로 쓰고 백업 주기, 백업 후 손실된 쓰기, 출력 restoreMs/totalMs를 비교합니다. 실측 restoreMs는 pg_restore 시간이고 장애 탐지·대체 서버·앱 연결을 포함하지 않습니다. Rabbit 장애 시 미처리 메시지 보존은 durable queue/persistent publish/confirm과 broker 저장소·복제 구성이 별도 필요합니다. 이 Docker lab은 단일 broker이며 고가용성 검증은 아닙니다.

## 공식 자료와 실패 복구

[RabbitMQ Consumer Acknowledgements와 Publisher Confirms](https://www.rabbitmq.com/docs/confirms)의 두 개념 구분과 Negative Acknowledgement 절을 읽고 “왜 confirm 직후가 아니라 DB commit 뒤에 ack하는가?”에 답합니다. [Redis client-side caching의 Invalidation Messages](https://redis.io/docs/latest/develop/reference/client-side-caching/)는 캐시가 무효해지는 이유를 비교해서 읽습니다. 이 lab은 client-side tracking을 쓰는 코드가 아니라 명시적 cache-aside이므로 API를 섞지 않습니다. [PostgreSQL16 pg_restore](https://www.postgresql.org/docs/16/app-pgrestore.html)의 새 DB 복원과 오류 중단 옵션을 확인합니다.

`ERR_MODULE_NOT_FOUND amqplib`는 `--ignore-workspace` 설치 여부를 확인합니다. `ECONNREFUSED`는 compose ps/포트/Healthy 확인, consumer timeout은 같은 lab의 rabbit 로그와 실패 메시지를 확인합니다. 잘못된 DB schema이면 원본을 백업하고 이 lab volume 소유를 확인한 뒤 재초기화합니다. 다른 프로젝트의 DB나 queue를 삭제하지 않습니다.

## 완료 증거와 과제 연결

완성 예시: “관계형 원본+key-value 캐시 선택. miss/hit→가격 쓰기 후 miss/새 값. commit 뒤 redelivery에도 효과1, 캐시 재고=DB. 실패0/1→DLQ→원인 수정→한 번 재처리. 전체 데이터 복원 일치, 백업 이후 쓰기1건은 복원되지 않음.” 아래 양식에 자신의 ID와 변화량을 채웁니다.

```text
접근 패턴·일관성·질의 기준 저장소 선택과 버린 대안:
cache miss/hit / 가격·version / 쓰기 뒤 무효화 / 지연 읽기 결과:
good ID / redelivered / DB effect / 캐시 재고:
bad ID / attempt0·1 / DLQ / 원인 수정 / 재처리 effect:
고장 주입 return / 실패 / 복구 / 직접 바꾼 quantity와 기준:
복원 데이터 비교 / postBackupWritesAbsent / restoreMs·RPO·RTO 차이:
```

저장소 비교는 개념 표, cache consistency는 순서1/4, queue 재시도·DLQ·멱등성은 순서2/3, 운영 복구는 순서5에 대응합니다. 기록이 있는 항목만 완료로 체크합니다. 보관할 결과를 확보한 뒤 이 실습을 회수하려면 `docker compose -p guided-cache-queue down -v`를 실행합니다. `-v`는 이 lab의 PG volume을 삭제하므로 백업 없이 실행하지 않습니다.
