# System design failure-test lab

`capacity.mjs`는 측정기가 아니라 가정 계산기다. 기본값은 average `2.3148 QPS`, peak `23.1481 QPS`, storage `8.5831 GiB`를 계산한다. `server.mjs`는 loopback catalog dependency를 만들고 GET에만 60ms timeout, 최대 한 번 retry, 60초 stale cache를 적용한다. cold/expired cache는 503을 반환한다.

```sh
node --test server.test.mjs
node capacity.mjs
node server.mjs
```

마지막 명령의 `TARGET` JSON을 다른 terminal에서 사용한다.

```sh
TARGET="http://127.0.0.1:<port>/catalog" REQUESTS=40 CONCURRENCY=8 node load-test.mjs
TARGET="http://127.0.0.1:<port>/catalog" REQUESTS=40 CONCURRENCY=8 FAIL_MODE=dependency node load-test.mjs
TARGET="http://127.0.0.1:<port>/catalog" REQUESTS=4 CONCURRENCY=2 FAIL_MODE=slow node load-test.mjs
```

정상은 live 200, dependency cold cache는 503, slow는 timeout·한 번 retry 뒤 503이다. p50/p95/QPS는 현재 기기의 관찰값이고 capacity 수치는 가정의 계산값이다. 외부 target, DB, production cache/queue는 이 lab 범위가 아니다.
