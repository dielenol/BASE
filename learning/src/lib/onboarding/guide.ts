import { packageManager } from "../../../package.json";

const pnpmVersion = packageManager.split("@")[1];

// Every service command checks the current folder, including in a fresh terminal.
const projectRootCondition = "[ -f package.json ] && [ -f pnpm-workspace.yaml ] && [ -f docker-compose.yml ] && [ -f .env.example ] && [ -f learning/package.json ] && [ -d learning/content ]";

function inProjectRoot(command: string) {
  return String.raw`if ${projectRootCondition}; then
${command}
else
  printf '%s\n' 'Life OS 루트가 아닙니다. 첫 수업의 폴더 단계로 돌아가세요.' >&2
  false
fi`;
}

export type OnboardingStep = {
  id: string;
  title: string;
  where: string;
  instruction: string;
  command?: string;
  language?: "shell" | "text";
  expected: string;
  recovery: string;
};

export type OnboardingLesson = {
  id: string;
  title: string;
  duration: string;
  goal: string;
  concepts: { term: string; meaning: string }[];
  steps: OnboardingStep[];
  evidence: string;
  resources: { title: string; url: string; reading: string }[];
};

export const onboardingLessons: OnboardingLesson[] = [
  {
    id: "environment",
    title: "실행 도구와 작업 폴더 준비하기",
    duration: "20~30분",
    goal: "명령을 어디에 입력하는지 알고, 이 학습 앱에 필요한 도구와 설정 파일을 준비합니다.",
    concepts: [
      {
        term: "터미널과 프로젝트 루트",
        meaning:
          "터미널은 글자로 컴퓨터에 명령하는 창입니다. 프로젝트 루트는 Life OS의 package.json, pnpm-workspace.yaml과 docker-compose.yml이 있는 최상위 폴더입니다. pnpm-workspace.yaml은 여러 패키지를 함께 관리하는 설정 파일입니다. 학습 콘텐츠·랩은 그 안의 learning/ 폴더에 있습니다. 같은 명령도 다른 폴더에서 실행하면 실패할 수 있습니다.",
      },
      {
        term: "Node.js · pnpm · 의존성",
        meaning:
          "Node.js는 JavaScript를 브라우저 밖에서 실행하는 프로그램입니다. pnpm은 Life OS와 학습 패키지가 사용하는 라이브러리(의존성)를 설치하고 package.json에 등록된 명령을 실행하는 도구입니다.",
      },
      {
        term: "환경변수와 .env.local",
        meaning:
          "DB 연결 주소처럼 실행 환경에 따라 달라지는 설정입니다. .env.example은 빈칸을 채우는 견본이고 .env.local은 Life OS의 내 컴퓨터용 실제 설정입니다. 실제 비밀키가 든 파일은 제출하거나 Git에 올리지 않습니다.",
      },
    ],
    steps: [
      {
        id: "folder",
        title: "프로젝트 폴더에서 터미널 열기",
        where:
          "VS Code 등 편집기에서 이 저장소 폴더를 열고 메뉴 ‘터미널 → 새 터미널’",
        instruction:
          "아래 명령은 macOS 터미널(zsh/bash)과 Linux bash 기준입니다. Windows는 WSL 터미널에서 진행하세요. pwd는 현재 폴더를 출력하고 ls는 파일이 있는지 확인합니다. 블록 전체를 복사해 실행하세요. if는 조건이 맞을 때만 안쪽 명령을 실행하고, &&는 앞 명령이 성공했을 때만 다음 명령을 실행합니다. 이후 블록도 Life OS 루트인지 먼저 확인합니다. 오류가 나오면 다음 단계로 넘어가지 말고 그 단계의 복구 안내를 따르세요. 이 창을 ‘프로젝트 터미널’이라고 부릅니다.",
        command: inProjectRoot("pwd && ls package.json pnpm-workspace.yaml docker-compose.yml .env.example learning"),
        expected:
          "현재 경로가 life-os 저장소를 가리키고 package.json, pnpm-workspace.yaml, docker-compose.yml, .env.example, learning이 표시됩니다.",
        recovery:
          "No such file이면 프로젝트 폴더를 잘못 연 것입니다. 편집기의 ‘폴더 열기’에서 저장소를 다시 선택하고 새 터미널을 여세요. 다른 폴더에서 설치를 진행하지 않습니다.",
      },
      {
        id: "versions",
        title: "도구가 설치되어 있는지 확인하기",
        where: "프로젝트 터미널",
        instruction:
          `--version은 설치된 버전을 출력합니다. Life OS의 CI·배포와 같은 Node.js 24.x와 pnpm ${pnpmVersion}을 사용합니다. Git은 2.28 이상이어야 아래의 switch와 --initial-branch 명령을 쓸 수 있습니다. Docker와 Compose v2 이상은 다음 DB 실습에 필요합니다. docker compose처럼 띄어 쓰는 명령을 사용합니다. Docker Desktop은 설치 후 실행까지 해 둡니다.`,
        command:
          "node --version\npnpm --version\ngit --version\ndocker --version\ndocker compose version",
        expected:
          `다섯 명령 모두 버전 번호를 출력합니다. Node.js는 v24.x, pnpm은 ${pnpmVersion}, Git은 2.28 이상, Compose는 v2 이상인지 비교하세요.`,
        recovery:
          `command not found이거나 필요한 버전보다 낮으면 아래 공식 설치 자료에서 해당 도구를 설치·업데이트하고 터미널을 다시 여세요. pnpm만 없고 Node.js가 준비되었다면 npm install --global pnpm@${pnpmVersion}을 사용할 수 있습니다. 권한 오류가 나면 sudo를 덧붙이지 말고 pnpm 설치 문서의 사용자 설치 방법을 확인하세요.`,
      },
      {
        id: "install",
        title: "앱에 필요한 라이브러리 설치하기",
        where: "프로젝트 터미널",
        instruction:
          "pnpm install은 package.json과 pnpm-lock.yaml에 적힌 라이브러리를 node_modules 폴더에 설치합니다. 앱을 실행하거나 코드를 검사하기 전 준비 단계입니다. 기존 코드를 고치는 명령은 아닙니다.",
        command: inProjectRoot("pnpm install"),
        expected:
          "오류 없이 끝나고 다시 명령을 입력할 수 있는 줄이 나타납니다. 이미 설치돼 있으면 up to date와 비슷한 안내가 나와도 정상입니다.",
        recovery:
          "ERR_PNPM_NO_PKG_MANIFEST이면 첫 단계의 폴더를 확인하세요. 다운로드 오류면 네트워크를 확인한 뒤 이 명령만 다시 실행합니다. 오류 문구 전체를 읽되 비밀키나 환경 파일 내용을 공유하지 않습니다.",
      },
      {
        id: "env",
        title: "내 컴퓨터용 설정 파일 만들기",
        where: "편집기의 프로젝트 파일 목록과 프로젝트 터미널",
        instruction:
          ".env.local이 없을 때만 .env.example을 복제해 이름을 .env.local로 바꾸세요. DATABASE_URL은 견본의 127.0.0.1:55432/life_os 연결 값을 유지합니다. 아래 명령은 프로젝트 터미널에서 임의의 인증 키 한 줄을 만듭니다. 그 값을 편집기의 AUTH_SECRET= 오른쪽에 붙여 넣으세요. 기존 키가 있으면 유지합니다. AUTH_DEV_BYPASS는 true, AUTH_DEV_EMAIL과 ALLOWED_GOOGLE_EMAIL은 같은 본인 전용 개발 이메일로 바꾸고 저장합니다. 예: 두 이메일 값 모두 learner@example.com. ALLOWED_GOOGLE_EMAIL을 빈칸으로 두면 올바른 이메일이 아니어서 실행 오류가 납니다. 이미 .env.local이 있으면 덮어쓰지 말고 이 로컬 설정과 비교하세요. 이 우회는 개발용이며 배포 증거가 아닙니다.",
        command: inProjectRoot(
          `node -e 'console.log(require("node:crypto").randomBytes(32).toString("hex"))'`,
        ),
        expected:
          "프로젝트 루트에 .env.local이 있고, 연결 대상은 내 컴퓨터의 DB입니다. AUTH_SECRET에는 생성한 값이 있고 AUTH_DEV_BYPASS=true가 저장되어 있습니다. 키와 설정 파일 내용은 메모·제출·Git에 넣지 않습니다. 설정 문장은 편집기에서 수정합니다.",
        recovery:
          "파일이 안 보이면 편집기의 숨김 파일 표시를 확인하세요. 원격 DB를 쓰던 설정이면 파일을 따로 보관한 뒤 이 실습용 로컬 설정을 준비하세요. AI 키나 유료 서비스 가입은 Week 0에 필요하지 않습니다.",
      },
    ],
    evidence:
      `개인 메모에 현재 프로젝트 경로와 Node.js/pnpm 버전, 설치 성공 여부를 적습니다. 예: ‘Node v24.x / pnpm ${pnpmVersion} / install 종료 / 로컬 설정 준비’. 설정 파일 자체를 붙여 넣지 않습니다.`,
    resources: [
      {
        title: "Node.js 설치",
        url: "https://nodejs.org/en/download",
        reading:
          "내 운영체제의 설치 방법을 선택하고 설치 뒤 node --version을 다시 확인합니다.",
      },
      {
        title: "pnpm 설치",
        url: "https://pnpm.io/installation",
        reading:
          `Using npm 절에서 설치 방법을 확인하되 이 저장소의 버전 ${pnpmVersion}을 사용합니다.`,
      },
      {
        title: "Git 설치",
        url: "https://git-scm.com/downloads",
        reading: "내 운영체제용 Git을 설치한 후 git --version을 확인합니다.",
      },
      {
        title: "Docker Desktop 설치",
        url: "https://docs.docker.com/desktop/",
        reading:
          "Setup에서 운영체제에 맞게 설치하고 Docker Desktop 실행을 마칩니다.",
      },
    ],
  },
  {
    id: "git",
    title: "Git으로 저장하고, 가지를 나누고, 충돌 해결하기",
    duration: "25~35분",
    goal: "연습용 텍스트 파일 하나로 commit → branch → merge → 충돌 해결을 처음부터 끝까지 해 봅니다.",
    concepts: [
      {
        term: "저장소(repository)와 커밋(commit)",
        meaning:
          "저장소는 파일의 변경 이력을 관리하는 폴더입니다. 커밋은 ‘이 상태를 기록한다’는 저장 지점입니다. 파일 저장만으로 커밋되지는 않습니다. git add로 기록할 파일을 고른 다음 git commit으로 설명과 함께 남깁니다.",
      },
      {
        term: "브랜치(branch)와 머지(merge)",
        meaning:
          "브랜치는 같은 출발점에서 작업 이력을 나눈 가지입니다. main에서 갈라진 edit-title에서 따로 수정한 뒤, main에 그 변경을 합치는 것이 머지입니다.",
      },
      {
        term: "충돌(conflict)",
        meaning:
          "두 브랜치가 같은 줄을 서로 다르게 바꾸면 Git이 어느 문장을 쓸지 결정할 수 없습니다. 파일에 두 후보를 표시하므로 사람이 최종 문장을 정하고 다시 커밋합니다. 아래 실습에서는 일부러 이 상황을 만듭니다.",
      },
    ],
    steps: [
      {
        id: "sandbox",
        title: "앱과 분리된 연습 저장소 만들기",
        where: "Life OS 루트에서 연 새 Git 연습 터미널 — 원래 프로젝트 터미널은 그대로 둡니다",
        instruction:
          "먼저 현재 폴더가 Life OS 루트인지 확인하고 week0_project_dir에 그 경로를 저장합니다. 변수는 이름에 값을 잠시 담는 것으로 이 터미널에서만 쓸 수 있습니다. mktemp -d는 새로운 임시 폴더를 만들고 week0_git_dir에 그 경로를 담습니다. cd로 그 폴더로 이동한 뒤 Git 단계를 같은 창에서 이어갑니다. 이름과 이메일은 연습 저장소에만 적용되며 네트워크에 전송하지 않습니다.",
        command: inProjectRoot(String.raw`week0_project_dir="$PWD" &&
week0_git_dir=$(mktemp -d) &&
cd "$week0_git_dir" &&
git init --initial-branch=main &&
git config user.name "Week 0 Learner" &&
git config user.email "week0@example.invalid" &&
git config commit.gpgsign false &&
pwd`),
        expected:
          "Initialized empty Git repository와 임시 폴더 경로가 표시됩니다. 경로가 실제 앱 저장소가 아닌지 확인합니다.",
        recovery:
          "git을 찾지 못하거나 unknown option: initial-branch가 나오면 1단계로 돌아가 Git 2.28 이상을 설치하세요. 터미널을 닫았다면 첫 줄부터 새 임시 폴더를 만들어 다시 시작합니다. 실제 앱 폴더에서 git init을 실행하지 않습니다.",
      },
      {
        id: "commit",
        title: "첫 저장 지점 만들기",
        where: "방금 만든 Git 연습 터미널",
        instruction:
          "printf는 글자를 출력하고 > note.txt는 그 출력을 파일에 씁니다. \\n은 줄바꿈입니다. git add는 파일을 다음 커밋 대상으로 고르고 -m 뒤의 문장은 변경 설명입니다. cat은 파일 내용을 보여 줍니다.",
        command: String.raw`printf 'title=first\n' > note.txt &&
git add note.txt &&
git commit -m "첫 제목 기록" &&
cat note.txt &&
git status`,
        expected:
          "note.txt 내용은 title=first이고, git status는 main 브랜치와 working tree clean(추가로 기록할 변경 없음)을 보여 줍니다.",
        recovery:
          "Author identity unknown이면 앞 단계의 git config 두 줄을 이 연습 폴더에서 실행하세요. nothing to commit이면 git log --oneline으로 ‘첫 제목 기록’이 이미 있는지 확인합니다.",
      },
      {
        id: "branch",
        title: "두 브랜치에서 같은 줄을 다르게 바꾸기",
        where: "Git 연습 터미널",
        instruction:
          "git switch -c는 새 브랜치를 만들고 이동합니다. edit-title에서는 title=branch로 바꾸고 저장합니다. main으로 돌아와 같은 줄을 title=main으로 바꾸고 저장합니다. 브랜치를 이동할 때 파일 내용도 그 브랜치의 상태로 바뀌는 것을 cat으로 보세요.",
        command: String.raw`git switch -c edit-title &&
printf 'title=branch\n' > note.txt &&
git add note.txt &&
git commit -m "가지에서 제목 수정" &&
git switch main &&
cat note.txt &&
printf 'title=main\n' > note.txt &&
git add note.txt &&
git commit -m "main에서 제목 수정"`,
        expected:
          "main으로 돌아온 직후 cat은 title=first를 보여 줍니다. 마지막에는 두 브랜치가 서로 다른 제목을 커밋한 상태입니다.",
        recovery:
          "브랜치가 이미 있다는 오류면 git branch로 현재 상태를 확인하세요. 순서를 놓쳤다면 실습용 새 임시 폴더에서 다시 시작해도 됩니다. 강제 초기화 명령은 필요하지 않습니다.",
      },
      {
        id: "conflict",
        title: "합치기를 시도하고 충돌 표시 읽기",
        where: "Git 연습 터미널의 main 브랜치",
        instruction:
          "먼저 git merge 한 줄을 실행합니다. 이 단계는 의도적으로 오류가 납니다. 그 뒤 cat과 git status를 각각 실행하세요. <<<<<<< HEAD부터 ======= 위는 현재 main의 문장이고, ======= 아래부터 >>>>>>> edit-title은 합치려는 브랜치의 문장입니다.",
        command: "git merge edit-title\ncat note.txt\ngit status",
        expected:
          "CONFLICT (content)와 both modified가 나오며 파일에 title=main, title=branch 두 후보가 표시됩니다. 이 오류를 봐야 이번 실습이 의도대로 진행된 것입니다.",
        recovery:
          "충돌 없이 합쳐졌다면 두 브랜치에서 같은 줄을 바꾸고 각각 커밋했는지 확인하세요. 충돌 해결을 취소하고 merge 직전으로 돌아가려면 이 연습 저장소에서 git merge --abort를 실행합니다. 다시 연습하려면 git merge edit-title을 실행하세요.",
      },
      {
        id: "resolve",
        title: "최종 문장을 정하고 합치기 완료하기",
        where: "Git 연습 터미널",
        instruction:
          "두 후보 대신 title=resolved를 최종 문장으로 선택합니다. printf로 이 연습 파일을 바꾸면 충돌 표시도 함께 사라집니다. 직접 편집해도 되지만 <<<<<<<, =======, >>>>>>> 줄을 모두 없애야 합니다. add와 commit으로 해결 결과를 기록합니다.",
        command: String.raw`printf 'title=resolved\n' > note.txt &&
git add note.txt &&
git commit -m "두 제목 충돌 해결" &&
cat note.txt &&
git status &&
git log --oneline --graph --all`,
        expected:
          "파일은 title=resolved 한 줄, status는 working tree clean입니다. log에는 갈라졌다 합쳐지는 커밋 이력이 보입니다. 아직 충돌 중이라는 안내가 없어야 합니다.",
        recovery:
          "unmerged files가 남아 있으면 note.txt를 저장하고 git add note.txt를 했는지 확인합니다. 해결을 마쳤으면 다음 ‘프로젝트 폴더로 돌아가기’ 단계로 이어갑니다. 임시 폴더는 결과 확인 뒤 파일 관리자로 정리할 수 있습니다.",
      },
      {
        id: "return-project",
        title: "프로젝트 폴더로 돌아가기",
        where: "충돌 해결을 마친 같은 Git 연습 터미널",
        instruction:
          "이 단계는 정상 진행에서도 꼭 실행합니다. 저장한 week0_project_dir로 돌아가고 Life OS 파일을 다시 확인합니다. Git 연습이 끝났어도 터미널의 현재 폴더는 저절로 바뀌지 않습니다. DB 실습은 복귀를 확인한 프로젝트 터미널에서 진행합니다.",
        command: `if [ -n "\${week0_project_dir:-}" ]; then
  cd "$week0_project_dir" &&
  ${inProjectRoot("pwd && ls package.json pnpm-workspace.yaml docker-compose.yml .env.example learning")}
else
  printf '%s\\n' '저장한 프로젝트 경로가 없습니다. 첫 수업의 폴더 단계에서 새 프로젝트 터미널을 여세요.' >&2
  false
fi`,
        expected:
          "pwd가 처음 메모한 Life OS 경로를 출력하고 package.json, pnpm-workspace.yaml, docker-compose.yml, .env.example, learning이 표시됩니다. Git 실습용 임시 폴더에 남아 있지 않습니다.",
        recovery:
          "변수가 없거나 cd가 실패하면 원래 프로젝트 터미널로 돌아갑니다. 그 창도 없다면 편집기에서 Life OS 저장소를 ‘폴더 열기’로 선택하고 새 터미널을 연 뒤 첫 수업의 폴더 블록을 실행하세요. 기록한 프로젝트 경로가 있으면 cd 뒤에 그 경로를 큰따옴표로 감싸 입력하고 같은 폴더 블록으로 확인해도 됩니다. 새 터미널은 앞 창의 변수를 기억하지 않습니다. 임시 폴더에서 cd ..나 Git 경로 찾기로 저장소를 추측하지 않습니다.",
      },
    ],
    evidence:
      "메모에 ‘충돌 때 두 후보는 main/branch였고 resolved를 선택했다’와 최종 git status 결과를 남깁니다. 명령 암기보다 내가 왜 최종 문장을 선택했는지 설명할 수 있으면 됩니다.",
    resources: [
      {
        title: "Git 공식 문서 · merge",
        url: "https://git-scm.com/docs/git-merge",
        reading:
          "HOW CONFLICTS ARE PRESENTED에서 충돌 표시를, HOW TO RESOLVE CONFLICTS에서 수정 → add → commit 순서를 비교합니다. 본문 실습을 한 뒤 참고하세요.",
      },
    ],
  },
  {
    id: "database",
    title: "DB를 켜고, 표를 준비하고, 되돌림 연습하기",
    duration: "25~35분",
    goal: "학습 기록을 저장할 DB를 실행하고 앱의 표 구조를 준비합니다. 임시 표에서는 확정 전 변경을 취소해 봅니다.",
    concepts: [
      {
        term: "데이터베이스(DB) · PostgreSQL · SQL",
        meaning:
          "DB는 새로고침하거나 앱을 꺼도 기록을 보관하는 곳입니다. PostgreSQL은 이 프로젝트가 사용하는 DB 프로그램이고 SQL은 DB에 표를 만들거나 데이터를 조회하라고 지시하는 언어입니다. 표는 table, 가로 기록 하나는 row(행), 세로 항목은 column(열)이라고 부릅니다.",
      },
      {
        term: "Docker · 컨테이너 · Compose",
        meaning:
          "Docker는 PostgreSQL을 정해진 환경 묶음인 컨테이너로 실행합니다. Compose는 docker-compose.yml에 적힌 실행 설정을 읽습니다. 이 저장소의 DB 서비스 이름은 postgres입니다. Life OS 서비스 DB의 포트 55432는 내 컴퓨터에서 DB에 접속하는 번호입니다. learning/docker-compose.yml은 기존 학습 랩 전용 DB이므로 이 시작 준비 절차와 섞지 않습니다.",
      },
      {
        term: "마이그레이션(migration)",
        meaning:
          "앱에 필요한 표와 열의 변경 순서를 SQL 파일로 기록한 것입니다. Life OS의 drizzle 폴더에 이미 파일이 있습니다. pnpm db:migrate는 아직 적용하지 않은 파일을 DB에 적용합니다. 앱 실행, 데이터 백업, DB 초기화와는 각각 다른 작업입니다.",
      },
      {
        term: "트랜잭션 · COMMIT · ROLLBACK",
        meaning:
          "트랜잭션은 여러 DB 작업을 하나로 묶는 단위입니다. BEGIN으로 시작해 COMMIT하면 확정하고 ROLLBACK하면 확정 전 변경을 취소합니다. 이미 확정한 앱 마이그레이션 전체를 ROLLBACK 한 줄로 되돌릴 수 있다는 뜻은 아닙니다.",
      },
    ],
    steps: [
      {
        id: "postgres",
        title: "PostgreSQL 실행 상태 확인하기",
        where: "Life OS 루트로 복귀를 확인한 프로젝트 터미널",
        instruction:
          "Git 수업의 ‘프로젝트 폴더로 돌아가기’를 마치고 실행하세요. 아래 블록은 Life OS 루트인지 실제로 확인한 뒤에만 Docker를 실행합니다. up은 컨테이너를 만들거나 시작하고, -d는 터미널을 붙잡지 않고 실행하며, --wait는 DB가 준비될 때까지 기다립니다. ps는 현재 상태를 보여 줍니다. 처음에는 DB 이미지를 내려받느라 시간이 걸립니다.",
        command: inProjectRoot("pwd &&\ndocker compose up -d --wait postgres &&\ndocker compose ps"),
        expected:
          "postgres 서비스에 Up과 healthy가 표시되고 55432 포트 연결이 보입니다.",
        recovery:
          "no configuration file provided: not found이면 Git 임시 폴더 등 잘못된 위치에 있습니다. Git 수업의 복귀 블록을 같은 창에서 실행하세요. 변수가 없다면 편집기에서 Life OS 저장소를 열고 새 터미널에서 첫 수업의 폴더 블록을 실행한 뒤 이 DB 블록을 다시 실행합니다. learning/에 있는 docker-compose.yml을 대신 쓰지 않습니다. Cannot connect to the Docker daemon이면 Docker Desktop을 실행하세요. no such service: db이면 실제 서비스 이름 postgres를 사용하세요. 포트 충돌이면 다른 앱을 무작정 종료하지 말고 점유 프로그램을 확인합니다. unhealthy이면 docker compose logs postgres에서 첫 오류를 읽습니다.",
      },
      {
        id: "migrate",
        title: "앱에 필요한 표 구조 적용하기",
        where: "프로젝트 터미널과 Life OS의 drizzle 폴더",
        instruction:
          "먼저 drizzle 폴더의 번호가 가장 작은 .sql 파일을 열고 CREATE TABLE(표 만들기) 문장을 하나 찾아보세요. 내용을 수정할 필요는 없습니다. .env.local의 DATABASE_URL이 1단계에서 준비한 로컬 DB인지 확인한 뒤 명령을 실행합니다. 두 번째 명령의 exec는 실행 중인 컨테이너 안에서 psql(SQL 실행 도구)을 실행합니다. -U는 DB 사용자, -d는 DB 이름, -c 뒤는 조회할 SQL입니다. learning/drizzle과 learning/docker-compose.yml은 레거시 학습 랩용이므로 이 명령에 쓰지 않습니다.",
        command: inProjectRoot(
          "pnpm db:migrate &&\ndocker compose exec -T postgres psql -U life_os -d life_os -c \"SELECT to_regclass('public.users') AS app_table;\"",
        ),
        expected:
          "마이그레이션이 오류 없이 끝나고 조회 결과 app_table에 users가 나옵니다. 이미 적용한 DB에서는 새로 할 작업이 없어도 정상입니다. 빈 결과(null)는 표가 없는 상태입니다.",
        recovery:
          "DATABASE_URL이 필요합니다이면 1단계의 .env.local 위치를 확인합니다. 연결 거부면 postgres가 healthy인지 확인합니다. SQL 적용 오류면 첫 ERROR 문장과 파일 이름을 기록하고 중단합니다. 데이터를 지우는 down -v나 마이그레이션 이력 삭제로 해결하지 않습니다.",
      },
      {
        id: "rollback",
        title: "임시 표에서 변경과 취소를 직접 보기",
        where: "프로젝트 터미널 — 아래 블록 전체를 한 번에 붙여 넣습니다",
        instruction:
          "<<'SQL'부터 마지막 SQL까지는 여러 줄 SQL을 같은 psql 연결에 보내는 표기입니다. BEGIN 뒤 임시 표 week0_notes를 만들고 completed 열을 추가합니다. INSERT는 행을 넣고 SELECT는 확인합니다. 마지막 ROLLBACK은 이 연습에서 확정하지 않은 작업만 취소합니다. TEMP 표는 이 연결에서만 존재하므로 실제 학습 기록 표를 바꾸지 않습니다.",
        command: inProjectRoot(String.raw`docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U life_os -d life_os <<'SQL'
BEGIN;
CREATE TEMP TABLE week0_notes (title text);
ALTER TABLE week0_notes ADD COLUMN completed boolean DEFAULT false;
INSERT INTO week0_notes (title) VALUES ('first note');
SELECT title, completed FROM week0_notes;
ROLLBACK;
SELECT to_regclass('pg_temp.week0_notes') IS NULL AS rolled_back;
SQL`),
        expected:
          "첫 조회에서 title은 first note, completed는 f(false)입니다. ROLLBACK 뒤 rolled_back이 t(true)면 임시 표 생성과 열 추가까지 취소된 것입니다.",
        recovery:
          "입력 줄이 >로 계속되면 마지막 SQL을 줄 맨 앞에 입력했는지 확인하세요. 잘못 붙여 넣었으면 Ctrl+C로 멈추고 블록 전체를 다시 실행합니다. 이 연습은 같은 연결 안에서 해야 하므로 SQL을 별도 psql 명령들로 쪼개지 않습니다.",
      },
      {
        id: "recovery-plan",
        title: "이미 적용한 마이그레이션의 복구 절차 구분하기",
        where: "이 설명을 읽고 개인 메모에 한 문장으로 정리",
        instruction:
          "이 프로젝트에는 db:rollback 명령이 없습니다. 이미 적용된 변경에 문제가 있으면 ① 실패한 SQL과 현재 DB 상태를 확인하고 ② 보존할 데이터와 적용 전 백업 유무를 확인한 뒤 ③ 별도 DB에서 수정용 마이그레이션 또는 백업 복원을 검증하고 ④ 검증한 절차로 복구합니다. 수정용 마이그레이션은 없어진 이력을 되감는 대신 다음 변경으로 구조를 바로잡는 방식입니다. 구체적인 관계형 모델과 수정 SQL은 Week 9, 트랜잭션은 Week 10에서 배웁니다. 오늘은 위 임시 표 취소까지 실습합니다.",
        expected:
          "‘오늘 한 ROLLBACK은 확정 전 임시 작업의 취소이고, 적용 완료한 앱 마이그레이션의 복구는 별도 절차가 필요하다’고 설명할 수 있습니다.",
        recovery:
          "적용과 초기화를 혼동하면 이 단계의 개념 설명으로 돌아갑니다. docker compose stop postgres는 실행만 멈춰 데이터를 보존하지만, down -v는 저장 데이터를 삭제하는 명령이므로 되돌림 실습에 쓰지 않습니다. 다음 단계에 DB가 필요하므로 지금은 켜 둡니다.",
      },
    ],
    evidence:
      "개인 메모에 postgres healthy, app_table=users, 임시 표의 completed=f와 취소 후 rolled_back=t를 기록합니다. 확정 전 취소와 이미 적용한 변경의 복구 차이도 한 문장 남깁니다.",
    resources: [
      {
        title: "Docker · compose up",
        url: "https://docs.docker.com/reference/cli/docker/compose/up/",
        reading:
          "Options의 --wait와 --detach를 찾아 방금 실행한 옵션의 뜻을 확인합니다.",
      },
      {
        title: "Drizzle · migrate",
        url: "https://orm.drizzle.team/docs/drizzle-kit-migrate",
        reading:
          "SQL 파일과 적용 이력을 확인해 아직 적용하지 않은 변경을 실행하는 설명을 읽습니다.",
      },
      {
        title: "PostgreSQL · 트랜잭션 입문",
        url: "https://www.postgresql.org/docs/17/tutorial-transactions.html",
        reading:
          "BEGIN, COMMIT, ROLLBACK 예제를 읽고 임시 표 실습과 비교합니다. 이미 확정한 변경을 취소하는 명령으로 오해하지 않았는지 확인합니다.",
      },
    ],
  },
  {
    id: "quality",
    title: "앱을 실행하고 검사 결과 읽기",
    duration: "20~30분",
    goal: "막연한 ‘품질 명령’ 대신 각 검사가 무엇을 확인하는지 알고 하나씩 실행합니다.",
    concepts: [
      {
        term: "기본 작동 확인(smoke test)",
        meaning:
          "큰 고장이 없는지 핵심 동작 몇 개를 먼저 확인하는 간단한 검사입니다. 여기서는 앱 화면이 열리는지, 학습 페이지로 이동되는지를 직접 보는 것입니다. 모든 기능의 정확성을 보장하는 전체 테스트는 아닙니다.",
      },
      {
        term: "린트(lint) · 타입 검사(typecheck)",
        meaning:
          "린트는 코드를 읽고 흔한 실수나 프로젝트 규칙 위반을 찾습니다. 타입 검사는 숫자가 필요한 곳에 문자열을 전달하는 것처럼 값의 종류가 맞지 않는 곳을 찾습니다. 둘 다 실제 사용자가 클릭하는 검사를 대신하지는 않습니다.",
      },
      {
        term: "테스트(test) · 빌드(build)",
        meaning:
          "테스트는 미리 작성한 입력과 예상 결과를 코드가 만족하는지 실행해 비교합니다. 빌드는 앱을 배포용 결과물로 만들 수 있는지 확인합니다. 빌드가 성공했다고 실제로 인터넷에 배포된 것은 아닙니다.",
      },
    ],
    steps: [
      {
        id: "dev",
        title: "앱을 켜고 학습 화면 열기",
        where: "프로젝트 터미널 A와 브라우저",
        instruction:
          "DB가 켜진 상태에서 pnpm dev를 실행합니다. 이 명령은 계속 실행 중인 것이 정상입니다. 브라우저 주소창에 http://127.0.0.1:43117/learning/start를 입력하고, 왼쪽 ‘커리큘럼’ 메뉴에서 Week 1의 첫 학습 페이지를 엽니다. 이미 Life OS 서버가 켜져 있으면 새로 실행하지 말고 그 주소를 사용하세요. 검사용으로는 같은 Life OS 루트 폴더에 터미널 B를 새로 열고 첫 수업의 폴더 블록으로 위치를 확인합니다. A는 실행 중인 서버 창이므로 검사 명령을 입력하지 않습니다. B에서 Git 임시 폴더나 learning/을 사용하지 않습니다.",
        command: inProjectRoot("pnpm dev"),
        expected:
          "터미널에 Ready가 나타나고 브라우저에 시작 준비와 Week 1 학습 본문이 표시됩니다. 페이지가 열리는지 직접 확인한 것이 이번 기본 작동 확인입니다.",
        recovery:
          "EADDRINUSE이면 43117 포트에 이미 Life OS가 실행 중인지 확인합니다. 로그인 화면으로 가면 .env.local의 AUTH_DEV_BYPASS 개발용 설정을 확인하고 내가 실행한 서버를 Ctrl+C로 종료한 뒤 다시 켭니다. DB 오류면 앞 단계의 healthy와 마이그레이션 결과를 확인합니다.",
      },
      {
        id: "content",
        title: "학습 콘텐츠 검사하기",
        where: "프로젝트 터미널 B",
        instruction:
          "learning:validate는 learning/의 레슨 메타데이터, 연결된 레슨·과제와 콘텐츠 규칙을 검사합니다. pnpm 뒤의 이름은 Life OS package.json의 scripts에 등록된 이름과 정확히 같아야 합니다. 이 저장소에는 pnpm validate라는 명령이 없습니다.",
        command: inProjectRoot("pnpm learning:validate"),
        expected:
          "콘텐츠 검증 완료 메시지가 나오고 오류 없이 명령이 끝납니다. 사람이 설명을 이해했는지까지 자동으로 판단하는 검사는 아닙니다.",
        recovery:
          "명령을 찾지 못하면 learning:validate의 콜론을 포함한 철자와 Life OS 루트 폴더를 확인하세요. 특정 레슨 오류가 나오면 그 파일 이름과 첫 메시지를 기록합니다. 검사 성공을 만들려고 내용을 임의로 지우지 않습니다.",
      },
      {
        id: "lint",
        title: "코드의 흔한 실수 검사하기",
        where: "프로젝트 터미널 B",
        instruction:
          "pnpm lint는 ESLint라는 도구로 코드 규칙을 검사합니다. 성공하면 별다른 출력 없이 끝날 수도 있습니다. 오류가 있으면 파일 이름, 줄 번호, 규칙 이름을 읽습니다.",
        command: inProjectRoot("pnpm lint"),
        expected:
          "error와 warning 없이 명령이 정상 종료됩니다. 이 프로젝트는 --max-warnings=0으로 경고도 실패로 처리하므로 warning만 있어도 아직 통과가 아닙니다.",
        recovery:
          "처음 받은 코드에서 오류가 나면 그 파일과 첫 error를 기록해 도움을 요청하세요. 아직 배우지 않은 코드를 무작정 수정하거나 규칙을 끄지 않아도 됩니다. 이때 준비 완료로 체크하지 않고 해당 단계에서 멈춥니다.",
      },
      {
        id: "typecheck",
        title: "값의 종류가 맞는지 검사하기",
        where: "프로젝트 터미널 B",
        instruction:
          "pnpm typecheck는 TypeScript의 tsc --noEmit을 실행합니다. --noEmit은 검사만 하고 JavaScript 파일을 새로 만들지 않는 옵션입니다. 지금은 문법을 전부 이해하기보다 어느 파일에서 어떤 종류가 충돌했는지 읽어 봅니다.",
        command: inProjectRoot("pnpm typecheck"),
        expected:
          "TS로 시작하는 오류 번호 없이 끝납니다. 성공 메시지가 따로 없을 수 있습니다.",
        recovery:
          "Cannot find module이면 의존성 설치가 끝났는지 확인합니다. TS2322 등 코드 오류는 파일·줄·첫 오류를 메모합니다. 검사 통과를 위해 any를 덧붙이는 식으로 숨기지 않습니다.",
      },
      {
        id: "test",
        title: "입력과 예상 결과를 자동으로 비교하기",
        where: "프로젝트 터미널 B",
        instruction:
          "pnpm learning:test는 먼저 learning/의 TypeScript 검사를 하고, Vitest 단위 테스트(작은 함수), 컴포넌트 테스트(화면 조각)를 실행하고, 통과하면 학습용 Node 예제 검사(test:labs)를 이어 실행합니다. Vitest의 Test Files·Tests 요약과 Node의 tests·pass·fail·skipped 요약을 각각 읽습니다. 이 명령에는 Life OS DB 통합 테스트와 브라우저 검사가 포함되지 않습니다. DATABASE_URL을 설정해도 검사 범위가 늘어나지 않습니다. Week 0에서는 실행한 범위를 읽는 것이 목표이고 DB·브라우저 자동 검증은 Week 11에서 확장합니다.",
        command: inProjectRoot("pnpm learning:test"),
        expected:
          "실행된 테스트가 passed이며 failed가 없습니다. skipped가 있다면 건너뛴 검사도 함께 기록합니다. 이 명령의 통과를 ‘DB·브라우저 검사까지 전부 통과’라고 적지 않습니다.",
        recovery:
          "FAIL 아래의 Expected(기대한 값)와 Received(실제 값)를 한 쌍 기록합니다. DB·브라우저 검사는 Week 11에서 별도 명령과 전용 테스트 DB를 준비해 실행합니다. 배우지 않은 테스트를 삭제해 초록색으로 만들지 않습니다.",
      },
      {
        id: "build",
        title: "배포용 결과물을 만들 수 있는지 확인하기",
        where: "프로젝트 터미널 B",
        instruction:
          "앞 단계의 pnpm learning:validate로 교육 콘텐츠를 먼저 확인한 뒤 pnpm build는 Life OS Next.js 앱의 배포용 빌드를 실행합니다. 잠시 시간이 걸립니다. 개발 서버는 그대로 두어도 됩니다. 지금은 pnpm start나 실제 배포까지 진행할 필요가 없습니다.",
        command: inProjectRoot("pnpm build"),
        expected:
          "빌드 오류 없이 페이지·경로 목록이 표시되고 종료됩니다. 메모에 성공 여부를 남깁니다.",
        recovery:
          "Build failed가 나오면 그 위쪽의 첫 오류를 찾습니다. 환경변수 누락과 코드 오류를 구분하고, 필요한 값은 견본과 비교하세요. 문제가 해결된 검사만 다시 실행합니다. 성공 여부가 애매하면 명령 직후 echo $?를 입력해 0(정상 종료)인지 확인할 수 있습니다.",
      },
    ],
    evidence:
      "개인 메모에 ‘시작 화면/Week 1 본문 열림, 콘텐츠 검사/린트/타입 검사/테스트/빌드 결과’를 한 줄씩 적습니다. 테스트에서 skipped가 있었다면 그 사실도 적습니다. 이것이 이 페이지에서 말하던 ‘품질 명령을 실행했다’의 구체적인 뜻입니다.",
    resources: [
      {
        title: "pnpm · scripts 실행",
        url: "https://pnpm.io/cli/run",
        reading:
          "package.json의 scripts 이름을 실행하는 방법을 확인하고, 이 프로젝트 package.json의 lint·typecheck·test·build와 비교합니다.",
      },
    ],
  },
  {
    id: "requirements",
    title: "‘무엇을 만들지’를 작은 작업으로 나누기",
    duration: "15~20분",
    goal: "‘학습 메모를 저장하고 싶다’는 한 문장을 누가, 어떤 순서로 쓰고, 무엇을 만들고, 어떻게 확인할지 적어 봅니다. 이번에는 코드 구현까지 요구하지 않습니다.",
    concepts: [
      {
        term: "요구사항과 구현 단위",
        meaning:
          "요구사항은 사용자가 원하는 일입니다. 구현 단위는 그 일을 만들기 위한 작은 작업입니다. ‘요구사항을 구현 단위로 바꾸기’는 미리 갖춰야 할 능력치가 아니라 여기서 예제를 보고 연습할 방법입니다.",
      },
      {
        term: "사용자 흐름",
        meaning:
          "사용자가 시작부터 결과까지 거치는 행동 순서입니다. 예: 레슨 열기 → 메모 입력 → 저장 클릭 → 저장됨 안내 확인. 버튼이나 DB만 따로 나열하는 대신 한 번의 사용 과정을 이어 씁니다.",
      },
      {
        term: "완료 조건과 검증 증거",
        meaning:
          "완료 조건은 ‘어떤 결과면 만들었다고 할 것인가’이고, 검증 증거는 ‘그 결과를 실제로 확인한 기록’입니다. 예: 조건은 새로고침해도 메모가 남음, 증거는 저장 전·새로고침 후 메모가 같은지 관찰한 기록입니다. 계획 단계인 오늘은 확인 방법을 쓰고, 실행하지 않은 결과는 쓰지 않습니다.",
      },
      {
        term: "항상 지킬 규칙(불변식)",
        meaning:
          "상황이 달라도 깨지면 안 되는 약속입니다. 예: 남의 메모는 수정할 수 없음. 인증(누구인가), 인가(바꿀 권한이 있는가), 중복 요청 처리는 이후 Week 8·10에서 구현합니다. 오늘은 빈 메모 처리처럼 이해 가능한 규칙 하나부터 적습니다.",
      },
    ],
    steps: [
      {
        id: "worked-example",
        title: "완성 예시를 먼저 읽기",
        where: "개인 메모 앱 또는 편집기의 새 텍스트 파일",
        instruction:
          "아래는 설계 연습용 가상 기능입니다. 현재 서비스에 이 메모 저장 버튼이 있다고 가정하고 찾을 필요는 없습니다. ‘작업’은 만들 부분이고 ‘확인 방법’은 만든 뒤 시험할 행동입니다. 서로 어떤 조건을 확인하는지 짝을 지어 보세요.",
        language: "text",
        command:
          "요구사항: 학습 중 떠오른 메모를 저장하고 나중에 다시 보고 싶다.\n사용자: 레슨을 공부하는 나.\n흐름: 레슨 열기 → 메모 입력 → 저장 클릭 → 저장됨 안내 → 새로고침.\n작업 1: 메모 입력 칸과 저장 버튼을 만든다.\n작업 2: 서버에서 입력을 검사하고 메모를 DB에 저장한다.\n작업 3: 레슨을 다시 열 때 저장된 메모를 불러와 보여 준다.\n완료 조건 A: ‘HTTP 복습’을 저장하고 새로고침해도 같은 문장이 보인다.\n확인 방법 A: 해당 문장을 입력·저장·새로고침한 뒤 화면의 값을 비교한다.\n완료 조건 B: 공백만 저장하면 ‘메모를 입력하세요’가 나온다.\n확인 방법 B: 공백 세 칸을 넣고 저장해 안내를 확인한다.\n항상 지킬 규칙: 빈 메모는 저장하지 않는다.\n현재 상태: 설계 예시만 작성. 실제 구현과 검증은 아직 하지 않음.",
        expected:
          "입력 화면 만들기, 저장 처리, 다시 불러오기가 각각 다른 작업이라는 것을 구분합니다. ‘저장한다’ 한 단어에서 빠졌던 새로고침·빈 입력의 결과도 설명할 수 있습니다.",
        recovery:
          "작업과 완료 조건이 헷갈리면 ‘무엇을 만들까?’와 ‘써 봤을 때 무엇이 보여야 할까?’로 질문을 바꿔 보세요. 서버·DB 코드를 지금 작성할 필요는 없습니다.",
      },
      {
        id: "worksheet",
        title: "‘학습 목표 한 줄 저장’으로 바꿔 직접 써 보기",
        where:
          "내가 저장할 수 있는 개인 메모나 새 텍스트 파일 — 터미널 명령이 아닙니다",
        instruction:
          "이번 요구사항은 ‘오늘의 학습 목표 한 줄을 저장하고 다시 보고 싶다’입니다. 아래 틀을 복사해 빈칸을 채워 저장합니다. 사용자와 흐름 각 1개, 작은 작업 3개, 정상 입력과 빈 입력의 완료 조건·확인 방법을 적습니다. 예시의 메모를 목표로만 치환해도 첫 연습으로 충분합니다. 이 페이지에서 메모 파일을 자동 저장하거나 제출하지는 않습니다.",
        language: "text",
        command:
          "요구사항: 오늘의 학습 목표 한 줄을 저장하고 다시 보고 싶다.\n사용자와 사용 상황: [누가 언제 쓰는가]\n흐름: [어느 화면] → [입력] → [버튼] → [보이는 결과]\n작업 1 — 입력 화면: [...]\n작업 2 — 검사와 저장: [...]\n작업 3 — 다시 불러오기: [...]\n정상 입력의 완료 조건: [...]\n그 조건을 확인할 행동과 비교할 값: [...]\n빈 입력의 완료 조건: [...]\n그 조건을 확인할 행동과 비교할 값: [...]\n항상 지킬 규칙 한 가지: [...]\n현재 상태: 계획 작성. 구현과 실제 검증은 아직 하지 않음.",
        expected:
          "빈칸 없이 저장된 계획 한 장이 남습니다. 예를 들어 ‘HTTP 20분 복습’을 저장한 뒤 새로고침해 같은 목표가 보이는지 확인하겠다는 구체적인 문장이 있습니다.",
        recovery:
          "‘정상 동작한다’만 썼다면 입력값·내가 누를 버튼·예상 화면을 하나씩 덧붙입니다. 권한·동시성 같은 낯선 주제를 억지로 추가하지 말고 정상/빈 입력 두 경우부터 완성합니다.",
      },
    ],
    evidence:
      "내가 쓴 계획에서 사용자, 흐름, 세 작업, 두 완료 조건과 각각의 확인 방법을 가리킬 수 있으면 이번 연습을 마친 것입니다. 코드 완성이나 실무 역량 인증을 뜻하지 않습니다.",
    resources: [],
  },
];

