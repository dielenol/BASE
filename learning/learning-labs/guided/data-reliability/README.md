# data-reliability 실행 가이드

서비스의 상세 가이드와 같은 절차입니다. 본문의 `/learning/workshops/` 링크는 Learning OS에서 엽니다.

## 목적과 개념

이 과제의 사용자 흐름은 Alice의 100 포인트 중 30을 Bob에게 보내는 것입니다. **불변식**은 실패·재시도 뒤에도 지켜야 하는 사실입니다. 여기서는 잔액이 음수가 되지 않고 총합이 보존되며, 하나의 요청 ID가 한 송금만 뜻해야 합니다. [관계형 데이터와 트랜잭션](/learning/workshops/week-09), [동시성](/learning/workshops/week-10)의 SELECT/INSERT/UPDATE를 사용합니다. 운영 DB 관리 경험은 시작 조건이 아닙니다.

**PK(기본 키)**는 행의 고유 ID, **FK(외래 키)**는 다른 테이블의 존재하는 행만 가리키게 하는 제약, **CHECK**는 잔액 음수 같은 잘못된 값을 DB에서도 막는 조건입니다. `accounts`의 PK는 id, `transfers`의 PK는 요청 id이며 from_id/to_id가 accounts를 가리킵니다. 코드의 if만으로는 다른 프로그램이 직접 DB에 잘못 쓰는 것을 막지 못하므로 DB 제약을 함께 둡니다.

**트랜잭션**은 여러 변경이 모두 성공하거나 모두 취소되는 묶음입니다. `lab_transfer` 함수 한 번 호출은 한 SQL 문장이므로 함수 안의 ledger 기록·출금·입금이 같이 취소됩니다. **행 잠금**은 동시에 같은 잔액을 바꾸는 두 요청의 순서를 정합니다. 두 계좌를 id순으로 잠그면 반대 방향 송금도 잠금 순서가 같아 교착 가능성을 줄입니다. **멱등성**은 같은 요청 ID 재전달을 `duplicate`로 처리하는 것이며, 같은 ID에 다른 금액을 보낼 때는 충돌로 거절해야 합니다.

## 준비와 시작 위치

Life OS 루트(`life-os`)에서 `pnpm install`을 마쳤고 Docker Desktop이 실행 중이어야 합니다. `docker info`가 Server 정보를 보여 주는지 확인합니다. 아래 lab은 프로젝트 서비스 DB와 다른 **localhost55441 / reliability_lab / guided-data-reliability**만 사용합니다. `lab/lab`은 이 로컬 실습 전용 계정입니다.

편집기에서 `life-os` 폴더를 열고 **새 터미널**을 시작합니다. `pwd`의 끝이 `life-os`인지 확인하세요. 이전 실습의 임시 폴더나 다른 lab에 있다면 그 터미널을 재사용하지 말고 새 터미널을 엽니다. 아래 `cd learning` 뒤의 실행 위치는 **학습 패키지 루트**(`life-os/learning`)입니다.

```sh
cd learning
cd learning-labs/guided/data-reliability
docker compose -p guided-data-reliability up -d --wait --wait-timeout 120
```

`Healthy`가 나와야 다음 단계로 갑니다. 전체 starter는 `sql/00-schema.sql`(두 테이블·seed·송금 함수), `sql/01-drill.sql`(정상/중복), `sql/02-failure.sql`(출금 뒤 오류), `scripts/verify.mjs`(경쟁/인덱스), `migrations/`(적용·되돌림·전진 수정), `scripts/backup-restore.mjs`입니다. Docker 초기화 SQL은 새 volume의 첫 시작에만 실행됩니다. 실행 중 SQL 파일을 고쳐도 기존 DB가 자동 변경되지 않습니다.

## 순서 1: 정상·중복·부분 실패의 잔액 비교

```sh
docker compose -p guided-data-reliability exec -T postgres \
  psql -U lab -d reliability_lab -v ON_ERROR_STOP=1 < sql/01-drill.sql
```

처음은 `posted`, 같은 `transfer-1` 재요청은 `duplicate`, Alice70/Bob30, `transfer_1_rows=1`입니다. 재실행하면 둘 다 duplicate이며 잔액은 그대로입니다. `ON_ERROR_STOP=1`은 SQL 오류가 있으면 psql이 실패 코드로 종료하도록 하는 옵션입니다. 오류를 숨긴 채 다음 명령을 성공처럼 진행하지 않습니다.

```sh
docker compose -p guided-data-reliability exec -T postgres \
  psql -U lab -d reliability_lab -v ON_ERROR_STOP=1 < sql/02-failure.sql
```

여기는 의도한 실패입니다. `injected failure after debit`, 종료 코드3이 나옵니다. 다른 명령을 실행하기 전에 새 psql 호출로 상태를 확인합니다.

