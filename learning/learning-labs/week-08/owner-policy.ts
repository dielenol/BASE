export class AccessError extends Error {
  constructor(public readonly status: 401 | 403 | 503) {
    super(
      status === 401
        ? "로그인 필요"
        : status === 403
          ? "소유자만 접근할 수 있습니다"
          : "인증 설정 필요",
    );
  }
}

export function authorizeOwner(
  sessionUserId: string | null,
  configuredOwnerId: string | undefined,
) {
  if (!configuredOwnerId) throw new AccessError(503);
  if (!sessionUserId) throw new AccessError(401);
  if (sessionUserId !== configuredOwnerId) throw new AccessError(403);
  return sessionUserId;
}

/** A resource identifier is input; the owner is obtained from a verified session. */
export async function accessOwnedResource<T>(
  resolveSession: () => Promise<string | null>,
  ownerId: string | undefined,
  operation: (userId: string) => Promise<T>,
) {
  const userId = authorizeOwner(await resolveSession(), ownerId);
  return operation(userId);
}
