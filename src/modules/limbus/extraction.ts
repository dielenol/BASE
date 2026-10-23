import type { LimbusCatalog } from "./types";

export const LIMBUS_EXTRACTION_SOURCES = {
  rules: "https://github.com/eldritchtools/limbus/blob/9d77e15b7d6d1db467d05f3bc517472326cb8550/src/app/extraction-simulator/page.js#L300-L362",
  pool: "https://github.com/eldritchtools/limbus-assets/tree/8a6b896873d281adfb21bc79907625dc7079ec3b/data",
  ideality: "https://store.steampowered.com/news/app/1973530/view/3685678897893653591",
  idealityImage: "https://clan.fastly.steamstatic.com/images/43587230/c9b9ecdd5a93140453ccef7a2f5f3eb97d8daef2.png",
  guide: "https://limbuscompany.wiki.gg/wiki/Extraction#Pity_System_(Yisang_/_Ideality)",
} as const;

export const EXTRACTION_POOL_DATE = "2026-10-23";
export const MAX_EXTRACTION_DRAWS = 1_000;
export const MAX_EXTRACTION_EGOS = 200;

// Explicit allowlists preserve the snapshot's extractable/event/reward metadata,
// which the display catalog does not contain. New catalog items are never silently included.
const STANDARD_IDENTITY_IDS = new Set("10101 10102 10103 10104 10106 10107 10108 10109 10112 10113 10115 10116 10201 10202 10203 10204 10205 10206 10209 10212 10213 10214 10215 10301 10302 10303 10304 10305 10306 10309 10310 10311 10313 10314 10315 10401 10402 10403 10405 10406 10407 10408 10412 10413 10415 10416 10501 10502 10503 10504 10505 10506 10507 10509 10510 10511 10512 10601 10602 10603 10604 10605 10606 10608 10610 10612 10613 10614 10616 10701 10702 10703 10704 10705 10706 10707 10708 10710 10714 10716 10801 10802 10803 10804 10805 10806 10808 10809 10810 10812 10814 10816 10901 10902 10903 10904 10905 10906 10907 10908 10909 10910 10911 10912 10914 10916 10917 11001 11002 11003 11004 11005 11006 11008 11010 11011 11012 11013 11015 11016 11101 11102 11103 11104 11106 11108 11109 11110 11111 11114 11115 11201 11202 11203 11205 11206 11207 11209 11210 11211 11212 11214".split(" "));
const STANDARD_EGO_IDS = new Set("20103 20104 20107 20203 20204 20208 20210 20303 20305 20310 20403 20404 20407 20503 20603 20606 20704 20707 20708 20803 20807 20905 20908 20909 21004 21006 21103 21203 21205 21210".split(" "));
const WALPURGIS_IDENTITY_IDS = new Set("10110 10207 10216 10307 10312 10410 10414 10514 10607 10611 10711 10813 10913 11009 11107 11213 11216".split(" "));
const WALPURGIS_EGO_IDS = new Set("20109 20309 20505 20806 20906 21009 21108 21207".split(" "));

export type ExtractionTarget = { kind: "identity" | "ego"; id: string };
export type ExtractionRates = { ego: number; identity3: number; identity2: number; identity1: number; other: number };
export type ExtractionIdentity = { id: string; rarity: number; featured: boolean };
export type ExtractionEgo = { id: string; featured: boolean };
export type ExtractionPreset = "standard" | "featured" | "featured-announcer" | "walpurgis";
export type ExtractionBanner = {
  identities: ExtractionIdentity[];
  egos: ExtractionEgo[];
  rates: ExtractionRates;
  depletedRates: ExtractionRates;
  featuredShare: number;
  guaranteeTenth: boolean;
  ideality: boolean;
  exchangeTargetKeys: string[];
};
export type BannerExtractionInput = {
  banner: ExtractionBanner;
  target: ExtractionTarget;
  ownedEgoIds: readonly string[];
  draws: number;
  mode: "single" | "deca";
  initialIdeality: number;
  useExchange: boolean;
  lunacy: number;
};
export type BannerExtractionResult = { valid: false; errors: string[] } | {
  valid: true;
  errors: [];
  alreadyOwned: boolean;
  directProbability: number;
  exchangeProbability: number;
  successProbability: number;
  missProbability: number;
  initialTargetRate: number;
  guaranteedTargetRate: number;
  remainingEgos: number;
  remainingFeaturedEgos: number;
  exchangeAfterDraws: number | null;
  idealityAfterDraws: number;
  lunacyCost: number;
  lunacyShortage: number;
  affordableDraws: number;
};

