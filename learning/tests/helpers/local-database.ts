const localHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
const allowedParameters = new Set(["application_name", "connect_timeout", "sslmode"]);

/** Validate before connecting, and use the returned URL to avoid parser ambiguity. */
export function requireLocalTestDatabaseUrl(databaseUrl: string): string {
  const invalidDatabase = () =>
    new Error(
      "DB 테스트는 로컬 PostgreSQL URL만 허용합니다. DB 이름은 _test 또는 _e2e로 끝나야 합니다. localhost, 127.0.0.1 또는 [::1]을 사용하고 연결 대상을 변경하는 query 옵션을 제거하세요.",
    );

  let url: URL;
  try {
    url = new URL(databaseUrl);
  } catch {
    throw invalidDatabase();
  }

  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !localHosts.has(url.hostname.toLowerCase()) ||
    !/_(test|e2e)$/.test(decodeURIComponent(url.pathname)) ||
    url.hash ||
    [...url.searchParams.keys()].some((parameter) => !allowedParameters.has(parameter))
  ) {
    throw invalidDatabase();
  }

  // Serialize credentials before the driver parses the connection string.
  return url.href;
}
