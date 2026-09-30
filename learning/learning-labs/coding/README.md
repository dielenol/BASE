# 코딩 테스트 공통 실행 규약

각 단원 폴더에는 `reference.ts`(읽고 비교할 검증 완료 풀이), `reference.test.ts`(먼저 통과를 확인할 테스트), `solution.ts`(직접 채울 빈 풀이), `solution.practice.ts`(내 풀이 검증)가 있습니다.

**학습 패키지 루트**(`life-os/learning`)에서 다음을 실행합니다. Life OS 루트(`life-os`)에 있다면 먼저 `cd learning`으로 이동하세요. `pwd`의 마지막 폴더가 `learning`이고 `ls package.json vitest.practice.config.ts learning-labs/coding`에 파일들이 표시되어야 합니다. Git 연습용 임시 폴더에 있다면 편집기에서 Life OS 폴더의 새 터미널을 연 뒤 이동합니다.

```bash
pnpm exec vitest run learning-labs/coding/01-complexity/reference.test.ts
pnpm exec vitest run --config vitest.practice.config.ts learning-labs/coding/01-complexity/solution.practice.ts
```

첫 명령은 정상 기준이 통과하는지 확인합니다. 두 번째 명령은 `solution.ts`의 TODO가 남아 있으면 실패하는 것이 정상입니다. 빈 풀이를 구현한 뒤 같은 명령을 다시 실행해 통과 출력, 경계 입력, 실행 시간을 풀이 증거에 기록합니다. `reference.ts`를 제출물로 복사하지 말고 막힌 지점의 입력·불변식·테스트를 비교하는 용도로만 사용합니다.
