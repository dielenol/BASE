/** This adapter selects a dedicated learning database, never the Learning OS database. */
export function frontendDatabaseUrl(
  value = process.env.WORKSHOP_DATABASE_URL ??
    "postgresql://ax_owner:ax_local_password@127.0.0.1:54329/ax_learning_workshop",
  mode = process.env.WORKSHOP_DATABASE_MODE ?? "local",
  allowedHost = process.env.WORKSHOP_DEPLOY_DB_HOST ?? "",
) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("DB_URL_INVALID");
  }
  if (!["postgres:", "postgresql:"].includes(url.protocol))
    throw new Error("DB_PROTOCOL");
  if (mode === "local") {
    if (
      !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
      !/^\/ax_learning_workshop(?:_[a-z0-9_]+)?$/.test(url.pathname) ||
      url.search !== ""
    )
      throw new Error("LOCAL_WORKSHOP_DB_ONLY");
  } else {
    if (!["preview", "production"].includes(mode)) throw new Error("DB_MODE");
    if (!allowedHost.endsWith(".neon.tech") || url.hostname !== allowedHost)
      throw new Error("DEPLOY_DB_HOST");
    if (url.pathname !== `/ax_frontend_${mode}`)
      throw new Error("DEDICATED_DEPLOY_DB_ONLY");
    if (
      url.searchParams.get("sslmode") !== "verify-full" ||
      [...url.searchParams.keys()].some((key) => key !== "sslmode") ||
      url.searchParams.getAll("sslmode").length !== 1
    )
      throw new Error("DEPLOY_DB_TLS_REQUIRED");
  }
  return value;
}
