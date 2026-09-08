# OS runtime-network lab

`compare.mjs`는 child process server에 동일한 60,000,000회 checksum 작업을 blocking과 worker로 요청하고, 다른 process client가 health 지연을 잰다. checksum과 PID는 같고 blocking threadId는 0, worker threadId는 0보다 커야 한다. 시간은 기기마다 다르다.

```sh
node --test runtime.test.mjs
node compare.mjs
node network-timing.mjs
```

`network-timing.mjs`는 고정 `https://example.com/`만 관찰하며 DNS/TCP/TLS/headers/body 단계를 출력한다. 실제 network 오류나 숫자는 local runtime test와 구분한다.

직접 process를 관찰하려면 `PORT=4031 node runtime-observer.mjs`를 실행하고 출력 PID로 `ps`, `lsof`(macOS) 또는 `ss`(Linux)를 사용한다. `/blocking`은 event loop를 멈추고 `/worker`는 계산만 다른 thread로 옮긴다. 이 결과는 production scheduler, CDN, private DNS, memory leak을 증명하지 않는다.