export const extractionTargetKey = (target: ExtractionTarget) => `${target.kind}:${target.id}`;

/** Rule templates, not a live banner feed. Featured pools are deliberately empty until configured. */
export function createExtractionBanner(catalog: LimbusCatalog, preset: ExtractionPreset): ExtractionBanner {
  const walpurgis = preset === "walpurgis";
  const other = walpurgis || preset === "featured-announcer" ? 0.013 : 0;
  return {
    identities: catalog.identities.filter((entry) => STANDARD_IDENTITY_IDS.has(entry.id) || (walpurgis && WALPURGIS_IDENTITY_IDS.has(entry.id))).map((entry) => ({ id: entry.id, rarity: entry.rarity, featured: false })),
    egos: catalog.egos.filter((entry) => STANDARD_EGO_IDS.has(entry.id) || (walpurgis && WALPURGIS_EGO_IDS.has(entry.id))).map((entry) => ({ id: entry.id, featured: false })),
    rates: { ego: 0.013, identity3: 0.029, identity2: 0.128, identity1: 0.83 - other, other },
    depletedRates: { ego: 0, identity3: 0.03, identity2: 0.13, identity1: 0.84 - other, other },
    featuredShare: 0.5,
    guaranteeTenth: true,
    ideality: preset !== "standard",
    exchangeTargetKeys: [],
  };
}

function rateErrors(rates: ExtractionRates, label: string) {
  const values = Object.values(rates);
  if (values.length !== 5 || values.some((value) => !Number.isFinite(value) || value < 0 || value > 1)) return [`${label} 확률은 각각 0~100%여야 합니다.`];
  return Math.abs(values.reduce((sum, value) => sum + value, 0) - 1) > 1e-9 ? [`${label} 확률 합계는 100%여야 합니다.`] : [];
}

function guaranteedRates(rates: ExtractionRates): ExtractionRates {
  return { ...rates, identity2: rates.identity2 + rates.identity1, identity1: 0 };
}

/** Allocate a bucket to the available featured/off-banner groups, then uniformly within each group. */
function groupRates(rate: number, featured: number, other: number, featuredShare: number): [number, number] {
  if (!featured) return [0, other ? rate : 0];
  if (!other) return [rate, 0];
  return [rate * featuredShare, rate * (1 - featuredShare)];
}

function identityTargetRate(banner: ExtractionBanner, target: ExtractionIdentity | undefined, rates: ExtractionRates) {
  if (!target) return 0;
  const pool = banner.identities.filter((entry) => entry.rarity === target.rarity);
  const featured = pool.filter((entry) => entry.featured).length;
  const other = pool.length - featured;
  const bucket = target.rarity === 3 ? rates.identity3 : target.rarity === 2 ? rates.identity2 : rates.identity1;
  const [featuredRate, otherRate] = groupRates(bucket, featured, other, banner.featuredShare);
  return target.featured ? featuredRate / featured : otherRate / other;
}

