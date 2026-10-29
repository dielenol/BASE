# 일회용 BASE CI runner

GitHub hosted runner의 무료 할당량을 쓸 수 없을 때, 현재 릴리스의 실제 `quality`·전체 E2E·두 배포 job을 기존 서버 또는 로컬 Docker Desktop에서 실행하는 임시 경로다. 검사를 생략하거나 성공 결과를 대신 만들지 않는다. 별도 유료 서비스와 상시 runner 운영을 추가하지 않으며, 릴리스 완료 후 등록과 컨테이너·작업 디스크를 제거한다. 향후 무료 할당량이 돌아오면 기존 GitHub hosted 경로를 사용한다. workflow의 runner 선택 변수와 실제 전환은 CI 설정에서 관리한다.

`ops/ci-runner/Dockerfile`은 공식 Playwright `v1.61.1-noble`의 확인된 image index digest `sha256:5b8f294aff9041b7191c34a4bab3ac270157a28774d4b0660e9743297b697e48`를 고정한다. Ubuntu 24.04, Python 3, Git, SSH client, curl, jq, Node 24, pnpm 10.32.1, PostgreSQL 17, Playwright browser와 OS 의존성을 포함한다. PostgreSQL 패키지는 [공식 PGDG 저장소](https://www.postgresql.org/download/linux/ubuntu/)의 서명 key로 확인한다. sudo를 제거하고 설치 파일의 setuid/setgid 비트를 제거한다. job의 writable home/temp는 `/runner-state`로 고정하고 rootfs의 `/tmp`·`/var/tmp`는 job 쓰기를 허용하지 않는다. Chromium의 `/dev/shm`은 별도 IPC 메모리 상한으로 관리한다.

GitHub runner는 공식 release artifact의 version·SHA-256을 빌드 인자로 받는다. 이미지 내부 `dpkg --print-architecture`로 `amd64 → x64`, `arm64 → arm64`를 결정해 고정 `actions/runner` release URL을 선택하고 다른 architecture는 거절한다. PGDG의 architecture도 같은 dpkg 결과를 사용한다. 별도 architecture 인자는 받지 않으며 전달한 SHA-256이 실제 선택된 artifact와 다르면 빌드가 실패한다. runner를 임시 운영하는 동안 자동 갱신은 사용하지 않는다.

확인한 runner `2.338.2`의 SHA-256은 다음과 같다.

| Native Linux architecture | Runner artifact | SHA-256 |
| --- | --- | --- |
| amd64 | x64 | `baebf204307bac6193480852732f0aba2ae97b6c5597c244f4d5558390147c40` |
| arm64 | arm64 | `670adb2f268fe21dcbb58b3db0e0aa9d5b3bddfe2c651481336e561ff86de945` |

이번 실제 CI는 Apple Silicon의 로컬 Docker Desktop에서 native ARM64로 실행한다. Node 24 base와 고정 Playwright multiarch index는 빌드 platform에 맞는 이미지를 선택한다. amd64 에뮬레이션을 사용하지 않는다. 다음은 ARM64 호스트의 native 빌드 예시다.

```sh
docker build -f ops/ci-runner/Dockerfile \
  --build-arg RUNNER_VERSION=2.338.2 \
  --build-arg RUNNER_SHA256=670adb2f268fe21dcbb58b3db0e0aa9d5b3bddfe2c651481336e561ff86de945 \
  -t base-ci-runner:temporary .
```

호스트 운영자는 다음 경계를 구성한 뒤 컨테이너를 시작한다. 이 문서와 이미지 자체는 실제 네트워크 차단이나 자원 제한의 적용을 증명하지 않는다. 컨테이너의 실제 architecture·CPU·memory 제한과 browser 실행을 운영자가 확인한 뒤 CI 근거로 삼는다.

- 전용 PID·mount·network namespace를 사용한다. host PID/network, privileged, Docker socket, host gateway, 운영 서비스 네트워크와 운영 볼륨은 연결하지 않는다.
- 이번 로컬 Docker VM은 실제 aarch64, CPU 4개·약 8GiB 메모리이며 기존 사용자 컨테이너가 약 2GiB를 사용한다. 기존 서비스의 여유를 남기도록 runner는 CPU 3개·메모리 5GiB, 메모리+swap 합계 5GiB(추가 swap 없음), PID 1024개, `/dev/shm` 512MiB와 로그 크기를 제한한다. 이전 원격 runner의 CPU 2개·메모리 4GiB 제한과 구분한다. `/runner-state` 하나의 임시 named volume에 workspace, tool cache, home, temp, synthetic DB와 증거를 둔다. 이전 원격 호스트의 ext4에는 별도 hard disk quota를 적용할 수 없었으며, 로컬 Docker Desktop에서도 hard quota를 확인하기 전에는 여유 공간과 작업 디스크 사용량 watchdog으로 관측하고 초과 시 중단·정리한다. 이 경로를 엄격한 디스크 상한이라고 보고하지 않는다. swap·OOM·시간 초과를 성공으로 숨기지 않는다.
- 기본 capability를 모두 제거하고 root 시작 단계에 필요한 `SETUID`, `SETGID`, `CHOWN`, `KILL`만 허용한다. `no-new-privileges`를 적용한다. root supervisor만 초기화와 종료를 담당하며 Listener·Worker·job·hook은 UID/GID `1001`, supplementary group 없음, effective capability 0으로 실행한다. PostgreSQL은 별도 postgres UID로 실행한다.
- 외부 공개 HTTPS와 필요한 DNS 등 실제 검사에 필요한 통신만 허용한다. host/admin/Swarm/운영 사설망 접근을 차단한다. 배포용 SSH는 확인한 고정 목적지의 22번 포트와 제한된 전용 배포 키만 허용한다. 네트워크 정책은 runner가 수정할 수 없는 호스트 또는 별도 관리자 namespace에서 적용한다. 같은 이미지의 `network.sh`를 실행하는 별도 sidecar는 읽기 전용 rootfs와 `NET_ADMIN`만 사용하고 runner와 network namespace만 공유한다. runner job에는 `NET_ADMIN`을 주지 않는다.

repository `dielenol/BASE` 전용의 짧은 registration token을 `/run/secrets/base_ci_registration`에 root 소유 `0400`으로 제공하고, `BASE_CI_RUNNER_NAME=base-ci-<이번 실행의 고유 이름>`을 설정한다. 기존 개인 PAT·개인 SSH 키·개인 Codex 프로필·운영 DB 값을 넣지 않는다. registration token은 root configure의 `ACTIONS_RUNNER_INPUT_TOKEN` 환경변수로만 전달하며 인자·로그·작업 파일에는 쓰지 않는다. 등록 단계가 끝나면 고정 `/run/secrets/base_ci_registration` 파일을 root가 제거해 job 시작 전에 짧은 token을 없앤다. 이 파일은 임시 컨테이너에 복사한 전용 파일이며 host bind mount가 아니다. GitHub 공식 runner가 [환경변수 입력을 처리하는 방식](https://github.com/actions/runner/blob/main/src/Runner.Listener/CommandSettings.cs)을 사용한다.

시작 프로그램은 빈 container-owned 경로만 초기화한다. 이전 workspace·DB·등록 파일이 발견되면 덮어쓰거나 지우지 않고 `fresh_container_required`로 중단한다. 전용 작업 디스크를 새로 만든 컨테이너에서 시작해야 한다. named volume은 사용량 watchdog을 적용하며, 별도로 확인하지 않은 hard quota를 주장하지 않는다. 시작 시 loopback `127.0.0.1:5432`에 PostgreSQL 17을 띄우고 `life_os` / `life_os`, DB `life_os_e2e`라는 CI 전용 synthetic superuser/DB를 만든다. DB는 운영 데이터와 연결하지 않으며 `.env.local`을 가져오지 않는다.

그다음 root가 `/opt/actions-runner/bin/Runner.Listener configure`로 고정 repository에 등록한다. label은 `base-ci-isolated` 하나만 사용하며 `--no-default-labels`로 일반 `self-hosted` job의 우발적 배정을 막는다. workflow는 이 전용 label을 명시해 라우팅해야 한다. 설치 바이너리·hook·`.env`와 등록 설정은 root 소유이며 job이 쓸 수 없다. 필요한 credential 설정만 root:1001 `0640`으로 읽을 수 있게 한다. root configure 단계의 진단 파일은 job 시작 전에 지운다.

Listener는 UID1001로 내려간 뒤 바이너리를 직접 실행한다. workspace의 shell·`.env`나 mutable `run.sh`를 source하지 않는다. home은 `/runner-state/home`, 작업은 `/runner-state/work/_work`, 진단은 `/runner-state/diag`, cache는 `/runner-state/toolcache`, temp는 `/runner-state/tmp`, CI 증거는 `/runner-state/evidence`다. Listener 환경에는 registration token·root 전용 허용 플래그·운영 부모 환경을 전달하지 않는다.

root 소유 `job-start.sh`는 repository ID `1300047178`, `dielenol/BASE`, `refs/heads/main`, push 또는 수동 event, 정확한 `dielenol/BASE/.github/workflows/ci.yml@refs/heads/main`을 모두 요구한다. 거절할 때 hook 종료 코드만 실패시키면 `if: always()` 단계가 실행될 수 있으므로 `/usr/bin/pkill -KILL -u 1001`로 Listener·Worker·hook 전체를 중단한다. 실제 UID1001에서만 이 명령을 허용하며 로컬 오호출은 UID guard에서 중단한다. root supervisor가 Listener 종료를 관측해 PostgreSQL과 남은 UID1001 자식도 정리하고 컨테이너를 종료한다.

완료 hook은 Listener를 유지해 뒤따르는 두 배포 job을 받을 수 있게 한다. 실행 중인 Runner의 `_work/_temp`에는 현재 event·명령 파일이 있으므로 hook에서 통째로 지우거나 실행 중인 DB를 초기화하지 않는다. 통상 job 자식 정리는 Runner가 수행하고, 잔여 프로세스·DB·workspace의 완전한 정리는 root 종료 및 이번 임시 컨테이너/작업 디스크 제거로 수행한다. 실패한 quality를 깨끗한 DB에서 다시 실행해야 하면 새 컨테이너·작업 디스크·registration으로 시작한다.

원격 runner에서는 UI 단위 테스트가 CPU 제약 아래 제한 시간에 도달했으므로 로컬 native ARM64에서 같은 검사를 다시 실행한다. 임시 runner의 Vitest 병렬도는 CI 설정에서 1로 직렬화한다. 테스트 assertion이나 개별 제한 시간은 변경하지 않으며, 실제 전체 검사 결과가 나오기 전에는 통과했다고 보고하지 않는다.

로컬 runner도 초기 4GiB 제한에서는 Next build의 TypeScript 단계에서 cgroup OOM kill이 발생했다. 같은 커밋·Node·pnpm·검사 환경에서 메모리 제한만 5GiB로 높인 빌드는 exit 0으로 끝났고, 최고 4.756GiB를 사용했으며 OOM 횟수는 증가하지 않았다. 전체 CI 재검증은 이 메모리 설정을 적용한 새 컨테이너와 새 DB에서 수행한다.

Playwright browser와 OS 의존성이 이미지에 있으므로 이 runner의 workflow에서는 설치된 `@playwright/test`가 기대하는 Chromium을 실제로 띄우고 닫아 버전과 실행 가능 여부를 확인한다. job이 쓰지 못하는 이미지의 browser 경로에 설치 lock·`.links`를 만들려고 시도하지 않는다. 비루트 job에서 `--with-deps`로 sudo/apt를 실행하지 않는다. GitHub hosted 경로의 `--with-deps`는 유지한다. GitHub artifact quota를 사용할 수 없을 때 증거는 `/runner-state/evidence`에 보관하고 운영자가 컨테이너/디스크 삭제 전에 회수한다. 이 저장 경로는 검사 실패를 통과로 바꾸는 용도가 아니다.

오프라인 검사는 다음 명령과 `src/lib/ci-runner.test.ts`를 통해 `pnpm check`에 포함된다.

```sh
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests/deployment -p test_ci_runner.py
```

이 검사는 metadata 허용/거절, 잘못된 로컬 UID 보호, 별도 session에서의 UID kill 모사와 always-step 미실행, 비밀값 전달, immutable 설정 권한, loopback DB 설정, Listener 종료 후 정리를 확인한다. 실제 Docker의 capability·namespace·방화벽·UID 전체 종료는 운영자가 별도 marker/container 검사로 확인해야 한다. 디스크 watchdog과 여유 공간도 실제 호스트에서 별도 확인한다. 실제 `quality`·전체 E2E·배포 job이 통과하고 readiness를 확인한 뒤 GitHub runner 등록을 제거하고 임시 컨테이너·secret·작업 디스크를 정리한다. 증거 회수 전 디스크를 삭제하지 않는다.
