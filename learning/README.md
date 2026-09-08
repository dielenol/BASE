# Life OS Learning

이 디렉터리는 Life OS의 `/learning` 화면이 사용하는 AX Learning OS 콘텐츠, 실습과 검증을 한곳에 보관합니다. Life OS 저장소를 연 뒤 아래 두 방식 중 하나만 사용합니다.

```sh
# Life OS 루트에서 실행
pnpm --dir learning validate:content
pnpm --dir learning test

# 또는 학습 패키지로 이동한 뒤 실행
cd learning
pnpm validate:content
pnpm test
```

`validate:content`는 32개 레슨, 10개 코딩 테스트 단원, 5개 커리어 단원, 14개 하드웨어 단원과 전체 워크숍의 메타데이터·연결을 검사합니다. `test`는 교육 코드의 단위·컴포넌트 검사 뒤 기본 Node 랩 검사를 실행합니다. 브라우저 랩은 `pnpm test:labs:browser`, 빈 코딩 풀이 사본은 `pnpm test:practice`로 별도로 실행합니다.

앱 자체는 Life OS 루트에서 실행합니다.

```sh
pnpm dev
# http://127.0.0.1:43117/learning/start
```

Life OS의 `docker-compose.yml`과 `pnpm db:migrate`는 서비스 DB를 준비합니다. `learning/docker-compose.yml`은 기존 학습용 스키마를 읽는 별도 랩에만 사용합니다. 두 Compose 프로젝트의 DB·포트·데이터를 섞거나, 학습 랩 때문에 Life OS 데이터를 초기화하지 마세요.

독립 랩은 `learning-labs/` 안의 README와 워크숍이 지정한 시작 폴더에서 수행합니다. 워크숍이 ‘학습 패키지 루트’라고 하면 `life-os/learning`을 뜻합니다. 랩의 `docker compose -p ...` 명령은 해당 랩 디렉터리에서만 실행합니다.
