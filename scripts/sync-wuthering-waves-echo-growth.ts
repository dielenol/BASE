/** Manually refresh the separate, immutable 5★ echo-growth snapshot and six icons.
 * pnpm exec tsx scripts/sync-wuthering-waves-echo-growth.ts
 * Never runs at request time; no database, accounts, or background work.
 */
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const DATA_REVISION = "9218d612ad815e398e064e577e42aaf878899968";
const ART_REVISION = "a59e6fccfd7e04bc6470315737941609bc7b4acf";
const DATA_BASE = `https://raw.githubusercontent.com/Arikatsu/WutheringWaves_Data/${DATA_REVISION}/`;
const ART_BASE = `https://raw.githubusercontent.com/555me/Wuthering-Waves-GameAssets/${ART_REVISION}/`;
const GUIDE_SOURCE = "https://www.wuwabuild.com/news/wuthering-waves-how-to-level-echoes";
const root = process.cwd();
async function bytes(url: string): Promise<Buffer> {
  const response = await fetch(url, { signal: AbortSignal.timeout(90_000) });
  if (!response.ok) throw new Error(`${response.status}: ${url}`);
  return Buffer.from(await response.arrayBuffer());
}
async function table<T>(file: string): Promise<T[]> { return JSON.parse((await bytes(DATA_BASE + file)).toString("utf8")) as T[]; }
interface Level { GroupId: number; Level: number; Exp: number }
interface Quality { Quality: number; LevelLimit: number; SlotUnlockLevel: number[]; IdentifyCost: { Key: number; Value: number }[]; IdentifyCoin: number }
interface Item { Id: number; Name: string; Icon: string }
const [levels, qualities, expItems, items, texts, parameters, phantoms] = await Promise.all([
  table<Level>("BinData/phantom/phantomlevel.json"),
  table<Quality>("BinData/phantom/phantomquality.json"),
  table<{ ItemId: number; Exp: number }>("BinData/phantom/phantomexpitem.json"),
  table<Item>("BinData/item/iteminfo.json"),
  table<{ Id: string; Content: string }>("Textmaps/ko/multi_text/MultiText.json"),
  table<{ KeyName: string; BinData: string }>("BinData/common_param/commonparam.json"),
  table<{ QualityId: number; PhantomType: number; LevelUpGroupId: number }>("BinData/phantom/phantomitem.json"),
]);
const quality = qualities.find((row) => row.Quality === 5);
const gold = phantoms.filter((row) => row.QualityId === 5 && row.PhantomType === 1);
if (!quality || !gold.length || gold.some((row) => row.LevelUpGroupId !== 4)) throw new Error("Unexpected 5★ quality or EXP group");
const perLevelExp = levels.filter((row) => row.GroupId === 4).sort((a, b) => a.Level - b.Level).map((row) => row.Exp);
if (perLevelExp.length !== 26 || perLevelExp[0] !== 0 || perLevelExp.reduce((a, b) => a + b, 0) !== 142600) throw new Error("Unexpected 5★ EXP curve");
if (quality.LevelLimit !== 25 || quality.IdentifyCost.length !== 1 || quality.IdentifyCost[0].Key !== 36000014 || quality.IdentifyCost[0].Value !== 10 || quality.IdentifyCoin !== 2000 || quality.SlotUnlockLevel.join(",") !== "5,10,15,20,25") throw new Error("Unexpected 5★ tuning costs");
function ratio(key: string) {
  const parameter = parameters.find((row) => row.KeyName === key);
  if (!parameter) throw new Error(`Missing ${key}`);
  const decoded = Buffer.from(parameter.BinData, "base64");
  if (decoded.length !== 4) throw new Error(`Unexpected parameter encoding ${key}`);
  return decoded.readInt32LE() / 10000;
}
const expRefundRatio = ratio("phantom_exp_return_ratio");
const tunerRefundRatio = ratio("phantom_identify_return_ratio");
if (expRefundRatio !== 0.75 || tunerRefundRatio !== 0.3) throw new Error("Unexpected refund ratios");
if (expItems.map((row) => `${row.ItemId}:${row.Exp}`).sort().join(",") !== "36000001:500,36000002:1000,36000003:2000,36000004:5000") throw new Error("Unexpected tube EXP");
const textMap = new Map(texts.map((row) => [row.Id, row.Content]));
const materials = [];
await mkdir(path.join(root, "public/images/wuthering-waves/echo-growth"), { recursive: true });
for (const id of [...expItems.map((row) => row.ItemId), quality.IdentifyCost[0].Key, 2]) {
  const item = items.find((row) => row.Id === id);
  if (!item || !item.Icon.startsWith("/Game/Aki/UI/")) throw new Error(`Missing material ${id}`);
  const name = textMap.get(item.Name);
  if (!name) throw new Error(`Missing Korean name ${id}`);
  const source = ART_BASE + item.Icon.replace("/Game/Aki/", "").split(".")[0] + ".png";
  const image = await bytes(source);
  if (image.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" || image.length < 24) throw new Error(`Invalid PNG ${source}`);
  const width = image.readUInt32BE(16);
  const height = image.readUInt32BE(20);
  if (width < 1 || height < 1) throw new Error(`Invalid dimensions ${id}`);
  const icon = `/images/wuthering-waves/echo-growth/${id}.png`;
  await writeFile(path.join(root, "public", icon), image);
  materials.push({ id: String(id), name, exp: expItems.find((row) => row.ItemId === id)?.Exp ?? 0, icon, source, sha256: createHash("sha256").update(image).digest("hex"), width, height });
}
const snapshot = {
  schemaVersion: 1, rarity: 5, version: "3.7.0", resourceVersion: "3.7.8", verifiedAt: "2026-10-29",
  dataRevision: DATA_REVISION, artRevision: ART_REVISION,
  dataSource: `https://github.com/Arikatsu/WutheringWaves_Data/tree/${DATA_REVISION}`,
  guideSource: GUIDE_SOURCE, guidePublishedAt: "2026-10-02",
  statsSource: "https://www.prydwen.gg/wuthering-waves/guides/echo-stats",
  perLevelExp, tuningUnlockLevels: quality.SlotUnlockLevel, tunerItemId: String(quality.IdentifyCost[0].Key),
  tunersPerUnlock: quality.IdentifyCost[0].Value, creditsPerUnlock: quality.IdentifyCoin,
  // Current live cost verified in the first-hand guide. The raw commonparam 4000
  // is not directly interpreted as a current per-EXP price after the 1.1 change.
  creditsPerExp: 0.1, expRefundRatio, tunerRefundRatio,
  // Tube-return rounding is an explicit estimate, not a guarantee from raw tables.
  recycleExpUnit: 500, materials,
};
await writeFile(path.join(root, "src/modules/wuthering-waves/data/echo-leveling.json"), `${JSON.stringify(snapshot, null, 2)}\n`);
console.info(`Verified ${perLevelExp.length - 1} level costs and ${materials.length} local material icons.`);
