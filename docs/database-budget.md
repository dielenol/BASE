# 월간 데이터베이스 사용 예산

운영 목표는 Neon Free의 월 100 CU-hours를 월말까지 유지하는 것이다. 사용자의 우선순위는 **자동 작업을 먼저 쉬게 하고 직접 사용하는 기능은 유지**하는 것이다. 짧은 구간의 호출 감소나 배포 성공만으로 이 목표를 달성했다고 판단하지 않는다.

## 2026-10 장애에서 확인한 내용

- Neon 알림은 10월 22일 13:27 KST에 80.2/100 CUh, 10월 26일 06:00 KST에 한도 소진을 보고했다. 4일 동안 새 100 CUh를 쓴 것이 아니라 이미 80%를 쓴 상태에서 남은 약 20 CUh가 소진된 구간이다.
- 10월 28일 운영 `/today`, `/games` 오류에서 PostgreSQL `53000`과 quota exceeded 메시지를 확인했다. 소진 이후 agent 내부 요청도 약 6초 간격으로 DB 인증 nonce 쓰기에 실패했다. 이 장애 후 로그만으로 소진 전 실제 소비량을 전부 해당 요청에 귀속할 수는 없다.
- 10월 22일의 wake/유휴 조회 절감 조치는 코드에 남아 있었다. 다만 기존 6분 주기 자체가 아래 모형에서 월 100 CUh를 넘고, 오래된 worker·wake 설정 차이에 따른 5초 fallback도 허용했다. 이번 수정은 protocol 2를 강제하고 DB 접속 이전 예산 확인으로 이 경로를 막는다.
- 조사 당시 최신 GitHub quality는 테스트 실행 전 Actions 예산 제한으로 시작하지 못했다. 코드 실패로 분류하지 않으며, 로컬 통과를 운영 Deployment Checks 통과로 대체하지 않는다.

## 계산 기준과 한계

