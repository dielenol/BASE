# 명조 한국어 정적 도감

게임 관리실에서 사용하는 도감·육성 비용은 저장소에 포함된 JSON과 로컬 WebP입니다. 도감·이미지는 정적 파일이며 탭 전환·도감 검색·육성 계산에서 외부 API나 DB를 호출하지 않습니다. 페이지 진입 시 기존 사용자 빌드를 한 번 조회하고, 이후 조회·저장은 명시적으로 버튼을 눌렀을 때만 기존 게임 기록 API를 사용합니다. 자동 동기화·주기 조회·백그라운드 재시도를 추가하지 않습니다. 저장 전 입력은 사용자별 sessionStorage에 임시 보관하며 DB 오류 시 복구하거나 JSON 파일로 내려받을 수 있습니다. 앱 공통 인증·탐색 영역은 기존 DB 접근을 유지하므로 전체 앱의 오프라인 동작을 보장하지 않습니다.

## 원본과 범위

- 데이터: [Arikatsu/WutheringWaves_Data](https://github.com/Arikatsu/WutheringWaves_Data/tree/9218d612ad815e398e064e577e42aaf878899968), SHA `9218d612ad815e398e064e577e42aaf878899968`. README 기준 Global Release 3.7.0 / resource 3.7.8. 실제 커밋 시각은 `2026-09-29T20:35:07Z`입니다.
- 그림: [555me/Wuthering-Waves-GameAssets](https://github.com/555me/Wuthering-Waves-GameAssets/tree/a59e6fccfd7e04bc6470315737941609bc7b4acf), SHA `a59e6fccfd7e04bc6470315737941609bc7b4acf`. CN resource 3.7.12의 그림 경로를 글로벌 데이터와 대응시킵니다.
- 한국어 이름·설명: `Textmaps/ko/multi_text/MultiText.json`의 ID/Content 조인입니다. 텍스트 키를 이름으로 노출하거나 임의 번역하지 않습니다.
- 데이터·그림 저작권은 KURO GAMES 및 해당 권리자에게 있습니다. 공개 커뮤니티 미러의 접근 가능성은 재배포 라이선스를 의미하지 않습니다.

| 범위 | 개수 | 선택 규칙 |
| --- | ---: | --- |
| 공명자 | 64 | `roleinfo`: `RoleType=1`, `IsTrial=false`. `IsShow`는 양양 등 일반 캐릭터도 false이므로 필터에 사용하지 않습니다. 방랑자는 성별·속성별 ID를 보존합니다. |
| 무기 | 124 | `weaponconf`: `IsShow=true`, 1~5성 전부 |
| 에코 | 229 | `phantomitem`: 장착용 `PhantomType=1` 중 5성; 이름 텍스트 키+아이콘이 같으면 등급/중복 항목을 합치고 소나타 ID를 합칩니다. 모든 장착용 외형은 5성 항목이 있어 하위 등급 전용 외형 누락은 없습니다. 이상 외형은 다른 아이콘으로 유지합니다. 모드 전용 소환 `PhantomType=2`는 제외합니다. |
| 소나타 | 37 | `phantomfettergroup` 전체, `FetterMap`의 Key=필요 개수·Value=효과 ID로 `phantomfetter` 조인 |
| 육성 재료 | 148 | 모든 공명자·무기 돌파/스킬/잠금 특성 비용이 참조하는 `iteminfo` 항목, 크레딧 포함 |
| 로컬 아이콘 | 602 | 위 모든 항목의 아이콘. 그림 없는 항목이나 원격 fallback/placeholder는 허용하지 않습니다. |

클라이언트 파일은 출시되지 않은 내용을 포함할 수 있습니다. 이 범위는 실제 서버의 현재 획득 가능성이나 실시간 이벤트 풀을 보장하지 않습니다. snapshot의 `fetchedAt`은 수집 시각이고 `sourceUpdatedAt`은 원본 커밋 시각입니다.

## 비용 해석

- `ascensions`는 **도착 phase** 기준입니다. phase 0은 기본 상태이고 비용이 없습니다. 캐릭터 `rolebreach`는 원래 이 방식입니다. 무기 `weaponbreach`의 Consume/GoldConsume은 해당 행의 상한을 벗어날 때 쓰는 비용이므로, 다음 phase에 옮겨 저장합니다. 예를 들어 가을의 무늬의 20→40 돌파 비용은 원본 Level 0의 `41100011×5 + 크레딧 8,000`입니다.
- 1·2성 무기는 원본 기준 70레벨까지만 phase가 있습니다. 임의로 90레벨 비용을 생성하지 않습니다.
- `skills[].levelCosts[0]`은 **1→2** 비용, 마지막은 9→10 비용입니다. 일부 공명자는 분기 스킬로 5개보다 많은 성장 스킬을 가집니다.
- `nodeCosts`는 `skilltree`의 NodeType 3/4 중 `Condition`이 비어 있지 않은 잠금 고유 스킬·스탯 노드입니다(각 10개). 기본 스킬·변주·조화도 파괴 노드에도 사용하지 않는 Consume 값이 들어 있으므로 이것을 독립 구매 노드로 합산하지 않습니다.
- COST는 `phantomrarity.Rare → Cost`를 조인합니다. 에코의 Rarity는 별 등급이 아닙니다.
- 무기 설명의 `{n}`은 공명 1단계 파라미터로 치환합니다. 동적 스킬 수치는 현재 게임 레벨에 따라 달라질 수 있습니다.
- 레벨 경험치·레벨업 크레딧·에코 강화·무기 공명·주간 제한·할인은 계산 범위에 없습니다. 경험치 표의 레벨 인덱스는 캐릭터와 무기 사이에 다르고 크레딧은 해당 표에 없으므로 비율을 추정하지 않습니다.

## 수동 갱신과 검증

```sh
pnpm exec tsx scripts/sync-wuthering-waves-data.ts
pnpm exec vitest run src/modules/wuthering-waves/catalog.test.ts
```

반복 실행 시 공개 원본 JSON을 임시 경로에 캐시하려면 `--source-cache=/tmp/life-os-wuwa-source`를 붙일 수 있습니다. 고정 SHA를 바꾸면 기존 캐시를 비우거나 새 경로를 사용해야 합니다. API key나 게임 계정은 필요하지 않습니다. 정기 작업·서비스·DB 테이블을 만들지 않습니다.

이미지 요청은 동시 6개, 요청당 90초 제한과 최대 3회 시도입니다. 원본 `/Game/Aki/UI/.../Asset.Asset`을 미러 `UI/.../Asset.png`로 변환하고 긴 변을 최대 192px WebP로 압축합니다. 이전 manifest의 원본 URL·SHA-256이 모두 일치하는 로컬 파일만 재사용합니다. 각 파일을 실제 픽셀로 decode한 뒤 크기·SHA-256·고정 원본 URL을 `images.manifest`에 기록합니다. 모든 아이콘이 성공한 뒤에만 catalog JSON을 발행합니다. 실패하면 완전한 새 snapshot을 발행하지 않습니다.

테스트는 목록 수·ID 중복·한국어 이름·모든 비용의 재료 참조·소나타 참조·상한/phase·스킬 업그레이드 인덱스·무기 비용 이동을 확인합니다. 602개 전체 아이콘에 대해 로컬 파일 존재, RIFF/WEBP signature, SHA-256, 실제 decode 크기, 고정 원본 SHA, 목록과 manifest의 양방향 일치를 확인합니다.
