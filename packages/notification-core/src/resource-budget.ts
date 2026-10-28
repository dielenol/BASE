export type BackgroundBudgetDecision = {
  allowed: boolean;
  reason: "local" | "within_budget" | "configuration_missing" | "configuration_unsafe" | "usage_unavailable" | "budget_exhausted" | "project_mismatch";
  retryAfterMs: number;
  usedCuHours?: number;
  limitCuHours?: number;
  periodEnd?: string;
};

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const MONTHLY_BACKGROUND_CU_HOURS = 70;
const SUCCESS_CACHE_MS = 5 * MINUTE_MS;
const FAILURE_CACHE_MS = MINUTE_MS;

type CachedDecision = {
  decision: BackgroundBudgetDecision;
  fetchedAt: number;
  expiresAt: number;
};

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finiteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isoTimestamp(value: unknown) {
  if (typeof value !== "string") return NaN;
  const parts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-](\d{2}):(\d{2}))$/.exec(value);
  if (!parts) return NaN;
  const [, year, month, day, hour, minute, second, offsetHour = "0", offsetMinute = "0"] = parts;
  const date = new Date(`${year}-${month}-${day}T00:00:00Z`);
  if (date.getUTCFullYear() !== Number(year) || date.getUTCMonth() + 1 !== Number(month)
    || date.getUTCDate() !== Number(day) || Number(hour) > 23 || Number(minute) > 59
    || Number(second) > 59 || Number(offsetHour) > 23 || Number(offsetMinute) > 59) return NaN;
  return Date.parse(value);
}

function unpooledHost(host: string) {
  const [endpoint, ...domain] = host.toLowerCase().split(".");
  return [endpoint.replace(/-pooler$/, ""), ...domain].join(".");
}

function denied(reason: BackgroundBudgetDecision["reason"]): BackgroundBudgetDecision {
  return { allowed: false, reason, retryAfterMs: reason === "usage_unavailable" ? FAILURE_CACHE_MS : SUCCESS_CACHE_MS };
}

