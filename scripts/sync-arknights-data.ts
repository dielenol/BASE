/** Refresh the checked-in KR snapshot and compressed game icons.
 * Run: pnpm exec tsx scripts/sync-arknights-data.ts
 * Sources are resolved to immutable Git revisions before any table/image is fetched.
 * No account credentials, CG, voices, or game account APIs are used.
 */
import { mkdir, readFile, writeFile, stat } from "node:fs/promises";
import path from "node:path";
import type { ArknightsCatalog, ArknightsCost, ArknightsOperator, ArknightsStage } from "../src/modules/arknights/catalog-types";

type CostList = { id: string; count: number }[];
interface RawCharacter {
  name: string; appellation: string; isNotObtainable: boolean; rarity: string;
  profession: ArknightsOperator["profession"]; position: ArknightsOperator["position"]; tagList: string[];
  phases: { maxLevel: number; evolveCost: CostList | null }[];
  allSkillLvlup: { lvlUpCost: CostList | null }[];
  skills: { skillId: string | null; levelUpCostCond: { levelUpCost: CostList | null }[] }[];
}
interface RawItem { itemId: string; name: string; rarity: string; itemType: string; sortId: number }
interface RawModule { uniEquipName: string; typeIcon: string; itemCost: Record<string, CostList> | null; unlockLevel: number }
interface RawPenguinStage {
  stageId: string; zoneId: string; code: string; apCost: number; stageType: string;
  existence: { KR?: { exist: boolean; openTime?: number; closeTime?: number } };
}
interface MatrixEntry { stageId: string; itemId: string; quantity: number; times: number; start: number; end: number | null }
interface Commit { sha: string; commit: { committer: { date: string } } }
const root = process.cwd();
const sourceCache = process.argv.find((arg) => arg.startsWith("--source-cache="))?.slice("--source-cache=".length);
const skipImages = process.argv.includes("--skip-images");
const fetchedAt = new Date().toISOString();
const gameRepo = "ArknightsAssets/ArknightsGamedata";
const toolboxRepo = "arkntools/arknights-toolbox-data";
async function json<T>(url: string, cacheName: string): Promise<T> {
  if (sourceCache) return JSON.parse(await readFile(path.join(sourceCache, `${cacheName}.json`), "utf8")) as T;
  const response = await fetch(url, { signal: AbortSignal.timeout(90_000) });
  if (!response.ok) throw new Error(`${response.status}: ${url}`);
  return response.json() as Promise<T>;
}
async function commit(repo: string, cacheName: string) {
  if (sourceCache) return json<Commit>("", `${cacheName}-commit`);
  const results = await json<Commit[]>(`https://api.github.com/repos/${repo}/commits?per_page=1`, "");
  if (!results[0]?.sha) throw new Error(`Missing revision for ${repo}`);
  return results[0];
}
const [gameCommit, toolboxCommit] = await Promise.all([commit(gameRepo, "gamedata"), commit(toolboxRepo, "toolbox")]);
const gameBase = `https://raw.githubusercontent.com/${gameRepo}/${gameCommit.sha}/kr/gamedata/excel`;
const toolboxBase = `https://raw.githubusercontent.com/${toolboxRepo}/${toolboxCommit.sha}`;
const game = <T>(name: string, cacheName = `kr-${name}`) => json<T>(`${gameBase}/${name}.json`, cacheName);
const toolbox = <T>(name: string) => json<T>(`${toolboxBase}/${name}.json`, name);
const [characters, patches, skillTable, itemTable, constants, modules, building, gacha, activity, toolboxCharacters] = await Promise.all([
  game<Record<string, RawCharacter>>("character_table", "kr-characters"),
  game<{ patchChars: Record<string, RawCharacter>; patchDetailInfoList: Record<string, { infoParam: string }> }>("char_patch_table"),
  game<Record<string, { levels: { name: string }[] }>>("skill_table"),
  game<{ items: Record<string, RawItem>; expItems: Record<string, { gainExp: number }> }>("item_table"),
  game<{ maxLevel: number[][]; characterExpMap: number[][]; characterUpgradeCostMap: number[][]; evolveGoldCost: number[][] }>("gamedata_const"),
  game<{ charEquip: Record<string, string[]>; equipDict: Record<string, RawModule> }>("uniequip_table"),
  game<{ workshopFormulas: Record<string, { itemId: string; count: number; formulaType: string; goldCost: number; costs: CostList }>;
    manufactFormulas: Record<string, { itemId: string; count: number; formulaType: string; costs: CostList }> }>("building_data"),
  game<{ recruitDetail: string; gachaTags: { tagId: number; tagName: string }[] }>("gacha_table"),
  game<{ basicInfo: Record<string, { id: string; name: string; hasStage: boolean; startTime: number; endTime: number }> }>("activity_table"),
  toolbox<Record<string, { appellation: string }>>("assets/data/character"),
]);
const asCost = (costs: CostList | null | undefined): ArknightsCost => Object.fromEntries(Object.values(costs ?? {}).map(({ id, count }) => [id, count]));
const rarity = (value: string) => Number(value.replace("TIER_", ""));
const professionTag: Record<ArknightsOperator["profession"], string> = {
  WARRIOR: "1", SNIPER: "2", TANK: "3", MEDIC: "4", SUPPORT: "5", CASTER: "6", SPECIAL: "7", PIONEER: "8",
};
const tags = gacha.gachaTags.filter(({ tagId }) => tagId < 1000).map(({ tagId, tagName }) => ({ id: String(tagId), name: tagName }));
const tagByName = new Map(tags.map(({ id, name }) => [name, id]));
const recruitNames = new Set(gacha.recruitDetail.split("※출현 가능한 모든 오퍼레이터※")[1]?.replace(/<[^>]*>/g, "").split(/[\n/]/).map((name) => name.trim()).filter(Boolean));
if (recruitNames.size < 100) throw new Error("KR recruitment pool could not be parsed; upstream format changed");
const operators: ArknightsOperator[] = Object.entries({ ...characters, ...patches.patchChars })
  .filter(([id, character]) => id.startsWith("char_") && !character.isNotObtainable)
  .map(([id, character]) => {
    const shortId = id.replace(/^char_/, "");
    const stars = rarity(character.rarity);
    const operatorTags = [professionTag[character.profession], character.position === "MELEE" ? "9" : "10",
      ...character.tagList.map((name) => tagByName.get(name)).filter((tag): tag is string => Boolean(tag))];
    if (stars === 6) operatorTags.push("11");
    if (stars === 5) operatorTags.push("14");
    const patch = patches.patchDetailInfoList[id];
    return {
      id, name: patch ? `${character.name} (${patch.infoParam})` : character.name,
      englishName: toolboxCharacters[shortId]?.appellation ?? character.appellation,
      rarity: stars, profession: character.profession, position: character.position,
      tags: [...new Set(operatorTags)], recruitable: !patch && recruitNames.has(character.name),
      avatar: `/images/arknights/operators/${id}.png`,
      phases: character.phases.map((phase, index) => ({
        maxLevel: phase.maxLevel,
        promotionCost: index === 0 ? {} : { ...asCost(phase.evolveCost), "4001": constants.evolveGoldCost[stars - 1][index - 1] },
      })),
      skillCosts: Object.values(character.allSkillLvlup).map(({ lvlUpCost }) => asCost(lvlUpCost)),
      skills: Object.values(character.skills).filter((skill) => skill.skillId).map((skill) => ({
        id: skill.skillId!, name: skillTable[skill.skillId!]?.levels[0]?.name ?? skill.skillId!,
        masteryCosts: Object.values(skill.levelUpCostCond).map(({ levelUpCost }) => asCost(levelUpCost)),
      })),
      modules: (modules.charEquip[id] ?? []).flatMap((moduleId) => {
        const equipment = modules.equipDict[moduleId];
        return equipment?.itemCost ? [{ id: moduleId, name: equipment.uniEquipName, type: equipment.typeIcon,
          costs: Object.entries(equipment.itemCost).sort(([a], [b]) => Number(a) - Number(b)).map(([, cost]) => asCost(cost)), unlockLevel: equipment.unlockLevel }] : [];
      }),
    };
  }).sort((a, b) => b.rarity - a.rarity || a.name.localeCompare(b.name, "ko"));