Neon Free는 프로젝트당 월 100 CU-hours와 5분 유휴 후 scale to zero를 제공한다. 아래 모형은 compute가 실행되는 동안 일정하게 0.25 CU를 사용한다고 가정한다. 실제 자동 확장과 추가 endpoint, 트래픽에 따라 달라진다. [공식 요금제](https://neon.com/docs/introduction/plans)

- 기존 6분 조회: 한 번 깨어날 때 최소 약 5분 실행되면 `0.25 × 24 × 30 × 5/6 = 150 CUh/30일`이다. 한 워커만 있어도 월 100 CUh를 넘길 수 있다.
- 1시간 유휴 조회: 같은 조건에서 `0.25 × 24 × 31 × 5/60 = 15.5 CUh/31일/워커`다.
- 두 워커의 조회 시각이 어긋나 실행 구간이 겹치지 않는 보수적 합은 31 CUh다. 하루 4시간 직접 사용을 별도로 더하면 `0.25 × 4 × 31 = 31 CUh`, 합계는 62 CUh다. 여기에 cron·동기화·백업·실제 작업의 추가 실행이 붙는다.

이는 단순 수학 모형이며 실사용 보장이 아니다. 직접 사용 시간에 유휴 실행이 겹치면 단순 합보다 작을 수 있고, 0.25 CU를 넘는 확장·반복 오류·외부 consumer·추가 endpoint가 있으면 커질 수 있다. 직접 사용에는 상한을 두지 않으므로 최종 사용량이 100 CUh를 넘는 경우까지 차단하지는 않는다.

## 자동 작업의 허용 조건

`@life-os/notification-core`의 `createBackgroundBudgetGuard`는 Postgres에 접속하지 않고 Neon 제어 API의 프로젝트와 endpoint 정보를 조회한다. 설정한 프로젝트 ID, 각 endpoint의 프로젝트, 실제 DB 호스트를 대조한다. DB 호스트의 첫 label에 붙은 `-pooler`는 제거해 비교한다.

프로젝트의 `compute_time_seconds / 3600`을 이번 기간 전체 CUh로 읽는다. 이 값은 자동 작업만의 사용량이 아니며 직접 사용과 다른 consumer도 포함한다. 자동 작업은 다음 조건을 모두 만족할 때만 시작한다.

```text
월간 자동 작업 허용 경계 = 70 CUh
일별 허용 경계 = 70 × min(경과한 정수 일수 + 1, 기간 일수) / 기간 일수
지연 여유분 = 모든 endpoint 최대 CU 합 × 65/60 시간
유효 사용량 = 프로젝트 누적 CUh + 지연 여유분
허용 = 유효 사용량 < min(70, 일별 허용 경계)
```

70 CUh는 프로젝트 전체 사용량에 대한 자동 작업 중지 경계다. 남은 30 CUh는 직접 사용을 위한 계획상 여유분이다. 월초 집중 소모는 일별 경계로 제한한다. 최대 CU 합에는 비활성 endpoint도 포함한다. endpoint의 자동 절전이 꺼졌거나 5분보다 늦게 설정되어 있으면 자동 작업을 시작하지 않는다. `suspend_timeout_seconds=0`은 Free 요금제 기본 5분으로 해석한다. 직접 접속으로 이미 켜진 compute를 이 코드가 강제로 중지하지는 않는다.

Neon은 프로젝트 누적 지표를 근사치로 설명하며, 15분마다 갱신하고 보고에는 최대 1시간이 걸릴 수 있다고 명시한다. 따라서 최대 1시간의 지연과 5분 캐시를 합한 65분을 보수적으로 반영한다. 청구·계량에 쓰도록 보장된 값은 아니며, Free에서는 유료 플랜용 consumption history API에 의존하지 않으며, 콘솔 사용량과 실제 운영 계측을 함께 확인한다. [공식 지표 설명](https://neon.com/docs/guides/consumption-limits)

정상 API 결과는 최대 5분 또는 현재 기간 종료까지만 캐시한다. 오류 결과는 60초 캐시하고 동시 조회는 합친다. 새 기간에는 이전 기간의 정상 캐시를 재사용하지 않는다. 월 경계에 도달한 거절은 1시간 후 재시도하고, 일별 경계의 거절은 최소 5분 후 재시도한다. API 오류는 최소 60초 후 재시도한다. 원격 DB의 설정 누락·API 실패·잘못된 사용량·프로젝트 불일치는 자동 작업 일시 중지로 처리한다. `localhost`, `127.0.0.1`, `::1`의 로컬 DB만 우회한다.

## 적용 범위

예산을 확인하는 작업은 새 AI 실행 생성, agent worker의 새 실행 확보, 알림 worker의 DB 연결 전 주기, 페이지 렌더 후 캘린더 자동 동기화, 캘린더 webhook·정기 reconcile, 정기 백업이다. 자동 작업이 거절되면 응답의 일시 중지 이유와 `Retry-After`를 따른다.

직접 페이지 조회·CRUD, 수동 캘린더 동기화, 수동 백업은 이 예산으로 막지 않는다. 이미 실행 중인 agent의 heartbeat·진행 저장·완료·실패 처리도 계속 허용해 임대와 결과 정합성을 지킨다. 사용자가 누른 새 AI 실행 버튼은 새 AI 작업 예산을 적용받는다.

캘린더의 자동 재시도는 실패 기록의 `syncError`와 `updatedAt`을 기준으로 15분 대기한다. `lastSyncedAt`은 성공 시각으로 유지한다. 권한 손실은 자동 제외하고 재인증 복구 또는 수동 성공 후 재개한다. 오류가 남은 동안 메타데이터를 수정하면 대기가 연장될 수 있다.

## 환경과 배포 검증

웹 서버와 알림 worker에 동일 DB 프로젝트의 `LIFE_OS_NEON_API_KEY`, `LIFE_OS_NEON_PROJECT_ID`를 배포 비밀값으로 설정한다. `.env.example`의 기본값은 빈칸이다. 필요한 프로젝트·endpoint 조회만 가능한 최소 권한의 키를 사용하고, 브라우저 공개 환경·로그·문서에 키나 DB 인증정보를 기록하지 않는다. DB 접근 권한이 없는 agent worker에는 이 키를 복사하지 않는다.

배포 시 다음 증거를 확인한다.

1. GitHub `quality`와 Vercel `Deployment Checks`가 해당 배포 revision에서 통과했다. Vercel `READY`만으로 완료 처리하지 않는다.
2. 웹과 agent worker가 wake protocol 2로 호환된다. agent 이미지 빌드의 `SOURCE_COMMIT`에 실제 커밋을 전달하고 `/healthz`·`/readyz`의 `sourceRevision`이 그 값과 일치한다. `unknown`은 검증 근거로 인정하지 않는다.
3. 알림 worker는 자신의 내용 기반 `sourceRevision`을 사용한다. 배포 대상 해시와 인증된 `/readyz` 결과를 수동 대조한다. 이 값은 Git SHA와 같다고 가정하지 않는다.
4. API 설정 누락·지표 오류·예산 초과 시 자동 작업이 DB를 깨우지 않고, 직접 조회·수정과 이미 실행 중인 agent 완료는 유지되는지 확인한다.
5. 정상 유휴 시간의 Neon 실제 실행·수면 구간과 시간별/일별 CUh를 확인한다. 두 워커, cron, 직접 사용 및 다른 consumer를 포함해 월말 예상치를 다시 계산한다.

코드와 모형을 검증한 상태는 운영에서 월 100 CUh를 유지한 증거가 아니다. 배포 revision과 실제 계측을 확인하기 전에는 운영 목표 달성을 선언하지 않는다. agent의 영속 wake ACK와 재시도 수명은 [agent worker 운영](agent-worker.md), 알림 worker의 revision·readiness 확인은 [알림 worker 운영](notifications-worker.md)을 따른다.


## 2026-10-28 로컬 검증 결과

- 독립 코드 리뷰 1회에서 발견한 webhook 자동 재시도 우회를 수정했다. 최근 성공 이후의 변경 webhook은 처리하되 실패 cooldown·권한 손실은 자동 경로에서 지킨다.
- 후속 리뷰에서 실행기의 재시도 대기·재검증 중 wake를 접수 완료로 표시하던 문제를 수정했다. `503 + Retry-After`로 보류하고 성공한 claim 이후에만 수락한다. 웹은 즉시 재시도하지 않고 요청 ID를 보존한다. 예산 보호·복구 대기 안내는 클라이언트의 고정 문구를 사용해 내부 서버 오류를 노출하지 않는다.
- 후속 수정 후 공유 예산 패키지 58개, 앱 단위 2,033개, 앱 DB 통합 463개, 학습 모듈 단위 603개, 알림 worker 단위 85개·DB 통합 19개, agent worker 112개와 학습 랩 검사가 통과했다. 임시 로컬 PostgreSQL과 합성 인증정보를 사용했고 실제 모델은 호출하지 않았다.
- **`VITEST_MAX_WORKERS=1 pnpm check`가 최종 빌드까지 성공 종료했다.** 초기 검증의 통신 규칙 fixture·임시 DB 권한 문제는 수정했다. 이전 전체 실행에서는 기존 `hardware-shell-practice.test.ts`, `mobile-navigation.test.ts`, `notification-settings.test.ts`에 간헐적 5초 시간 초과가 있었지만, 이번에는 병렬 수만 낮춰 전체 검증을 완료했다. 기존 시간 제한이나 검증 조건은 완화하지 않았다.
- `pnpm build:app` 성공 후 production 모드에서 agent·agent-conversation·calendar-recovery·notification-settings E2E를 실행했다: **50 통과, 중복 프로필 6 의도적 생략, 실패 0**. 전체 E2E가 아닌 관련 네 파일 범위다.
- 후속 리뷰 수정 후 production 모드의 agent·agent-conversation E2E는 **44 통과, 중복 프로필 6 의도적 생략, 실패 0**이다. 새 복구 대기 시나리오는 두 화면에서 자동 재전송 없음·동일 요청 ID 재사용·기존 결과 복구를 확인했다. 복구 대기 문구는 두 화면 각각 실제 1280×720 및 360×780에서 이미지 직접 검수 PASS다. 해당 네 조합에서 카드 내 배치·줄바꿈·읽기·고정 메뉴와의 가림 여부를 확인했으며, 운영 화면이나 모든 기기 검수를 뜻하지 않는다.
- 이미지 직접 검수: Today 실행 확인 중단, Today Calendar 동기화 확인 중단, 전용 대화 확인 중단 각각 desktop 1280×900 및 344×882에서 안내·버튼 containment/가림/줄바꿈/포커스 PASS. 대화는 Galaxy Fold cover 에뮬레이션, Today는 모바일 context의 좁은 viewport다. 실물 기기·dark theme·운영 사이트 시각 검증을 뜻하지 않는다.
- 운영 API 설정, 배포된 worker revision, 실제 Neon 소비량과 월말 예상치는 미검증이다. 이미 소진한 한도는 이 변경으로 복원되지 않는다. 푸시·배포하지 않았다.
