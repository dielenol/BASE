/** Pinned, reproducible import. Run: pnpm exec tsx scripts/import-limbus-data.ts [--check]. */
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import type { LimbusCatalog, LimbusChoiceEvent, LimbusEgo, LimbusGift, LimbusIdentity, LimbusSin, LimbusSkill, LimbusThemePack } from "../src/modules/limbus/types";
import { resolveStageFields } from "../src/modules/limbus/stages";
import { sinnerName } from "../src/modules/limbus/types";
import { validateLimbusCatalog } from "../src/modules/limbus/data/validate";

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
type Row = { [key: string]: Json };
const ASSET_REVISION = "8a6b896873d281adfb21bc79907625dc7079ec3b";
const KOREAN_REVISION = "c4d31114c77f4f2223e8abe5e806be07f1e04d37";
const TOOLS_REVISION = "9d77e15b7d6d1db467d05f3bc517472326cb8550";
const SOURCE_DATE = "2026-10-23T07:04:29Z";
const root = process.cwd();
const snapshotPath = path.join(root, "src/modules/limbus/data/catalog.json");
const cacheDir = path.join(tmpdir(), "life-os-limbus-import");
const require = createRequire(import.meta.url);
// Next already depends on sharp; no extra project dependency is introduced.
type SharpImage = { resize(options: { width: number; height: number; fit: "inside"; withoutEnlargement: boolean }): SharpImage; webp(options: { quality: number }): SharpImage; toBuffer(): Promise<Buffer> };
const sharp: (input: Buffer) => SharpImage = createRequire(require.resolve("next/package.json"))("sharp");
const row = (v: Json | undefined): Row => v && typeof v === "object" && !Array.isArray(v) ? v : {};
const list = (v: Json | undefined): Json[] => Array.isArray(v) ? v : [];
const str = (v: Json | undefined): string => typeof v === "string" ? v : "";
const num = (v: Json | undefined, fallback = 0): number => typeof v === "number" && Number.isFinite(v) ? v : fallback;
const strings = (v: Json | undefined): string[] => list(v).map(x => typeof x === "number" ? String(x) : str(x)).filter(Boolean);
const byId = (v: Json): Record<string, Row> => Object.fromEntries(list(v).map(x => [String(row(x).id), row(x)]));
const sourceUrl = (repository: string, revision: string, file: string) => `https://raw.githubusercontent.com/${repository}/${revision}/${file.split("/").map(encodeURIComponent).join("/")}`;
const clean = (v: Json | undefined): string => str(v).replace(/<[^>]*>/g, "").replace(/\[([^\]]+)\]/g, (_, token: string) => tokens[token] ?? token).trim();
const tokens: Record<string, string> = { Combustion: "화상", Laceration: "출혈", Vibration: "진동", Burst: "파열", Sinking: "침잠", Breath: "호흡", Charge: "충전", OnUse: "사용 시", OnSucceedAttack: "적중 시", OnSucceedAttackHead: "앞면 적중 시", OnWinDuel: "합 승리 시", BeforeAttack: "공격 전", AfterAttack: "공격 후", OnStartDuel: "합 시작 시", OnLoseDuel: "합 패배 시", OnEvade: "회피 시", OnSucceedAttackTail: "뒷면 적중 시" };
const comparable = (s: string) => s.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
const localizedEffect = (current: string, en: Json | undefined, ko: Json | undefined) => str(ko) && comparable(current) === comparable(str(en)) ? clean(ko) : clean(current);