export const onboardingChecks = [
  {
    name: "runtime",
    label: "1·4단계: 도구를 준비하고 화면과 검사 결과를 확인했다.",
    lessonIds: ["environment", "quality"],
    evidence:
      "버전·설치 결과, 화면 열림, 콘텐츠/린트/타입/테스트/빌드 결과를 메모했습니다. 생략된 검사도 구분했습니다.",
  },
  {
    name: "git",
    label: "2단계: 연습 저장소에서 충돌을 만들고 해결했다.",
    lessonIds: ["git"],
    evidence:
      "note.txt는 title=resolved이며 git status가 working tree clean입니다.",
  },
  {
    name: "database",
    label: "3단계: DB의 표를 확인하고 임시 변경을 취소했다.",
    lessonIds: ["database"],
    evidence:
      "healthy, users 표, rolled_back=t를 확인했고 확정 전 취소와 적용 후 복구의 차이를 메모했습니다.",
  },
  {
    name: "requirements",
    label: "5단계: 학습 목표 기능의 작업과 확인 방법을 적었다.",
    lessonIds: ["requirements"],
    evidence:
      "흐름·세 작업·정상/빈 입력의 완료 조건과 확인 방법이 있는 계획을 저장했습니다. 코드 구현은 이 체크의 조건이 아닙니다.",
  },
] as const;