```sh
docker compose -p guided-data-reliability exec -T postgres psql -U lab -d reliability_lab \
  -v ON_ERROR_STOP=1 -c "SELECT * FROM accounts WHERE id IN ('alice','bob') ORDER BY id; SELECT count(*) FROM transfers WHERE id='injected-failure';"
```

여전히70/30, 실패 ledger0이어야 합니다. 출금만 남았다면 트랜잭션 경계가 깨진 것입니다. `sql/00-schema.sql`의 `RAISE EXCEPTION` 앞뒤 UPDATE를 찾아 취소 범위를 직접 표시합니다.

## 순서 2: 실제 두 요청 경쟁과 인덱스 전후

```sh
node scripts/verify.mjs
```

이 스크립트는 실행마다 새로운 계좌 ID를 만들고 서로 다른 두 연결의 80 포인트 송금을 동시에 보냅니다. 100에서80을 두 번 뺄 수 없으므로 결과는 fulfilled1/rejected1, 잔액20/80이어야 합니다. 다시 보낸 승자 ID는 duplicate, 같은 ID 금액1은 `idempotency conflict`입니다. `Promise.allSettled`는 성공·실패를 모두 수집하는 함수입니다. 두 요청 중 하나만 검사하면 음수 잔액 위험을 놓칠 수 있습니다.

같은 명령의 뒷부분은 연결 전용 TEMP 테이블에 50,000행을 만듭니다. `user_id=7`인50행을 찾을 때 인덱스 전에는 Seq Scan(전체 순차 탐색), 후에는 Bitmap Heap Scan 또는 Index Scan(인덱스로 후보 위치를 찾음)이 나와야 합니다. `queryPlans`에서 Actual Rows, Rows Removed by Filter, Local Hit Blocks, Execution Time을 비교합니다. TEMP 테이블은 이 연결이 닫히면 없어집니다. 읽는 블록 수와 선택 방식의 변화가 근거이며, 짧은 실행 시간 한 번만으로 운영 성능 향상을 단정하지 않습니다.

직접 수정은 `scripts/verify.mjs`의 두 `WHERE user_id=7`을 모두 `user_id=8`로 바꾸는 것입니다. 같은 개수50행인 조건에서 실행 계획이 유지되는지 관찰합니다. 다음에는 두 조건을 `user_id >= 0`으로 바꾸면 거의 모든 행을 읽으므로 planner가 Seq Scan을 선택할 수 있고 기존 “인덱스 사용” assertion이 실패할 수 있습니다. 이것은 인덱스가 항상 선택되어야 한다는 가정의 실패입니다. 처음 조건7로 복구합니다.

## 순서 3: migration의 적용·되돌림·전진 수정

**migration**은 이미 있는 DB 구조를 버전 순서대로 바꾸는 SQL입니다. **down**은 구조를 이전으로 돌리지만 새 컬럼에 사용자가 쓴 값까지 안전하게 되살리는 기능은 아닙니다. 이미 데이터가 생겼다면 컬럼 삭제보다 **forward fix(다음 변경으로 고침)**가 적합할 수 있습니다.

```sh
node scripts/migration-drill.mjs
```

이 명령은 별도의 새 `migration_숫자` DB를 만들고 다음 파일을 순서대로 실행한 뒤 그 DB만 삭제합니다. `scripts/migration-drill.mjs`의 `file(...)` 호출을 파일 내용과 나란히 읽습니다.

| 순서 | 파일과 실제 변화                                                                    | 출력으로 확인                    |
| ---- | ----------------------------------------------------------------------------------- | -------------------------------- |
| 1    | `001_add_external_ref.up.sql`: 외부 요청 참조 컬럼과 NULL 이외 unique index         | external_ref exists              |
| 2    | `001_add_external_ref.down.sql`: 아직 실습 데이터 없는 컬럼/인덱스 삭제             | external_ref absent              |
| 3    | up 재적용, 송금1건과 external-001 입력                                              | 다음 단계에서 기존 값 보존 검사  |
| 4    | `002_forward_fix_transfer_state.sql`: state 컬럼·기본값 posted·허용 상태 CHECK 추가 | external-001:posted, passed true |

직접 확인할 SQL은 `information_schema.columns`로 컬럼 존재 여부를 세는 `has` 함수입니다. 복구 시험은 이 별도 DB에서 하므로 서비스의 실제 학습 기록을 지우지 않습니다. 새로운 파일을 만들 때도 번호·의도·적용 전 조건·되돌릴 수 없는 데이터 영향을 함께 기록합니다.

## 순서 4: 백업을 새 빈 DB에 복원하고 빠진 쓰기 확인

```sh
node scripts/backup-restore.mjs
```

