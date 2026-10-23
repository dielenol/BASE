import "server-only";
import { z } from "zod";
import { PublicHttpError } from "@/lib/errors";
import { fetchJson } from "./atlas";
import { FGO_REGIONS, type FgoRegion } from "./types";
import type { FgoBattleData, FgoBattleNp } from "./battle-types";

const id = z.number().int().positive().max(2_147_483_647);
const amount = z.number().int().nonnegative().max(2_000_000_000);
const values = z.array(z.object({ Value: z.number().finite().min(-2_000_000_000).max(2_000_000_000).optional(), Rate: amount.optional() })).max(20);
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
  const ordinary = damage.length === 1 && damage[0].funcType === "damageNp" && ["enemy", "enemyAll"].includes(damage[0].funcTargetType);
  const func = damage[0];
  const multipliers = [func?.svals, func?.svals2, func?.svals3, func?.svals4, func?.svals5].map((row) => Array.from({ length: 5 }, (_, index) => (row?.[index]?.Value ?? 0) / 1000));
  const distribution = value.npDistribution ?? value.npSvts?.find((svt) => svt.svtId === servantId)?.damage ?? [];
  const warnings = value.functions.filter((f) => f.funcType !== "damageNp").map((f) => `${f.funcType} (${f.funcTargetType})`);
  const supported = ordinary && ["1", "2", "3"].includes(value.card) && distribution.length > 0 && distribution.reduce((sum, hit) => sum + hit, 0) === 100 && multipliers.every((row) => row.every((n) => n > 0)) && value.npGain.np.length >= 5;
  return { id: value.id, name: value.name, card: value.card === "1" ? "arts" : value.card === "3" ? "quick" : "buster", target: func?.funcTargetType === "enemyAll" ? "all" : "single", multipliers, distribution, npGain: value.npGain.np.slice(0, 5), supported, warnings: [...(!supported ? ["일반 단일 피해 보구만 지원합니다. 이 보구의 특수 피해식은 계산할 수 없습니다."] : []), ...(warnings.length ? [`자동 적용하지 않는 보구 효과: ${warnings.join(", ")}. 버프·보구 후 충전에 직접 반영하세요.`] : [])] };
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
