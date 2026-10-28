/** Refresh the immutable Korean 3.7 offline catalog and every referenced icon.
 * Run manually: pnpm exec tsx scripts/sync-wuthering-waves-data.ts [--source-cache=/tmp/wuwa]
 * No game accounts, database connections, background jobs, or runtime downloads.
 */
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { WuwaCatalog, WuwaCost, WuwaEcho } from "../src/modules/wuthering-waves/catalog-types";

const requireNext = createRequire(import.meta.resolve("next/package.json"));
const sharp = requireNext("sharp");
const DATA_REVISION = "9218d612ad815e398e064e577e42aaf878899968";
const ART_REVISION = "a59e6fccfd7e04bc6470315737941609bc7b4acf";
const DATA_REPO = "Arikatsu/WutheringWaves_Data";
const ART_REPO = "555me/Wuthering-Waves-GameAssets";
const root = process.cwd();
const sourceCache = process.argv.find((arg) => arg.startsWith("--source-cache="))?.slice("--source-cache=".length);
interface Pair { Key: number; Value: number }
interface Role { Id: number; QualityId: number; RoleType: number; IsTrial: boolean; Name: string; Introduction: string; ElementId: number; WeaponType: number; RoleHeadIconLarge: string; BreachId: number; SkillId: number; SkillTreeGroupId: number }
interface Weapon { ItemId: number; WeaponName: string; QualityId: number; WeaponType: number; FirstPropId: { Value: number }; BreachId: number; Icon: string; Desc: string; DescParams: { ArrayString: string[] }[]; IsShow: boolean }
interface Phantom { ItemId: number; MonsterName: string; Icon: string; AttributesDescription: string; Rarity: number; QualityId: number; FetterGroup: number[]; PhantomType: number }
interface Skill { Id: number; SkillGroupId: number; SkillLevelGroupId: number; SkillName: string; SkillDescribe: string; MaxSkillLevel: number }
interface SkillLevel { SkillLevelGroupId: number; SkillId: number; Consume: Pair[] }
interface Node { Id: number; NodeGroup: number; NodeType: number; Condition: number[]; SkillId: number; PropertyNodeTitle: string; Consume: Pair[] }
interface Item { Id: number; Name: string; Icon: string; QualityId: number; AttributesDescription: string }
async function fetchBytes(url: string): Promise<Buffer> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(90_000) });
      if (!response.ok) throw new Error(`${response.status}: ${url}`);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) { if (attempt === 2) throw error; await new Promise((resolve) => setTimeout(resolve, (attempt + 1) * 750)); }
  }
  throw new Error(`Could not fetch ${url}`);
}
async function table<T>(file: string): Promise<T[]> {
  const cacheFile = sourceCache && path.join(sourceCache, path.basename(file));
  if (cacheFile) { try { return JSON.parse(await readFile(cacheFile, "utf8")) as T[]; } catch { /* Download a missing cache entry. */ } }
  const bytes = await fetchBytes(`https://raw.githubusercontent.com/${DATA_REPO}/${DATA_REVISION}/${file}`);
  if (cacheFile) { await mkdir(path.dirname(cacheFile), { recursive: true }); await writeFile(cacheFile, bytes); }
  return JSON.parse(bytes.toString("utf8")) as T[];
}
const [textRows, roles, weapons, phantoms, fetters, groups, items, roleBreaches, weaponBreaches, skills, skillLevels, nodes, rarities] = await Promise.all([
  table<{ Id: string; Content: string }>("Textmaps/ko/multi_text/MultiText.json"),
  table<Role>("BinData/role/roleinfo.json"), table<Weapon>("BinData/weapon/weaponconf.json"),
  table<Phantom>("BinData/phantom/phantomitem.json"),
  table<{ Id: number; EffectDescription: string; EffectDescriptionParam: string[] }>("BinData/phantom/phantomfetter.json"),
  table<{ Id: number; FetterMap: Pair[]; FetterGroupName: string; FetterElementPath: string }>("BinData/phantom/phantomfettergroup.json"),
  table<Item>("BinData/item/iteminfo.json"),
  table<{ BreachGroupId: number; BreachLevel: number; MaxLevel: number; BreachConsume: Pair[] }>("BinData/role_level/rolebreach.json"),
  table<{ BreachId: number; Level: number; LevelLimit: number; Consume: Pair[]; GoldConsume: number }>("BinData/weapon/weaponbreach.json"),
  table<Skill>("BinData/skill/skill.json"), table<SkillLevel>("BinData/skill/skilllevel.json"),
  table<Node>("BinData/skillTree/skilltree.json"), table<{ Rare: number; Cost: number }>("BinData/phantom/phantomrarity.json"),
]);
const texts = new Map(textRows.map((row) => [row.Id, row.Content]));
function text(key: string, required = false): string {
  const result = (texts.get(key) ?? "").replace(/<[^>]*>/g, "").replace(/\\n/g, "\n").trim();
  if (required && !result) throw new Error(`Missing Korean text: ${key}`);
  return result;
}
const format = (value: string, parameters: string[]) => value.replace(/\{(\d+)\}/g, (match, index: string) => parameters[Number(index)] ?? match);
function cost(pairs: Pair[]): WuwaCost {
  const result: WuwaCost = {};
  for (const { Key, Value } of pairs) {
    if (!Number.isFinite(Value) || Value <= 0) throw new Error(`Invalid item quantity ${Key}:${Value}`);
    result[String(Key)] = (result[String(Key)] ?? 0) + Value;
  }
  return result;
}
const artwork = new Map<string, string>();
function icon(category: string, id: string | number, gamePath: string) {
  if (!gamePath.startsWith("/Game/Aki/UI/")) throw new Error(`Invalid icon path ${category}/${id}: ${gamePath}`);
  const file = `/images/wuthering-waves/${category}/${id}.webp`;
  artwork.set(file, `https://raw.githubusercontent.com/${ART_REPO}/${ART_REVISION}/${gamePath.replace("/Game/Aki/", "").split(".")[0]}.png`);
  return file;
}
const bySkillId = new Map(skills.map((skill) => [skill.Id, skill]));
const catalog: WuwaCatalog = {
  schemaVersion: 1, version: "3.7.0", resourceVersion: "3.7.8", fetchedAt: new Date().toISOString(), sourceUpdatedAt: "2026-09-29T20:35:07Z",
  sources: [
    { id: "game-data", url: `https://github.com/${DATA_REPO}/tree/${DATA_REVISION}`, revision: DATA_REVISION, note: "Global Release 3.7.0 / resource 3.7.8 Korean client tables, published 2026-09-29. Community mirror; game data © KURO GAMES." },
    { id: "game-art", url: `https://github.com/${ART_REPO}/tree/${ART_REVISION}`, revision: ART_REVISION, note: "CN art resource 3.7.12, published 2026-10-03. Paths are matched to the Global 3.7.8 tables. Game artwork © KURO GAMES; no redistribution license is implied." },
  ],
  characters: roles.filter((role) => !role.IsTrial && role.RoleType === 1).map((role) => ({
    id: String(role.Id), name: text(role.Name, true), icon: icon("characters", role.Id, role.RoleHeadIconLarge), description: text(role.Introduction),
    rarity: role.QualityId, elementId: role.ElementId, weaponType: role.WeaponType,
    ascensions: roleBreaches.filter((row) => row.BreachGroupId === role.BreachId).sort((a, b) => a.BreachLevel - b.BreachLevel).map((row) => ({ phase: row.BreachLevel, maxLevel: row.MaxLevel, cost: cost(row.BreachConsume) })),
    skills: skills.filter((skill) => skill.SkillGroupId === role.SkillId && skill.MaxSkillLevel > 1).map((skill) => ({
      id: String(skill.Id), name: text(skill.SkillName, true), description: text(skill.SkillDescribe),
      levelCosts: skillLevels.filter((row) => row.SkillLevelGroupId === skill.SkillLevelGroupId && row.SkillId >= 2 && row.SkillId <= skill.MaxSkillLevel).sort((a, b) => a.SkillId - b.SkillId).map((row) => cost(row.Consume)),
    })),
    // Base skill/intro nodes carry unused Consume values too. Only locked innate/stat nodes are purchasable.
    nodeCosts: nodes.filter((node) => node.NodeGroup === role.SkillTreeGroupId && [3, 4].includes(node.NodeType) && node.Condition.length > 0).map((node) => ({
      id: String(node.Id), name: text(node.PropertyNodeTitle || bySkillId.get(node.SkillId)?.SkillName || "", true), cost: cost(node.Consume),
    })),
  })),
  weapons: weapons.filter((weapon) => weapon.IsShow).map((weapon) => ({
    id: String(weapon.ItemId), name: text(weapon.WeaponName, true), icon: icon("weapons", weapon.ItemId, weapon.Icon),
    description: format(text(weapon.Desc), weapon.DescParams.map((parameter) => parameter.ArrayString[0])), rarity: weapon.QualityId, weaponType: weapon.WeaponType, baseAttack: weapon.FirstPropId.Value,
    ascensions: weaponBreaches.filter((row) => row.BreachId === weapon.BreachId).sort((a, b) => a.Level - b.Level).map((row) => ({
      phase: row.Level, maxLevel: row.LevelLimit, cost: row.Level === 0 ? {} : (() => {
        // Weapon rows charge leaving their cap; the public contract charges entering the next phase.
        const previous = weaponBreaches.find((entry) => entry.BreachId === weapon.BreachId && entry.Level === row.Level - 1);
        if (!previous) throw new Error(`Missing weapon breach predecessor ${weapon.ItemId}/${row.Level}`);
        return { ...cost(previous.Consume), "2": previous.GoldConsume };
      })(),
    })),
  })),
  echoes: [],
  sonatas: groups.map((group) => ({
    id: String(group.Id), name: text(group.FetterGroupName, true), description: "", icon: icon("sonatas", group.Id, group.FetterElementPath),
    effects: group.FetterMap.map(({ Key, Value }) => {
      const fetter = fetters.find((row) => row.Id === Value);
      if (!fetter) throw new Error(`Missing sonata effect ${Value}`);
      return { pieces: Key, description: format(text(fetter.EffectDescription, true), fetter.EffectDescriptionParam) };
    }),
  })),
  items: [], limitations: [
    "글로벌 3.7.0·리소스 3.7.8 한국어 클라이언트의 고정 스냅샷이며 실시간 출시·이벤트 정보가 아닙니다. 클라이언트에 포함된 미래·미공개 데이터가 있을 수 있습니다.",
    "캐릭터는 RoleType=1·IsTrial=false 전체를 포함합니다. 방랑자의 성별·속성별 ID는 독립 항목이며 같은 육성을 중복 목표로 등록하면 비용이 중복됩니다.",
    "에코는 장착용 PhantomType=1을 이름·아이콘 단위로 묶고 등급별 중복과 동일 외형의 소나타를 합쳤습니다. 이상 외형은 별도 항목입니다. 모드 전용 소환 스킬(PhantomType=2)은 제외했습니다.",
    "육성 비용은 돌파·스킬 1→10·잠금 고유 스킬/스탯 노드의 고정 재료만 포함합니다. 레벨 경험치·레벨업 크레딧·에코 강화·무기 공명·주간 제한·할인은 포함하지 않습니다.",
    "무기 효과는 공명 1단계입니다. 한국어 텍스트에 남은 동적 수치 표시는 게임의 현재 스킬 레벨에 따라 달라집니다.",
    "이미지는 공개 커뮤니티 미러의 고정 CN 3.7.12 리소스를 사용합니다. 모든 도감·육성 참조 아이콘을 로컬에 저장했으며 앱 사용 중 원격 다운로드나 DB 조회가 없습니다.",
  ], images: { count: 0, manifest: [] },
};
const echoGroups = new Map<string, WuwaEcho>();
for (const phantom of phantoms.filter((row) => row.PhantomType === 1 && row.QualityId === 5)) {
  const key = `${phantom.MonsterName}\0${phantom.Icon}`;
  const existing = echoGroups.get(key);
  if (existing) { existing.sonataIds = [...new Set([...existing.sonataIds, ...phantom.FetterGroup.map(String)])]; continue; }
  const echoCost = rarities.find((rarity) => rarity.Rare === phantom.Rarity)?.Cost;
  if (!echoCost) throw new Error(`Missing echo COST ${phantom.ItemId}`);
  echoGroups.set(key, { id: String(phantom.ItemId), name: text(phantom.MonsterName, true), icon: icon("echoes", phantom.ItemId, phantom.Icon), description: text(phantom.AttributesDescription), cost: echoCost, sonataIds: phantom.FetterGroup.map(String) });
}
catalog.echoes = [...echoGroups.values()];
const itemIds = new Set<string>(["2"]);
for (const entity of [...catalog.characters, ...catalog.weapons]) {
  const allCosts = [...entity.ascensions.map((ascension) => ascension.cost), ...("skills" in entity ? entity.skills.flatMap((skill) => skill.levelCosts) : []), ...("nodeCosts" in entity ? (entity.nodeCosts ?? []).map((node) => node.cost) : [])];
  for (const value of allCosts) for (const id of Object.keys(value)) itemIds.add(id);
}
catalog.items = [...itemIds].sort((a, b) => Number(a) - Number(b)).map((id) => {
  const item = items.find((row) => String(row.Id) === id);
  if (!item) throw new Error(`Missing referenced item ${id}`);
  return { id, name: text(item.Name, true), icon: icon("items", id, item.Icon), description: text(item.AttributesDescription), rarity: item.QualityId };
});
for (const character of catalog.characters) {
  if (!character.ascensions.length || !character.skills.length || character.skills.some((skill) => skill.levelCosts.length !== 9)) throw new Error(`Incomplete progression ${character.id}`);
}
for (const weapon of catalog.weapons) if (!weapon.ascensions.length) throw new Error(`Missing weapon progression ${weapon.id}`);
const sonataIds = new Set(catalog.sonatas.map(({ id }) => id));
for (const echo of catalog.echoes) for (const id of echo.sonataIds) if (!sonataIds.has(id)) throw new Error(`Unresolved sonata ${id}`);
let previousImages = new Map<string, WuwaCatalog["images"]["manifest"][number]>();
try {
  const previous = JSON.parse(await readFile(path.join(root, "src/modules/wuthering-waves/data/catalog.json"), "utf8")) as WuwaCatalog;
  previousImages = new Map(previous.images.manifest.map((image) => [image.path, image]));
} catch { /* A first sync has no verified local image cache. */ }
const queue = [...artwork.entries()];
let completed = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  while (queue.length) {
    const [file, source] = queue.shift()!;
    const output = path.join(root, "public", file);
    await mkdir(path.dirname(output), { recursive: true });
    let bytes: Buffer;
    try {
      bytes = await readFile(output);
      const previous = previousImages.get(file);
      if (!previous || previous.source !== source || previous.sha256 !== createHash("sha256").update(bytes).digest("hex")) throw new Error("Unverified local cache");
    } catch { bytes = await sharp(await fetchBytes(source)).resize(192, 192, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer(); await writeFile(output, bytes); }
    const decoded = await sharp(bytes).raw().toBuffer({ resolveWithObject: true });
    if (decoded.info.width < 8 || decoded.info.height < 8) throw new Error(`Invalid image dimensions ${file}`);
    catalog.images.manifest.push({ path: file, source, sha256: createHash("sha256").update(bytes).digest("hex"), width: decoded.info.width, height: decoded.info.height });
    completed++;
    if (completed % 50 === 0) console.log(`Verified ${completed}/${artwork.size} icons`);
  }
}));
catalog.images.manifest.sort((a, b) => a.path.localeCompare(b.path));
catalog.images.count = catalog.images.manifest.length;
// Publish metadata only after every required image is downloaded and actually decoded.
const destination = path.join(root, "src/modules/wuthering-waves/data/catalog.json");
await mkdir(path.dirname(destination), { recursive: true });
await writeFile(destination, `${JSON.stringify(catalog, null, 2)}\n`);
console.log(JSON.stringify({ characters: catalog.characters.length, weapons: catalog.weapons.length, echoes: catalog.echoes.length, sonatas: catalog.sonatas.length, items: catalog.items.length, images: catalog.images.count }));