// Only progression resources, EXP records and LMD; no furniture/event currencies or irrelevant assets.
const relevantItemIds = new Set(["4001", "2001", "2002", "2003", "2004"]);
for (const operator of operators) {
  const costs = [...operator.phases.map((p) => p.promotionCost), ...operator.skillCosts,
    ...operator.skills.flatMap((s) => s.masteryCosts), ...operator.modules.flatMap((m) => m.costs)];
  for (const cost of costs) for (const id of Object.keys(cost)) relevantItemIds.add(id);
}
const recipes = new Map<string, { cost: ArknightsCost; lmd: number }>();
for (const formula of Object.values(building.workshopFormulas)) {
  if (formula.formulaType === "F_EVOLVE" && formula.count === 1) recipes.set(formula.itemId, { cost: asCost(formula.costs), lmd: formula.goldCost });
}
for (const formula of Object.values(building.manufactFormulas)) {
  if (formula.formulaType === "F_ASC" && formula.count === 1 && Array.isArray(formula.costs)) recipes.set(formula.itemId, { cost: asCost(formula.costs), lmd: 0 });
}
// Recursively include lower-grade recipe inputs.
for (const id of relevantItemIds) for (const input of Object.keys(recipes.get(id)?.cost ?? {})) relevantItemIds.add(input);
const items = [...relevantItemIds].map((id) => {
  const item = itemTable.items[id];
  if (!item) throw new Error(`Missing KR item ${id}`);
  const recipe = recipes.get(id);
  return { id, name: item.name, rarity: rarity(item.rarity), type: item.itemType,
    icon: `/images/arknights/items/${id}.png`, ...(recipe ? { recipe: recipe.cost, recipeLmd: recipe.lmd } : {}),
    ...(itemTable.expItems[id] ? { experience: itemTable.expItems[id].gainExp } : {}) };
}).sort((a, b) => itemTable.items[a.id].sortId - itemTable.items[b.id].sortId);
const [matrix, penguinStages] = await Promise.all([
  json<{ matrix: MatrixEntry[] }>("https://penguin-stats.io/PenguinStats/api/v2/result/matrix?server=KR", "matrix"),
  json<RawPenguinStage[]>("https://penguin-stats.io/PenguinStats/api/v2/stages?server=KR", "penguin-stages"),
]);
const now = Date.parse(fetchedAt);
const dropsByStage = new Map<string, MatrixEntry[]>();
for (const entry of matrix.matrix) {
  if (!relevantItemIds.has(entry.itemId) || entry.times <= 0 || entry.quantity <= 0 || (entry.end !== null && entry.end < now)) continue;
  const list = dropsByStage.get(entry.stageId) ?? [];
  list.push(entry); dropsByStage.set(entry.stageId, list);
}
const date = (timestamp: number | undefined) => timestamp ? new Date(timestamp).toISOString() : null;
const stages: ArknightsStage[] = penguinStages.filter((stage) => {
  const existence = stage.existence.KR;
  return existence?.exist && stage.apCost > 0 && dropsByStage.has(stage.stageId)
    && (!existence.closeTime || existence.closeTime > now) && (!existence.openTime || existence.openTime <= now);
}).map((stage) => ({
  id: stage.stageId, code: stage.code, zone: stage.zoneId, apCost: stage.apCost, stageType: stage.stageType,
  availability: stage.existence.KR?.closeTime ? "scheduled" : "permanent",
  startAt: date(stage.existence.KR?.openTime), endAt: date(stage.existence.KR?.closeTime),
  drops: (dropsByStage.get(stage.stageId) ?? []).map(({ itemId, quantity, times, start, end }) => ({ itemId, quantity, times, start, end })),
}));
const catalog: ArknightsCatalog = {
  schemaVersion: 1, server: "KR", fetchedAt, sourceUpdatedAt: gameCommit.commit.committer.date,
  sources: [
    { id: "game-data", url: `https://github.com/${gameRepo}/tree/${gameCommit.sha}/kr/gamedata/excel`, revision: gameCommit.sha,
      sourceUpdatedAt: gameCommit.commit.committer.date, license: "Game data © Hypergryph / Yostar; community mirror",
      note: "KR client snapshot: obtainable roster, skill/promotion/module costs including LMD, recipes, level curves and dated activities." },
    { id: "toolbox", url: `https://github.com/${toolboxRepo}/tree/${toolboxCommit.sha}`, revision: toolboxCommit.sha,
      sourceUpdatedAt: toolboxCommit.commit.committer.date, license: "MIT (code); game artwork © Hypergryph and affiliates",
      note: "Pre-compressed operator avatars and material icons. Game artwork is not relicensed under MIT." },
    { id: "penguin", url: "https://penguin-stats.io/PenguinStats/api/v2/result/matrix?server=KR", revision: "KR aggregate snapshot",
      sourceUpdatedAt: null, license: "Penguin Statistics contributors; API attribution",
      note: "Observed quantity/times, server KR. start/end indicate drop observation windows, not source update timestamps." },
  ], operators, items, recruitmentTags: tags,
  level: { maxLevel: constants.maxLevel, experience: constants.characterExpMap.map((phase) => phase.filter((n) => n >= 0)),
    lmd: constants.characterUpgradeCostMap.map((phase) => phase.filter((n) => n >= 0)),
    promotionLmd: constants.evolveGoldCost.map((phase) => phase.filter((n) => n >= 0)) },
  farming: { server: "KR", fetchedAt, source: "Penguin Statistics KR aggregate", stages },
  activities: Object.values(activity.basicInfo).filter((event) => event.hasStage && event.endTime * 1000 >= now)
    .map((event) => ({ id: event.id, name: event.name, startAt: new Date(event.startTime * 1000).toISOString(), endAt: new Date(event.endTime * 1000).toISOString() })),
  limitations: [
    "한국 서버 클라이언트의 고정 스냅샷입니다. 수집일과 원본 저장소 갱신일은 다르며 실시간 모집·이벤트·미래 일정이 아닙니다.",
    "예정 이벤트 파밍 데이터가 없습니다. 기다리기 모드는 새 예정 데이터가 있을 때만 차이가 납니다.",
    "파밍은 한국 서버 Penguin Statistics 관측치 기반의 단일 재료 기대값입니다. 표본 오차·복수 재료 최적화·주간 요일 개방·사용자의 스테이지 해금을 반영하지 않습니다.",
    "모듈 비용은 용문폐를 포함하지만 신뢰도·임무 등 해금 조건은 별도로 게임에서 확인해야 합니다.",
    "제조법은 고정 재료와 용문폐만 반영합니다. 부산물·가공소 컨디션·제조 시간·칩 교환·구매증명서 교환은 포함하지 않습니다.",
    "아미야의 직군별 형태는 독립 식별자로 표시됩니다. 레벨·정예화·공통 스킬 목표를 형태 간 중복 등록하면 비용이 중복될 수 있습니다.",
  ],
};
const dataDir = path.join(root, "src/modules/arknights/data");
await mkdir(dataDir, { recursive: true });
if (!skipImages) {
  let previousImageRevision: string | undefined;
  try {
    const previous = JSON.parse(await readFile(path.join(dataDir, "catalog.json"), "utf8")) as ArknightsCatalog;
    previousImageRevision = previous.sources.find((source) => source.id === "toolbox")?.revision;
  } catch { /* A missing/invalid previous snapshot requires fresh artwork. */ }
  const images = [
    ...operators.map((operator) => ({ target: operator.avatar, source: `assets/img/avatar/${operator.id.replace(/^char_/, "")}.png` })),
    ...items.map((item) => ({ target: item.icon, source: `assets/img/item/${item.id}.png` })),
  ];
  // A small bounded pool avoids overwhelming the public mirror. Fail closed on missing artwork.
  let next = 0;
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (next < images.length) {
      const image = images[next++];
      const destination = path.join(root, "public", image.target);
      try { if (previousImageRevision === toolboxCommit.sha && (await stat(destination)).size > 0) continue; } catch { /* First sync. */ }
      const response = await fetch(`${toolboxBase}/${image.source}`, { signal: AbortSignal.timeout(60_000) });
      if (!response.ok) throw new Error(`Missing image ${image.source}: HTTP ${response.status}`);
      const buffer = new Uint8Array(await response.arrayBuffer());
      if (buffer[0] !== 137 || buffer[1] !== 80) throw new Error(`Invalid PNG ${image.source}`);
      await mkdir(path.dirname(destination), { recursive: true });
      await writeFile(destination, buffer);
    }
  }));
  const licenseResponse = await fetch(`${toolboxBase}/LICENSE`, { signal: AbortSignal.timeout(30_000) });
  if (!licenseResponse.ok) throw new Error(`Toolbox license unavailable: HTTP ${licenseResponse.status}`);
  await writeFile(path.join(root, "public/images/arknights/TOOLBOX-LICENSE.txt"), await licenseResponse.text());
  await writeFile(path.join(root, "public/images/arknights/ATTRIBUTION.txt"),
    `Arknights game images and text © Hypergryph and/or its affiliates. Local game artwork is used to illustrate this unofficial personal fan tool.\n` +
    `Compressed image source: https://github.com/${toolboxRepo}/tree/${toolboxCommit.sha}/assets/img\n` +
    `The Toolbox project's MIT license covers its code; game artwork retains the original rights holders. See TOOLBOX-LICENSE.txt.\n`);
}
// Publish metadata only after all required source tables and artwork succeeded.
await writeFile(path.join(dataDir, "catalog.json"), `${JSON.stringify(catalog)}\n`);
console.log(JSON.stringify({ operators: operators.length, items: items.length, modules: operators.reduce((sum, op) => sum + op.modules.length, 0),
  recruitable: operators.filter((op) => op.recruitable).length, stages: stages.length, activities: catalog.activities.length,
  fetchedAt, sourceUpdatedAt: catalog.sourceUpdatedAt, gameRevision: gameCommit.sha, toolboxRevision: toolboxCommit.sha }, null, 2));
