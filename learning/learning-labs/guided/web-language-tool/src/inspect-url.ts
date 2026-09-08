import { pathToFileURL } from "node:url";
export type Inspection = {
  url: string;
  status: number;
  headersMs: number;
  contentType: string | null;
  contentLength: string | null;
};
export function parseTarget(raw: string): URL {
  const target = new URL(raw);
  if (!["https:", "http:"].includes(target.protocol))
    throw new Error("http 또는 https URL만 허용합니다.");
  if (target.username || target.password)
    throw new Error("URL 사용자 정보는 허용하지 않습니다.");
  return target;
}
export async function inspect(
  raw: string,
  timeoutMs = 3000,
): Promise<Inspection> {
  const target = parseTarget(raw);
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30000)
    throw new Error("timeoutMs는 1..30000 정수입니다.");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const begin = performance.now();
  try {
    const response = await fetch(target, {
      method: "GET",
      redirect: "manual",
      signal: controller.signal,
    });
    // Measure headers only; cancel the unread body to release its connection and bound download size.
    const headersMs = performance.now() - begin;
    await response.body?.cancel();
    const printable = new URL(target);
    printable.search = "";
    printable.hash = "";
    return {
      url: printable.toString(),
      status: response.status,
      headersMs,
      contentType: response.headers.get("content-type"),
      contentLength: response.headers.get("content-length"),
    };
  } finally {
    clearTimeout(timer);
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const raw = process.argv[2];
  if (!raw) {
    console.error("사용법: node dist/inspect-url.js https://example.com");
    process.exitCode = 2;
  } else {
    try {
      parseTarget(raw);
    } catch {
      console.error("입력 오류: 사용자 정보 없는 http/https URL을 입력하세요.");
      process.exitCode = 2;
    }
    if (!process.exitCode)
      inspect(raw)
        .then((result) => console.log(JSON.stringify(result, null, 2)))
        .catch(() => {
          console.error("네트워크 실패: URL·서버 상태·3초 제한을 확인하세요.");
          process.exitCode = 1;
        });
  }
}