function validateExtraction(input: BannerExtractionInput): string[] {
  const { banner, target, draws, mode, initialIdeality, lunacy, useExchange } = input;
  const errors = [...rateErrors(banner.rates, "일반"), ...rateErrors(banner.depletedRates, "E.G.O 소진 후")];
  if (banner.depletedRates.ego !== 0) errors.push("E.G.O 소진 후 E.G.O 확률은 0%여야 합니다.");
  if (!Number.isFinite(banner.featuredShare) || banner.featuredShare < 0 || banner.featuredShare > 1) errors.push("픽업군 비중은 0~100%여야 합니다.");
  if (!Number.isInteger(draws) || draws < 0 || draws > MAX_EXTRACTION_DRAWS) errors.push(`추출 횟수는 0~${MAX_EXTRACTION_DRAWS.toLocaleString("ko-KR")}회 정수여야 합니다.`);
  if (mode !== "single" && mode !== "deca") errors.push("추출 방식을 선택하세요.");
  if (mode === "deca" && draws % 10 !== 0) errors.push("10연차는 추출 횟수를 10회 단위로 입력하세요.");
  if (!Number.isSafeInteger(initialIdeality) || initialIdeality < 0 || initialIdeality > 1_000_000) errors.push("기존 이상은 0~1,000,000 정수여야 합니다.");
  if (!Number.isSafeInteger(lunacy) || lunacy < 0 || lunacy > 1_000_000_000) errors.push("광기 예산이 올바르지 않습니다.");
  if (banner.egos.length > MAX_EXTRACTION_EGOS || banner.identities.length > 2_000) errors.push("추출 풀이 계산 한도를 초과했습니다.");
  if (new Set(banner.egos.map((entry) => entry.id)).size !== banner.egos.length || new Set(banner.identities.map((entry) => entry.id)).size !== banner.identities.length) errors.push("추출 풀에 중복 대상이 있습니다.");
  if (banner.identities.some((entry) => ![1, 2, 3].includes(entry.rarity)) || [...banner.egos, ...banner.identities].some((entry) => !entry.id)) errors.push("추출 풀 대상이 올바르지 않습니다.");
  const owned = new Set(input.ownedEgoIds);
  const alreadyOwned = target.kind === "ego" && owned.has(target.id);
  if (!alreadyOwned && !(target.kind === "identity" ? banner.identities : banner.egos).some((entry) => entry.id === target.id)) errors.push("목표가 설정한 추출 풀에 없습니다. 게임 내 출현 목록을 확인하세요.");
  const activeTables = [banner.depletedRates, ...(banner.egos.some((entry) => !owned.has(entry.id)) ? [banner.rates] : [])];
  for (const rarity of [1, 2, 3]) {
    const needsBucket = activeTables.some((rates) => (rarity === 3 ? rates.identity3 : rarity === 2 ? rates.identity2 + (mode === "deca" && banner.guaranteeTenth ? rates.identity1 : 0) : rates.identity1) > 0);
    if (needsBucket && !banner.identities.some((entry) => entry.rarity === rarity)) errors.push(`${"0".repeat(rarity)} 인격의 확률이 있지만 해당 추출 풀이 비어 있습니다.`);
  }
  if (!banner.ideality && initialIdeality !== 0) errors.push("통상 추출은 이상을 적립하거나 이월하지 않습니다.");
  if (useExchange && (!banner.ideality || !banner.exchangeTargetKeys.includes(extractionTargetKey(target)))) errors.push("이상 교환은 이 배너의 교환 목록에 있는 목표만 사용할 수 있습니다.");
  return errors;
}

/**
 * Exact failure-mass DP over remaining featured/off-banner E.G.O counts.
 * Equal-weight members within a group are exchangeable, so no 2^N subset enumeration is needed.
 * The identity table switches only after the last E.G.O is acquired, including inside a 10-pull.
 */