`pg_dump --format=custom`은 DB 구조와 데이터를 하나의 복원용 파일로 보관합니다. `pg_restore --exit-on-error`는 **새 빈 restore_숫자 DB**에 복원합니다. 기존 schema가 있는 DB에 전체 dump를 그대로 덮어쓰면 relation exists 오류가 나므로 그렇게 안내하지 않습니다. 스크립트는 정렬된 accounts/transfers 전체 데이터를 비교하고, 백업 **후** 원본에 만든 연습 probe1건이 복원 DB에는 없음을 검사합니다. 원본 probe와 복원 DB는 끝에서 삭제하고 `artifacts/backup.dump`만 남깁니다. 다른 쓰기 실습을 동시에 실행하지 않습니다.

**RPO**는 허용할 데이터 손실의 시간 범위이고, **RTO**는 서비스를 다시 쓸 수 있을 때까지 허용하는 시간입니다. 출력 `postBackupWritesAbsent:1`은 백업 뒤 쓰기가 사라질 수 있음을 실제로 보여줍니다. `restoreMs`는 파일 복원 시간, `totalMs`는 이 스크립트의 복원·검사 전체 시간입니다. 둘 다 장애 발견·새 서버 준비·앱 전환까지 포함한 운영 RTO는 아닙니다. 예를 들어 “매시간 백업이면 최악 약1시간 쓰기 손실 가능, 목표5분이면 WAL/PITR 같은 추가 방식 필요”라고 목표와 현재 수단을 비교합니다.

## 실패와 복구

`ECONNREFUSED :55441`이면 `docker compose -p guided-data-reliability ps`에서 Healthy와 포트를 확인합니다. SQL relation/function 미존재는 다른 DB를 연결했거나 이전 volume에 옛 schema가 남은 경우입니다. 기존 volume을 임의로 삭제하지 않습니다. 기록을 백업한 뒤 이 연습 프로젝트의 데이터임을 확인한 경우에만 마지막 회수 명령을 사용하고 다시 시작합니다.

복원 오류는 `scripts/backup-restore.mjs`가 출력한 command/DB 이름과 pg_restore 첫 오류를 읽습니다. 스크립트는 자기 `restore_` DB만 삭제하므로 `reliability_lab`을 drop하는 복구는 없습니다. `ON_ERROR_STOP`/`--exit-on-error`를 제거해 오류를 숨기는 수정은 하지 않습니다. 순서 1의 의도한 실패 뒤 잔액70/30을 다시 확인한 결과가 복구 증거입니다.

## 공식 자료: 읽을 범위와 질문

[PostgreSQL 16 Explicit Locking의 Row-Level Locks](https://www.postgresql.org/docs/16/explicit-locking.html#LOCKING-ROWS)에서 “FOR UPDATE를 기다린 요청은 언제 진행되는가?”를 확인합니다. [Using EXPLAIN](https://www.postgresql.org/docs/16/using-explain.html)의 EXPLAIN ANALYZE와 BUFFERS 예를 실제 출력에 표시합니다. [pg_restore](https://www.postgresql.org/docs/16/app-pgrestore.html)의 `--exit-on-error`와 새 DB 복원 예를 읽고 “기존 테이블에 full dump를 넣으면 왜 실패하는가?”에 답합니다.

## 완료 증거와 과제 연결

완성 예시: “PK/FK/CHECK로 요청·관계·음수잔액 제한. 30 송금 posted/duplicate→70/30, 출금 뒤 오류→70/30/ledger0. 80 경쟁→성공1/거절1/20·80. 50k행 계획 전후 비교. 빈 migration DB에서 up/down/forward 후 기존 참조 보존. 새 복원 DB 전체 값 일치, 백업 이후1건 없음.”

```text
관계도 / PK·FK·CHECK / 지킬 불변식:
정상·같은 ID·다른 입력·부분 실패 전후 잔액/ledger:
경쟁 요청 두 결과와 lock 획득 순서:
query plan 전후 노드·행·블록·시간 / 인덱스 선택 근거:
up/down/forward 파일과 컬럼·기존 데이터 결과:
복원 전체 데이터 일치 / 백업 이후 빠진 쓰기 / restoreMs:
RPO·RTO 목표와 현재 실험의 차이 / 복구 명령 결과:
```

관계·제약·트랜잭션은 순서1, 경쟁·잠금·멱등성·계획은 순서2, migration은 순서3, 복구는 순서4에 대응합니다. 완료 체크는 이 실제 결과를 남겼는지 기록합니다. 마쳤고 이 실습 데이터를 더 보관할 필요가 없다면 **이 프로젝트만** `docker compose -p guided-data-reliability down -v`로 회수합니다. `-v`는 해당 연습 volume을 삭제하므로 필요한 dump를 먼저 보관합니다.