export function createBackgroundBudgetGuard(
  configuration: { databaseUrl: string; apiKey?: string; projectId?: string },
  dependencies: { fetch?: typeof fetch; now?: () => number } = {},
): () => Promise<BackgroundBudgetDecision> {
  const request = dependencies.fetch ?? globalThis.fetch;
  const clock = dependencies.now ?? Date.now;
  let databaseHost: string | undefined;
  try {
    const database = new URL(configuration.databaseUrl);
    if (["postgres:", "postgresql:"].includes(database.protocol)) databaseHost = database.hostname;
  } catch { /* Invalid configuration remains closed without exposing the URL. */ }
  const local = databaseHost !== undefined && ["localhost", "127.0.0.1", "[::1]", "::1"].includes(databaseHost);
  const projectId = configuration.projectId?.trim();
  const apiKey = configuration.apiKey?.trim();
  const configured = databaseHost && apiKey && projectId && /^[a-zA-Z0-9_-]+$/.test(projectId);
  let cached: CachedDecision | undefined;
  let inFlight: Promise<CachedDecision> | undefined;

  function now() {
    try { return clock(); } catch { return NaN; }
  }

  async function inspect(): Promise<CachedDecision> {
    const unavailable = (): CachedDecision => {
      const fetchedAt = now();
      return { decision: denied("usage_unavailable"), fetchedAt, expiresAt: fetchedAt + FAILURE_CACHE_MS };
    };
    try {
      const signal = AbortSignal.timeout(5_000);
      const options = { headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" }, signal, cache: "no-store" as const, redirect: "error" as const };
      const base = `https://console.neon.tech/api/v2/projects/${projectId}`;
      const [projectResponse, endpointsResponse] = await Promise.all([
        request(base, options), request(`${base}/endpoints`, options),
      ]);
      if (!projectResponse.ok || !endpointsResponse.ok) return unavailable();
      const [projectBody, endpointsBody]: unknown[] = await Promise.all([
        projectResponse.json(), endpointsResponse.json(),
      ]);
      const fetchedAt = now();
      const failure = (reason: "project_mismatch" | "configuration_unsafe" | "usage_unavailable"): CachedDecision => ({
        decision: denied(reason), fetchedAt, expiresAt: fetchedAt + FAILURE_CACHE_MS,
      });
      if (!Number.isFinite(fetchedAt) || !record(projectBody) || !record(projectBody.project)
        || !record(endpointsBody) || !Array.isArray(endpointsBody.endpoints)
        || endpointsBody.endpoints.length === 0) return failure("usage_unavailable");
      const project = projectBody.project;
      if (project.id !== projectId) return failure("project_mismatch");
      const usedSeconds = project.compute_time_seconds;
      const start = isoTimestamp(project.consumption_period_start);
      const end = isoTimestamp(project.consumption_period_end);
      const totalDays = (end - start) / DAY_MS;
      if (!finiteNumber(usedSeconds) || usedSeconds < 0 || !Number.isFinite(totalDays)
        || totalDays < 1 || totalDays > 32 || fetchedAt < start || fetchedAt >= end) return failure("usage_unavailable");

      let aggregateMaxCu = 0;
      let matchesDatabase = false;
      for (const endpoint of endpointsBody.endpoints) {
        if (!record(endpoint)) return failure("usage_unavailable");
        if (endpoint.project_id !== projectId) return failure("project_mismatch");
        if (typeof endpoint.id !== "string" || endpoint.id.length === 0
          || typeof endpoint.host !== "string" || !/^[a-zA-Z0-9.-]+$/.test(endpoint.host)
          || !finiteNumber(endpoint.autoscaling_limit_max_cu) || endpoint.autoscaling_limit_max_cu <= 0
          || typeof endpoint.disabled !== "boolean"
          || !finiteNumber(endpoint.suspend_timeout_seconds) || !Number.isInteger(endpoint.suspend_timeout_seconds)
          || endpoint.suspend_timeout_seconds < -1) return failure("usage_unavailable");
        // An automatic wake must not leave compute running beyond the five-minute
        // tail assumed by the monthly model. Zero is Neon's plan default (Free: 300s).
        if (endpoint.suspend_timeout_seconds === -1 || endpoint.suspend_timeout_seconds > 300) return failure("configuration_unsafe");
        matchesDatabase ||= unpooledHost(endpoint.host) === unpooledHost(databaseHost!);
        // Include disabled endpoints too: enabling one must not silently remove its reserve.
        aggregateMaxCu += endpoint.autoscaling_limit_max_cu;
      }
      if (!matchesDatabase) return failure("project_mismatch");
      if (!Number.isFinite(aggregateMaxCu)) return failure("usage_unavailable");

      const elapsedDays = Math.floor((fetchedAt - start) / DAY_MS);
      const limitCuHours = Math.min(MONTHLY_BACKGROUND_CU_HOURS,
        MONTHLY_BACKGROUND_CU_HOURS * Math.min(elapsedDays + 1, totalDays) / totalDays);
      const usedCuHours = usedSeconds / 3_600;
      // Neon documents these metrics as approximate and up to one hour behind.
      // Reserve every endpoint's maximum CU for that lag plus our five-minute
      // cache. This limits automatic work; it is not a metered billing guarantee.
      const effectiveUsage = usedCuHours + aggregateMaxCu * 65 / 60;
      const allowed = effectiveUsage < limitCuHours;
      const decision: BackgroundBudgetDecision = {
        allowed, reason: allowed ? "within_budget" : "budget_exhausted",
        retryAfterMs: allowed ? 0 : effectiveUsage >= MONTHLY_BACKGROUND_CU_HOURS ? 60 * MINUTE_MS : SUCCESS_CACHE_MS,
        usedCuHours, limitCuHours, periodEnd: new Date(end).toISOString(),
      };
      return { decision, fetchedAt, expiresAt: Math.min(fetchedAt + SUCCESS_CACHE_MS, end) };
    } catch { return unavailable(); }
  }

  return async () => {
    if (local) return { allowed: true, reason: "local", retryAfterMs: 0 };
    if (!configured) return denied("configuration_missing");
    const at = now();
    if (!Number.isFinite(at)) return denied("usage_unavailable");
    if (cached && at >= cached.fetchedAt && at < cached.expiresAt) return { ...cached.decision };
    inFlight ??= inspect();
    const pending = inFlight;
    try {
      cached = await pending;
      return { ...cached.decision };
    } finally {
      if (inFlight === pending) inFlight = undefined;
    }
  };
}
