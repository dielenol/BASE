import "server-only";

type AuthCallbackSideEffect = "restore_calendar_authorization";

type AuthErrorWithMetadata = Error & {
  type?: unknown;
  cause?: unknown;
};

type ErrorMetadata = {
  errorName: string;
  errorCode?: string;
  errorStack?: string;
};

const MAX_STACK_LENGTH = 4_000;

export async function runAuthCallbackSideEffect(
  step: AuthCallbackSideEffect,
  operation: () => Promise<unknown>,
) {
  try {
    await operation();
    return true;
  } catch (error) {
    writeAuthError("auth_callback_side_effect_failed", error, { step });
    return false;
  }
}

export function reportAuthJsError(error: Error) {
  const authError = error as AuthErrorWithMetadata;
  const cause = readCause(authError.cause);

  writeAuthError("auth_error", cause?.error ?? error, {
    errorType: typeof authError.type === "string" ? authError.type : error.name,
    provider: cause?.provider,
  });
}

function writeAuthError(
  message: "auth_callback_side_effect_failed" | "auth_error",
  error: unknown,
  details: Record<string, string | undefined>,
) {
  if (process.env.NODE_ENV === "test") return;

  console.error(JSON.stringify({
    level: "error",
    message,
    ...details,
    ...readErrorMetadata(error),
    region: process.env.VERCEL_REGION ?? "local",
  }));
}

function readCause(cause: unknown) {
  if (!cause || typeof cause !== "object") return undefined;

  const value = cause as { err?: unknown; provider?: unknown };
  return {
    error: value.err,
    provider: typeof value.provider === "string" ? value.provider : undefined,
  };
}

function readErrorMetadata(error: unknown): ErrorMetadata {
  if (!(error instanceof Error)) {
    return {
      errorName: "UnknownError",
      errorCode: "NON_ERROR_THROWN",
    };
  }

  const stackFrames = error.stack
    ?.split("\n")
    .filter((line) => /^\s*at\s/.test(line))
    .slice(0, 8)
    .join("\n")
    .slice(0, MAX_STACK_LENGTH);

  return {
    errorName: error.name,
    errorCode: readSafeErrorCode(error),
    errorStack: stackFrames || undefined,
  };
}

function readSafeErrorCode(error: Error) {
  if (error.message === "TOKEN_ENCRYPTION_KEY is not configured.") {
    return "TOKEN_ENCRYPTION_KEY_NOT_CONFIGURED";
  }
  if (error.message === "TOKEN_ENCRYPTION_KEY must be a base64-encoded 32-byte key.") {
    return "TOKEN_ENCRYPTION_KEY_INVALID";
  }

  const directCode = readCodeProperty(error);
  if (directCode) return directCode;

  const cause = error.cause;
  return cause && typeof cause === "object" ? readCodeProperty(cause) : undefined;
}

function readCodeProperty(value: object) {
  const code = (value as { code?: unknown }).code;
  return typeof code === "string" && /^[A-Za-z0-9_:-]{1,64}$/.test(code)
    ? code
    : undefined;
}