export function calculateBannerExtraction(input: BannerExtractionInput): BannerExtractionResult {
  const errors = validateExtraction(input);
  if (errors.length) return { valid: false, errors };
  const { banner, target, draws, mode, initialIdeality, lunacy, useExchange } = input;
  const owned = new Set(input.ownedEgoIds);
  const remaining = banner.egos.filter((entry) => !owned.has(entry.id));
  const featured = remaining.filter((entry) => entry.featured).length;
  const other = remaining.length - featured;
  const targetEgo = target.kind === "ego" ? remaining.find((entry) => entry.id === target.id) : undefined;
  const targetIdentity = target.kind === "identity" ? banner.identities.find((entry) => entry.id === target.id) : undefined;
  const identityRates = [banner.depletedRates, banner.rates].map((rates) => [identityTargetRate(banner, targetIdentity, rates), identityTargetRate(banner, targetIdentity, guaranteedRates(rates))]);
  const alreadyOwned = target.kind === "ego" && owned.has(target.id);
  const exchangeAfterDraws = banner.ideality && banner.exchangeTargetKeys.includes(extractionTargetKey(target)) ? Math.max(0, 200 - initialIdeality) : null;
  const targetRate = (f: number, o: number, guaranteed: boolean) => {
    const base = f + o ? banner.rates : banner.depletedRates;
    const rates = guaranteed ? guaranteedRates(base) : base;
    if (!targetEgo) return identityRates[f + o ? 1 : 0][guaranteed ? 1 : 0];
    const [featuredRate, otherRate] = groupRates(rates.ego, f, o, banner.featuredShare);
    return targetEgo.featured ? (f ? featuredRate / f : 0) : (o ? otherRate / o : 0);
  };
  let directProbability = 0;
  if (!alreadyOwned && draws === 1) {
    directProbability = targetRate(featured, other, false);
  } else if (!alreadyOwned && draws > 1) {
    const width = other + 1;
    let current = new Float64Array((featured + 1) * width);
    let next = new Float64Array(current.length);
    // A state's probabilities depend on the remaining pool and tenth-pull rule,
    // never on the draw number. Keep these allocations outside the DP hot loop.
    const transitions = (guaranteed: boolean) => {
      const success = new Float64Array(current.length);
      const nextFeatured = new Float64Array(current.length);
      const nextOther = new Float64Array(current.length);
      const stay = new Float64Array(current.length);
      // Only prepare states reachable before the last draw.
      for (let f = Math.max(0, featured - draws + 1); f <= featured; f++) for (let o = Math.max(0, featured + other - f - draws + 1); o <= other; o++) {
        const index = f * width + o;
        const rates = f + o ? banner.rates : banner.depletedRates;
        const [featuredRate, otherRate] = groupRates(rates.ego, f, o, banner.featuredShare);
        const successRate = targetRate(f, o, guaranteed);
        const featuredSuccess = targetEgo?.featured ? successRate : 0;
        const otherSuccess = targetEgo && !targetEgo.featured ? successRate : 0;
        success[index] = successRate;
        nextFeatured[index] = featuredRate - featuredSuccess;
        nextOther[index] = otherRate - otherSuccess;
        stay[index] = Math.max(0, 1 - successRate - nextFeatured[index] - nextOther[index]);
      }
      return { success, nextFeatured, nextOther, stay };
    };
    const normal = transitions(false);
    // Only create a second table if the guarantee can change the target rate.
    const guaranteed = mode === "deca" && banner.guaranteeTenth && draws >= 10 && identityRates.some(([normalRate, guaranteedRate]) => normalRate !== guaranteedRate) ? transitions(true) : normal;
    current[featured * width + other] = 1;
    for (let draw = 1; draw <= draws; draw++) {
      next.fill(0);
      const rates = draw % 10 === 0 ? guaranteed : normal;
      for (let f = 0; f <= featured; f++) for (let o = 0; o <= other; o++) {
        const index = f * width + o;
        const mass = current[index];
        if (!mass) continue;
        directProbability += mass * rates.success[index];
        if (f && rates.nextFeatured[index] > 0) next[(f - 1) * width + o] += mass * rates.nextFeatured[index];
        if (o && rates.nextOther[index] > 0) next[f * width + o - 1] += mass * rates.nextOther[index];
        next[index] += mass * rates.stay[index];
      }
      [current, next] = [next, current];
    }
  }
  directProbability = Math.min(1, Math.max(0, directProbability));
  const exchangeProbability = !alreadyOwned && useExchange && exchangeAfterDraws !== null && draws >= exchangeAfterDraws ? 1 - directProbability : 0;
  const successProbability = alreadyOwned ? 1 : Math.min(1, directProbability + exchangeProbability);
  const affordable = Math.floor(lunacy / 130);
  return {
    valid: true, errors: [], alreadyOwned, directProbability, exchangeProbability, successProbability,
    missProbability: 1 - successProbability,
    initialTargetRate: alreadyOwned ? 0 : targetRate(featured, other, false),
    guaranteedTargetRate: alreadyOwned ? 0 : targetRate(featured, other, banner.guaranteeTenth),
    remainingEgos: remaining.length, remainingFeaturedEgos: featured, exchangeAfterDraws,
    idealityAfterDraws: banner.ideality ? initialIdeality + draws : 0,
    lunacyCost: draws * 130, lunacyShortage: Math.max(0, draws * 130 - lunacy),
    affordableDraws: mode === "deca" ? Math.floor(affordable / 10) * 10 : affordable,
  };
}
