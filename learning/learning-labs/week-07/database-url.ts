export const defaultWorkshopUrl =
  "postgresql://ax_owner:ax_local_password@127.0.0.1:54329/ax_learning_workshop";

export function workshopDatabaseUrl(
  value = process.env.WORKSHOP_DATABASE_URL ?? defaultWorkshopUrl,
) {
  const url = new URL(value);
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
    !/^\/ax_learning_workshop(?:_[a-z0-9_]+)?$/.test(url.pathname)
  ) {
    throw new Error(
      "연습 DB만 허용합니다: localhost의 ax_learning_workshop 또는 ax_learning_workshop_ 접두사 DB를 사용하세요.",
    );
  }
  return value;
}
