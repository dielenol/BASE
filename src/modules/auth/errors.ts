import { PublicHttpError } from "@/lib/errors";

export const GOOGLE_REAUTH_REQUIRED_CODE = "GOOGLE_REAUTH_REQUIRED";
export const GOOGLE_REAUTH_REQUIRED_MESSAGE =
  "Google Calendar 권한이 만료되었습니다. Google 권한을 다시 연결해주세요.";

const legacyReauthorizationErrors = [
  "google token refresh failed: invalid_grant",
  "google refresh token is missing",
];

export class GoogleReauthorizationRequiredError extends PublicHttpError {
  constructor(public readonly reason: string) {
    super(409, GOOGLE_REAUTH_REQUIRED_CODE, GOOGLE_REAUTH_REQUIRED_MESSAGE);
    this.name = "GoogleReauthorizationRequiredError";
  }
}

export class GoogleTokenRefreshError extends PublicHttpError {
  constructor() {
    super(
      502,
      "GOOGLE_TOKEN_REFRESH_FAILED",
      "Google Calendar 인증을 갱신하지 못했습니다. 잠시 후 다시 시도해주세요.",
    );
    this.name = "GoogleTokenRefreshError";
  }
}

export function isGoogleReauthorizationRequiredError(
  error: unknown,
): error is GoogleReauthorizationRequiredError {
  return error instanceof GoogleReauthorizationRequiredError;
}

export function isGoogleReauthorizationFailureMessage(message: string | null) {
  if (!message) return false;
  const normalized = message.toLowerCase();
  return message === GOOGLE_REAUTH_REQUIRED_MESSAGE
    || legacyReauthorizationErrors.some((marker) => normalized.includes(marker));
}