const inFlight = new Map<string, Promise<Buffer>>();
async function download(url: string): Promise<Buffer> {
  const pending = inFlight.get(url);
  if (pending) return pending;
  const task = downloadUncached(url);
  inFlight.set(url, task);
  try { return await task; } finally { inFlight.delete(url); }
}
async function downloadUncached(url: string): Promise<Buffer> {
  const filename = path.join(cacheDir, createHash("sha256").update(url).digest("hex"));
  try { return await readFile(filename); } catch { /* immutable cache miss */ }
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(45_000) });
      if (!response.ok) throw new Error(`${response.status} ${url}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      await writeFile(`${filename}.tmp`, bytes);
      await rename(`${filename}.tmp`, filename);
      return bytes;
    } catch (error) { lastError = error; }
  }
  throw lastError;
}
async function json(repository: string, revision: string, file: string): Promise<Json> {
  return JSON.parse((await download(sourceUrl(repository, revision, file))).toString("utf8")) as Json;
}
async function parallel<T, U>(values: T[], fn: (value: T) => Promise<U>, concurrency = 8): Promise<U[]> {
  const results = new Array<U>(values.length);
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, values.length) }, async () => {
    for (;;) {
      const i = cursor++;
      if (i >= values.length) break;
      results[i] = await fn(values[i]);
    }
  }));
  return results;
}
let identityNames: Record<string, string> = {};
const assetJobs: { source: string; destination: string; width: number }[] = [];
let assetPaths = new Set<string>();
function image(folder: string, id: string, candidates: string[], width: number): string {
  const source = candidates.find(candidate => assetPaths.has(candidate));
  if (!source) throw new Error(`Missing actual image for ${folder}/${id}: ${candidates.join(", ")}`);
  const destination = `/images/limbus/${folder}/${id}.webp`;
  assetJobs.push({ source, destination, width });
  return destination;
}
function mergeStage(v: Json | undefined, stage = 4): Row {
  return resolveStageFields(list(v).map(row), stage) ?? {};
}
function skillText(value: Row): string {
  return [str(value.desc), ...list(value.coins).flatMap((coin, i) => strings(row(coin).descs).map(s => `코인 ${i + 1}: ${s}`))].filter(Boolean).join("\n");
}
function koreanSkillText(value: Row, language: "en" | "ko"): string {
  return [str(value[language === "ko" ? "descKo" : "desc"]), ...list(value[language === "ko" ? "coinsKo" : "coins"]).flatMap((coin, i) => strings(coin).map(s => `코인 ${i + 1}: ${s}`))].filter(Boolean).join("\n");
}
let koreanSkills: Record<string, Row> = {};
function normalizeSkill(id: string, definition: Row, count?: number, stage = 4): LimbusSkill {
  const s = mergeStage(definition.data, stage);
  if (!Object.keys(s).length) throw new Error(`Skill ${id} is locked at stage ${stage}`);
  const localized = koreanSkills[id];
  const ko = localized ? list(localized.levels).map(row).filter(v => num(v.level) <= stage).at(-1) : undefined;
  const currentText = skillText(s);
  return {
    id, name: ko && comparable(str(ko.name)) === comparable(str(s.name)) ? str(ko.nameKo) || str(s.name) : str(s.name) || `${str(s.defType) || "스킬"} (원본 이름 미제공)`,
    ...(["wrath", "lust", "sloth", "gluttony", "gloom", "pride", "envy"].includes(str(s.affinity)) ? { sin: str(s.affinity) as LimbusSin } : {}),
    ...(s.atkType ? { attackType: str(s.atkType) } : {}),
    basePower: num(s.baseValue), coinPower: num(s.coinValue), coins: list(s.coins).length,
    description: ko ? localizedEffect(currentText, koreanSkillText(ko, "en"), koreanSkillText(ko, "ko")) : clean(currentText),
    tier: num(definition.tier), ...(count !== undefined ? { count } : {}), uptie: stage,
    attackWeight: num(s.atkWeight, 1), levelCorrection: num(s.levelCorrection), defenseType: str(s.defType), coinTypes: list(s.coins).map(coin => str(row(coin).type)),
    ...(typeof s.spCost === "number" ? { sanityCost: num(s.spCost) } : {}),
    ...(typeof definition.noClash === "boolean" ? { noClash: definition.noClash } : {}),
    effectsLocalization: ko && comparable(currentText) === comparable(koreanSkillText(ko, "en")) ? "ko" : "en",
  };
}
let koreanPassives: Record<string, Row> = {};
function passiveText(value: Row, id?: string): string {
  const ko = id ? koreanPassives[id] : Object.values(koreanPassives).find(p => str(p.name) === str(value.name));
  const condition = row(value.condition);
  const required = list(condition.requirement).map(r => `${str(row(r).type)} ${num(row(r).value)}`).join(" + ");
  const label = str(condition.type) === "owned" ? "보유" : str(condition.type) === "res" ? "공명" : "";
  return [str(ko?.nameKo) || str(value.name), required ? `${label}: ${required}` : "", localizedEffect(str(value.desc), ko?.desc, ko?.descKo)].filter(Boolean).join(" · ");
}
function selectedPassives(detail: Row, key: string, stage = 4): string {
  const selection = list(detail[key]).map(row).filter(p => num(p.uptie) <= stage).at(-1);
  return strings(selection?.passives).map(id => {
    const passive = row(row(detail.passiveData)[id]);
    const conditionSource = Object.values(row(detail.passiveData)).map(row).find(value => str(value.name) === str(passive.name) && value.condition);
    return passiveText(passive.condition || !conditionSource ? passive : { ...passive, condition: conditionSource.condition }, id);
  }).join("\n");
}
function floorNumbers(key: string): number[] {
  const [start, end] = key.split("-").map(Number);
  return Array.from({ length: (end ?? start) - start + 1 }, (_, i) => start + i);
}
function extractLiteral(source: string, name: string): Json {
  const match = source.match(new RegExp(`export const ${name} = ([\\s\\S]*?)(?:;\\n|\\n\\})`));
  if (!match) throw new Error(`Missing growth table ${name}`);
  let literal = match[1];
  if (literal.startsWith("{") && !literal.trimEnd().endsWith("}")) literal += "\n}";
  return JSON.parse(literal.replace(/^(\s*)(\d+):/gm, '$1"$2":').replace(/,\s*([}\]])/g, "$1")) as Json;
}

async function run() {
  await mkdir(cacheDir, { recursive: true });
  if (process.argv.includes("--check")) {
    const catalog = JSON.parse(await readFile(snapshotPath, "utf8")) as LimbusCatalog;
    validateLimbusCatalog(catalog);
    await Promise.all([...catalog.identities, ...catalog.egos, ...catalog.gifts, ...catalog.themePacks, ...catalog.choiceEvents].map(async entity => {
      if (entity.image && !(await stat(path.join(root, "public", entity.image))).size) throw new Error(`Empty image ${entity.image}`);
    }));
    console.log(`Validated ${catalog.identities.length} identities, ${catalog.egos.length} E.G.O, ${catalog.gifts.length} gifts and local assets.`);
    return;
  }
  const [tree, identityRaw, egoRaw, giftRaw, packRaw, eventRaw, floorRaw, ...koRaw] = await Promise.all([
    download(`https://api.github.com/repos/eldritchtools/limbus-assets/git/trees/${ASSET_REVISION}?recursive=1`).then(bytes => {
      const result = JSON.parse(bytes.toString("utf8")) as { truncated: boolean; tree: { path: string }[] };
      if (result.truncated || !Array.isArray(result.tree)) throw new Error("Incomplete upstream asset tree");
      return result.tree.map(t => t.path);
    }),
    ...["identities", "egos", "gifts", "md_theme_packs", "md_choice_events", "md_floor_packs"].map(file => json("eldritchtools/limbus-assets", ASSET_REVISION, `data/${file}.json`)),
    ...["identities", "egos", "gifts", "gifts_detail", "packs", "skills", "passives"].map(file => json("monthofjune/limbus_data", KOREAN_REVISION, `${file}.json`)),
  ]);
  assetPaths = new Set(tree as string[]);
  const identitySource = row(identityRaw as Json), egoSource = row(egoRaw as Json), giftSource = row(giftRaw as Json), packSource = row(packRaw as Json);
  const [koIdentityRaw, koEgoRaw, koGiftRaw, koGiftDetailRaw, koPackRaw, koSkillRaw, koPassiveRaw] = koRaw as Json[];
  const koIdentities = byId(koIdentityRaw), koEgos = byId(koEgoRaw), koGifts = byId(koGiftRaw), koPacks = byId(koPackRaw);
  koreanSkills = Object.fromEntries(Object.entries(row(koSkillRaw)).map(([id, v]) => [id, row(v)]));
  koreanPassives = Object.fromEntries(Object.entries(row(koPassiveRaw)).map(([id, v]) => [id, row(v)]));
  const released = (value: Json) => str(row(value).date) <= SOURCE_DATE.slice(0, 10);
  const identityEntries = Object.entries(identitySource).filter(([, v]) => released(v));
  const egoEntries = Object.entries(egoSource).filter(([, v]) => released(v));
  console.log(`Downloading ${identityEntries.length + egoEntries.length} detailed identity / E.G.O records…`);
  const details = await parallel([...identityEntries.map(([id]) => [id, "identities"]), ...egoEntries.map(([id]) => [id, "egos"])], async ([id, folder]) => [id, row(await json("eldritchtools/limbus-assets", ASSET_REVISION, `data/${folder}/${id}.json`))] as const);
  const detailById = Object.fromEntries(details);
  const identities: LimbusIdentity[] = identityEntries.map(([id, value]) => {
    const s = row(value), ko = koIdentities[id], detail = detailById[id];
    const titleKo = str(ko?.titleKo);
    const counts = Object.fromEntries([...list(s.skillTypes), ...list(s.defenseSkillTypes)].map(value => [str(row(value).id), typeof row(value).num === "number" ? num(row(value).num) : undefined]));
    const stages = Array.from({ length: 4 }, (_, index) => {
      const stage = index + 1;
      return { stage, skills: Object.entries(row(detail.skills)).filter(([, value]) => Object.keys(mergeStage(row(value).data, stage)).length).map(([skillId, value]) => normalizeSkill(skillId, row(value), counts[skillId], stage)),
        passive: selectedPassives(detail, "combatPassives", stage), supportPassive: selectedPassives(detail, "supportPassives", stage),
        hp: { base: num(row(s.hp).base), level: num(row(s.hp).level) }, speed: list(list(s.speedList)[index]).map(value => num(value)),
        resistances: row(s.resists) as Record<string, number>, defenseCorrection: num(s.defCorrection), staggerThresholds: list(s.breakSection).map(value => num(value)) };
    });
    return { id, stages, sinnerId: num(s.sinnerId), name: titleKo || str(s.name), nameEn: str(s.name), localization: titleKo ? "ko" : "en", rarity: num(s.rank), season: String(s.season), keywords: strings(s.skillKeywordList),
      image: image("identities", id, [`assets/identities/${id}_gacksung_profile.webp`], 240),
      skills: [...list(s.skillTypes), ...list(s.defenseSkillTypes)].map(v => {
        const skill = row(v), skillId = str(skill.id); const definition = row(row(detail.skills)[skillId]);
        if (!list(definition.data).length) throw new Error(`Missing skill ${skillId}`);
        return normalizeSkill(skillId, definition, num(skill.num));
      }), passive: selectedPassives(detail, "combatPassives"), supportPassive: selectedPassives(detail, "supportPassives"), releaseDate: str(s.date), hp: { base: num(row(s.hp).base), level: num(row(s.hp).level) }, speed: list(s.speedList).at(-1) as number[], tags: strings(s.tags), maxUptie: 4 };
  });
  identityNames = Object.fromEntries(identities.map(i => [i.id, `${i.name} ${sinnerName(i.sinnerId)}`]));
  const egos: LimbusEgo[] = egoEntries.map(([id, value]) => {
    const s = row(value), ko = koEgos[id], detail = detailById[id];
    const maxThreadspin = num(s.maxThreadspin, 4);
    const stages = Array.from({ length: maxThreadspin }, (_, index) => {
      const stage = index + 1;
      const skills = (key: string) => list(detail[key]).map(row).filter(definition => Object.keys(mergeStage(definition.data, stage)).length).map(definition => normalizeSkill(str(mergeStage(definition.data, stage).id), definition, undefined, stage));
      const awakeningSkills = skills("awakeningSkills"), corrosionSkills = skills("corrosionSkills");
      const passives = list(detail.passiveList);
      const passive = stage < 2 ? "" : passiveText(row(passives[stage >= 5 && passives.length > 1 ? 1 : 0]));
      return { stage, awakeningSkills, corrosionSkills, passive, resistances: row(s.resists) as Partial<Record<LimbusSin, number>>, resourceCost: row(s.cost) as Partial<Record<LimbusSin, number>>, sanityCost: num(mergeStage(row(list(detail.awakeningSkills)[0]).data, stage).spCost) };
    });
    const awakeningDefinition = row(list(detail.awakeningSkills)[0]);
    const awakening = normalizeSkill(str(mergeStage(awakeningDefinition.data).id), awakeningDefinition);
    const corrosionDefinition = row(list(detail.corrosionSkills)[0]);
    const corrosion = list(corrosionDefinition.data).length ? normalizeSkill(str(mergeStage(corrosionDefinition.data).id), corrosionDefinition) : undefined;
    return { id, stages, sinnerId: num(s.sinnerId), name: str(ko?.nameKo) || str(s.name), nameEn: str(s.name), localization: str(ko?.nameKo) ? "ko" : "en", rank: str(s.rank),
      image: image("egos", id, [`assets/egos/${id}_awaken_profile.webp`], 240), keywords: [...new Set(strings(s.statuses).map(status => ({ Combustion: "Burn", Laceration: "Bleed", Vibration: "Tremor", Burst: "Rupture", Sinking: "Sinking", Breath: "Poise", Charge: "Charge" }[status])).filter((keyword): keyword is string => Boolean(keyword)))], resourceCost: row(s.cost) as Partial<Record<LimbusSin, number>>, sanityCost: num(mergeStage(awakeningDefinition.data).spCost), awakening, ...(corrosion ? { corrosion } : {}), passive: stages[3].passive, releaseDate: str(s.date), maxThreadspin };
  });
  const gifts: LimbusGift[] = Object.entries(giftSource).map(([id, value]) => {
    const s = row(value), ko = koGifts[id], koDetail = row(row(koGiftDetailRaw)[id]);
    const descriptions = strings(s.descs);
    const upstreamImage = str(s.imageOverride) || str(s.srcPath) || id;
    const upgrades = descriptions.slice(1).map((text, i) => { const match = row(list(koDetail.upgrades)[i + 1]); return localizedEffect(text, match.effect, match.effectKo); });
    return { id, name: str(ko?.nameKo) || strings(s.names)[0], nameEn: strings(s.names)[0], localization: str(ko?.nameKo) ? "ko" : "en", image: image("gifts", id, [`assets/gifts/${upstreamImage}.webp`, `assets/gifts/${id}.webp`], 112), tier: Number.parseInt(str(s.tier), 10) || 0, ...(str(s.tier) === "EX" ? { tierLabel: "EX" } : {}),
      keywords: [str(s.keyword)], description: localizedEffect(descriptions[0] ?? "", ko?.desc, ko?.descKo), upgrades,
      recipes: list(s.recipes).map(recipe => list(recipe).map(ingredient => typeof ingredient === "string" ? ingredient : { count: num(row(ingredient).count), options: strings(row(ingredient).options) })),
      themePackIds: [...new Set([...strings(s.exclusiveTo), ...strings(ko?.packs)])].filter(packId => Boolean(packSource[packId])), ...(typeof ko?.cost === "number" ? { price: ko.cost } : {}) };
  });
  const themePacks: LimbusThemePack[] = Object.entries(packSource).map(([id, value]) => {
    const s = row(value), ko = koPacks[id];
    const floors = new Set<number>(), modes = new Set<string>();
    for (const [mode, data] of Object.entries(row(floorRaw as Json))) for (const [floor, ids] of Object.entries(row(data))) if (strings(ids).includes(id)) { floorNumbers(floor).forEach(n => floors.add(n)); modes.add(mode === "normal" ? "노말" : "하드"); }
    const packImage = str(s.image);
    return { id, name: str(ko?.nameKo) || str(s.name), nameEn: str(s.name), image: image("packs", id, [`assets/theme_packs/${packImage}.webp`], 320), floors: [...floors].sort((a, b) => a - b), giftIds: [...new Set([...strings(s.exclusive_gifts), ...strings(ko?.gifts)])].filter(giftId => Boolean(giftSource[giftId])), difficulty: [...modes].join(" / ") || "현재 층별 목록에 없음" };
  });
  const giftNames = Object.fromEntries(gifts.map(g => [g.id, g.name]));
  const choiceEvents: LimbusChoiceEvent[] = Object.entries(row(eventRaw as Json)).map(([id, value]) => {
    const s = row(value), illust = str(s.illustId) || id;
    const candidate = [`assets/choice_events/ChoiceEvent_${illust}.webp`, `assets/choice_events/ChoiceEvent_${id}.webp`].find(p => assetPaths.has(p));
    return { id, name: str(s.name) || `선택 이벤트 #${id}`, nameEn: str(s.name), ...(candidate ? { image: image("events", id, [candidate], 320) } : {}), description: clean(s.desc), choices: list(s.options).map(option => { const o = row(option); return { label: clean(o.message), result: [o.lockCondition ? `선택 조건: ${renderRequirement(o.lockCondition, giftNames)}` : "", clean(o.messageDesc), renderOutcome(o.result, giftNames)].filter(Boolean).join("\n") || "특별한 효과 없음" }; }) };
  });
  const training = (await download(sourceUrl("eldritchtools/limbus", TOOLS_REVISION, "src/app/lib/training.js"))).toString("utf8");
  const xp = extractLiteral(training, "xp");
  const catalog: LimbusCatalog = {
    metadata: { version: `2026.10.23-${ASSET_REVISION.slice(0, 7)}`, updatedAt: SOURCE_DATE, importedAt: new Date().toISOString(), sources: [
      { name: "Limbus Assets · 원본 데이터·이미지", url: `https://github.com/eldritchtools/limbus-assets/tree/${ASSET_REVISION}`, revision: ASSET_REVISION },
      { name: "Limbus Data · 한국어 현지화 (2026-07-27)", url: `https://github.com/monthofjune/limbus_data/tree/${KOREAN_REVISION}`, revision: KOREAN_REVISION },
      { name: "Limbus Tools · 성장·채광 수치", url: `https://github.com/eldritchtools/limbus/blob/${TOOLS_REVISION}/src/app/lib/training.js`, revision: TOOLS_REVISION },
    ], localizationNote: "2026-10-23 공개 카탈로그 기준. 한국어 이름은 2026-07-27 현지화 자료와 병합했으며 이후 항목·변경된 효과·이벤트는 영어 원문을 표시합니다. 상세 비교는 원본에 있는 단계별 변경을 누적 적용하며 기본 스킬 필드는 4단계 기준입니다. 인격 3스킬은 3단계부터, E.G.O 패시브는 2단계부터 표시합니다. 5단계 E.G.O 효과는 검증된 한국어 번역이 없으면 영문 원문을 표시합니다. EX 기프트는 별도 등급으로 표시합니다." }, identities, egos, gifts, themePacks, choiceEvents,
    growth: { levelCap: 65, xp: list(xp).filter(v => num(list(v)[0]) > 0).map(v => ({ level: num(list(v)[0]), required: num(list(v)[1]), cumulative: num(list(v)[2]) })),
      uptie: Object.fromEntries(Object.entries(row(extractLiteral(training, "uptie"))).map(([rank, costs]) => [rank, list(costs).map(cost => ({ thread: num(list(cost)[0]), shard: num(list(cost)[1]), spinchain: num(list(cost)[2]) }))])),
      xpLux: Object.entries(row(extractLiteral(training, "xpLux"))).map(([tier, value]) => ({ level: num(list(value)[0]), experience: num(list(value)[1]), skipExperience: num(list(value)[2]), modules: Number(tier) <= 3 ? 2 : 3 })),
      threadLux: Object.entries(row(extractLiteral(training, "threadLux"))).map(([level, value]) => ({ level: Number(level), thread: num(list(value)[0]), skipThread: num(list(value)[3]), bonusThread: num(list(value)[2]), modules: 2 })),
      sourceNote: "Limbus Tools 2026-10-23 자료. xp.required는 해당 레벨에 도달하는 경험치, cumulative는 1레벨부터의 누적 경험치입니다. uptie[0]는 정가, [1]은 1→2, [2]는 2→3, [3]은 3→4, [4]는 4→5 비용입니다. 5단계는 개별 E.G.O의 maxThreadspin이 허용할 때만 사용합니다. 끈 bonusThread는 일일 보너스 포함 수동 전투 보상, skipThread는 일일 보너스 포함 건너뛰기 보상입니다. 건너뛰기는 모듈 2배를 소비합니다." },
  };
  validateLimbusCatalog(catalog);
  if (!process.argv.includes("--data-only")) {
    console.log(`Optimizing ${assetJobs.length} actual game thumbnails…`);
    await parallel(assetJobs, async job => {
      const bytes = await download(sourceUrl("eldritchtools/limbus-assets", ASSET_REVISION, job.source));
      const destination = path.join(root, "public", job.destination);
      await mkdir(path.dirname(destination), { recursive: true });
      const output = await sharp(bytes).resize({ width: job.width, height: job.width, fit: "inside", withoutEnlargement: true }).webp({ quality: 76 }).toBuffer();
      await writeFile(`${destination}.tmp`, output); await rename(`${destination}.tmp`, destination);
    });
  }
  await mkdir(path.dirname(snapshotPath), { recursive: true });
  await writeFile(`${snapshotPath}.tmp`, `${JSON.stringify(catalog, null, 2)}\n`);
  await rename(`${snapshotPath}.tmp`, snapshotPath);
  if (!process.argv.includes("--data-only")) {
    const manifest = { sourceRevision: ASSET_REVISION, images: assetJobs.map(job => ({ path: job.destination, source: sourceUrl("eldritchtools/limbus-assets", ASSET_REVISION, job.source), width: job.width })) };
    await writeFile(path.join(root, "src/modules/limbus/data/image-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  }
  console.log(`Imported ${identities.length} identities, ${egos.length} E.G.O, ${gifts.length} gifts, ${themePacks.length} packs, ${choiceEvents.length} events.`);
}

function renderRequirement(value: Json | undefined, gifts: Record<string, string>): string {
  const s = row(value);
  switch (str(s.type)) {
    case "cost": return `코스트 ${num(s.value)} 이상`;
    case "gift": return `${gifts[String(s.id)] || String(s.id)} 보유`;
    case "gifts": return `${strings(s.ids).map(id => gifts[id] || id).join(" / ")} 중 ${num(s.num)}개 이상 보유`;
    case "tag": return strings(s.tags).join(" / ");
    case "identity": return strings(s.ids).map(id => identityNames[id] || id).join(" / ");
    case "sinner": return sinnerName(num(s.sinnerId));
    default: throw new Error(`Unsupported event requirement: ${JSON.stringify(value)}`);
  }
}

function renderOutcome(value: Json | undefined, gifts: Record<string, string>): string {
  if (value === undefined || value === null || typeof value !== "object") return "";
  if (Array.isArray(value)) return value.map(v => renderOutcome(v, gifts)).filter(Boolean).join("; ");
  const s = row(value);
  const type = str(s.type);
  const gift = gifts[String(s.id)] || String(s.id ?? "");
  const target = row(s.target);
  const targetLabel = ({ all: "모든 아군", chosen: "선택한 아군", lowestSp: "정신력이 가장 낮은 아군", random: "무작위 아군" }[str(target.target)] ?? str(target.target));
  const restriction = row(target.condition);
  const restricted = strings(restriction.affinity).join("/");
  const qualifier = restricted ? ` (${restricted} ${str(restriction.type) === "withoutAffinity" ? "미보유" : "보유"})` : "";
  const who = targetLabel ? `${targetLabel}${qualifier}: ` : "";
  const amount = num(s.value);
  const actions: Record<string, string> = {
    getEgoGift: `기프트 획득: ${gift}`, getEgoGiftOnWin: `전투 승리 시 기프트 획득: ${gift}`,
    loseHp: `${who}HP ${amount} 감소`, loseSp: `${who}정신력 ${amount} 감소`, healHp: `${who}HP ${amount} 회복`, healSp: `${who}정신력 ${amount} 회복`,
    loseHpPercent: `${who}HP ${amount}% 감소`, healHpPercent: `${who}HP ${amount}% 회복`,
    loseHpSp: `${who}HP ${num(s.hpValue)} / 정신력 ${num(s.spValue)} 감소`, healHpSp: `${who}HP ${num(s.hpValue)} / 정신력 ${num(s.spValue)} 회복`,
    healHpFull: `${who}HP 모두 회복`, healSpFull: `${who}정신력 모두 회복`, gainCost: `코스트 ${amount} 획득`, loseCost: `코스트 ${amount} 소모`, special: clean(s.text), battle: `전투${s.label ? `: ${clean(s.label)}` : ""}`, Repeat: "선택 반복",
  };
  if (type === "Choice") return list(s.options).map(option => { const o = row(option); return `${clean(o.message)}${o.lockCondition ? ` (선택 조건: ${renderRequirement(o.lockCondition, gifts)})` : ""}: ${renderOutcome(o.result, gifts) || clean(o.messageDesc) || "특별한 효과 없음"}`; }).join("\n");
  const bonuses = list(s.bonuses).map(v => { const b = row(v); const adjustment = num(b.value); return `${renderRequirement(b.target, gifts)} ${adjustment >= 0 ? "+" : ""}${adjustment}`; }).join(" / ");
  if (type === "Roll") return `판정 목표 ${amount}${bonuses ? ` · 보정 ${bonuses}` : ""}${s.advantageValue ? ` · 유리 속성 ${strings(s.advantageAffinities).join("/")}: ${num(s.advantageValue)}` : ""}\n성공: ${renderOutcome(s.successResults, gifts) || "효과 없음"}\n실패: ${renderOutcome(s.failureResults, gifts) || "효과 없음"}`;
  if (type && type in actions) return actions[type];
  const outcomes = [renderOutcome(s.results, gifts), renderOutcome(s.nextEvent, gifts)].filter(Boolean).join("; ");
  const condition = str(s.condition);
  return condition && condition !== "None" ? `${condition}: ${outcomes}` : outcomes;
}

run().catch(error => { console.error(error); process.exitCode = 1; });
