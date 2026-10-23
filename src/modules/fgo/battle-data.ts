import "server-only";
import { z } from "zod";
import { PublicHttpError } from "@/lib/errors";
import { fetchJson } from "./atlas";
import { FGO_REGIONS, type FgoRegion } from "./types";
import type { FgoBattleData, FgoBattleNp } from "./battle-types";

const id = z.number().int().positive().max(2_147_483_647);
const amount = z.number().int().nonnegative().max(2_000_000_000);
const values = z.array(z.object({ Value: z.number().finite().min(-2_000_000_000).max(2_000_000_000).optional(), Rate: amount.optional(), Target: z.number().int().optional(), Correction: amount.optional(), IgnoreDeathRate: z.number().int().min(0).max(1).optional() })).max(20);
const fn = z.object({ funcType: z.string().max(100), funcTargetType: z.string().max(100), svals: values.optional(), svals2: values.optional(), svals3: values.optional(), svals4: values.optional(), svals5: values.optional() });
const np = z.object({ id, name: z.string().max(500), card: z.string().max(20), npDistribution: z.array(amount).max(100).optional(), npSvts: z.array(z.object({ svtId: id, damage: z.array(amount).max(100) })).max(100).optional(), npGain: z.object({ np: z.array(amount).max(20) }), functions: z.array(fn).max(100) });
const base = z.object({ id, name: z.string().max(500), type: z.string().max(100), atkGrowth: z.array(amount).min(1).max(120) });
const servantSchema = base.extend({ className: z.string().max(100), attribute: z.string().max(100), noblePhantasms: z.array(np).max(100) });
const queryId = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(id);
export function parseFgoBattleQuery(params: URLSearchParams) {
  return z.object({ region: z.enum(FGO_REGIONS), servantId: queryId, craftEssenceId: queryId.optional() }).parse(Object.fromEntries(params));
}
const failure = () => new PublicHttpError(502, "FGO_DATA_UNAVAILABLE", "FGO 전투 데이터를 불러오지 못했습니다.");
function parse<T>(schema: z.ZodType<T>, value: unknown): T { const result = schema.safeParse(value); if (!result.success) throw failure(); return result.data; }
function normalizeNp(value: z.infer<typeof np>, servantId: number): FgoBattleNp {
  const damage = value.functions.filter((f) => f.funcType.startsWith("damageNp"));
  const ordinary = damage.length === 1 && ["damageNp", "damageNpPierce", "damageNpIndividual"].includes(damage[0].funcType) && ["enemy", "enemyAll"].includes(damage[0].funcTargetType);
  const func = damage[0];
  const rows = (f: typeof func | undefined) => [f?.svals, f?.svals2, f?.svals3, f?.svals4, f?.svals5];
  const multipliers = rows(func).map((row) => Array.from({ length: 5 }, (_, index) => (row?.[index]?.Value ?? 0) / 1000));
  const specialDamage = func?.funcType === "damageNpIndividual" ? { trait: func.svals?.[0]?.Target ?? 0, multipliers: rows(func).map((row) => Array.from({ length: 5 }, (_, index) => (row?.[index]?.Correction ?? 0) / 1000)) } : undefined;
  const specialValid = !specialDamage || (specialDamage.trait !== 0 && specialDamage.multipliers.every((row) => row.every((n) => n > 0)) && rows(func).every((row) => row?.every((item) => item.Target === specialDamage.trait)));
  const deaths = value.functions.filter((f) => ["instantDeath", "forceInstantDeath"].includes(f.funcType));
  const death = deaths[0];
  const deathValid = deaths.length === 0 || (deaths.length === 1 && death.funcType === "instantDeath" && death.funcTargetType === func?.funcTargetType && rows(death).every((row) => row?.length === 5) && rows(death).every((row) => row?.every((item) => (item.IgnoreDeathRate ?? 0) === (death.svals?.[0]?.IgnoreDeathRate ?? 0))));
  const instantDeath: FgoBattleNp["instantDeath"] = death && deathValid ? { timing: value.functions.indexOf(death) < value.functions.indexOf(func) ? "before" : "after", rates: rows(death).map((row) => Array.from({ length: 5 }, (_, index) => (row?.[index]?.Rate ?? 1000) / 10)), ignoresDeathRate: death.svals?.[0]?.IgnoreDeathRate === 1 } : undefined;
  const distribution = value.npDistribution ?? value.npSvts?.find((svt) => svt.svtId === servantId)?.damage ?? [];
  const warnings = value.functions.filter((f) => f !== func && !(f === death && deathValid)).map((f) => `${f.funcType} (${f.funcTargetType})`);
  const certainDamage = rows(func).every((row) => row?.every((item) => (item.Rate ?? 1000) >= 1000));
  const supported = ordinary && certainDamage && specialValid && deathValid && ["1", "2", "3"].includes(value.card) && distribution.length > 0 && distribution.reduce((sum, hit) => sum + hit, 0) === 100 && multipliers.every((row) => row.every((n) => n > 0)) && value.npGain.np.length >= 5;
  return { id: value.id, name: value.name, card: value.card === "1" ? "arts" : value.card === "3" ? "quick" : "buster", target: func?.funcTargetType === "enemyAll" ? "all" : "single", multipliers, distribution, npGain: value.npGain.np.slice(0, 5), supported, ignoresDefense: func?.funcType === "damageNpPierce", ...(specialDamage ? { specialDamage } : {}), ...(instantDeath ? { instantDeath } : {}), warnings: [...(!supported ? ["이 보구의 가변·복합 피해식 또는 특수 즉사 조건은 계산할 수 없습니다."] : []), ...(specialDamage ? [`특성 #${specialDamage.trait} 특공은 적별 적용 조건을 직접 확인해 선택하세요. 특공 버프와 별도로 곱합니다.`] : []), ...(instantDeath ? [`${instantDeath.timing === "before" ? "피해 전" : "피해 후"} 즉사: 적 즉사율·즉사 내성을 확인하세요. 미확인·확률 즉사의 처치와 환급은 보장하지 않습니다.`] : []), ...(warnings.length ? [`자동 적용하지 않는 보구 효과: ${warnings.join(", ")}. 버프·보구 후 충전에 직접 반영하세요.`] : [])] };
}
export function normalizeFgoBattle(region: FgoRegion, rawServant: unknown, rawEquip: unknown = null): FgoBattleData {
  const servant = parse(servantSchema, rawServant);
  const equip = rawEquip === null ? null : parse(base, rawEquip);
  if (!["normal", "heroine"].includes(servant.type) || (equip && equip.type !== "servantEquip")) throw failure();
  return { region, servant: { id: servant.id, name: servant.name, className: servant.className, attribute: servant.attribute, atkGrowth: servant.atkGrowth, noblePhantasms: servant.noblePhantasms.map((value) => normalizeNp(value, servant.id)) }, equip: equip && { id: equip.id, name: equip.name, atkGrowth: equip.atkGrowth }, sourceUrl: `https://api.atlasacademy.io/nice/${region}/servant/${servant.id}` };
}
export async function getFgoBattle(region: FgoRegion, servantId: number, craftEssenceId?: number): Promise<FgoBattleData> {
  z.enum(FGO_REGIONS).parse(region); id.parse(servantId); if (craftEssenceId !== undefined) id.parse(craftEssenceId);
  const [servant, equip] = await Promise.all([fetchJson(`https://api.atlasacademy.io/nice/${region}/servant/${servantId}`, 8_000_000), craftEssenceId ? fetchJson(`https://api.atlasacademy.io/nice/${region}/equip/${craftEssenceId}`, 4_000_000) : Promise.resolve(null)]);
  const result = normalizeFgoBattle(region, servant, equip);
  if (result.servant.id !== servantId || (craftEssenceId && result.equip?.id !== craftEssenceId)) throw failure();
  return result;
}
