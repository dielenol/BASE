import "server-only";

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

import { requireEnv } from "@/lib/env";

const VERSION = "v1";

function readKey(variable: "TOKEN_ENCRYPTION_KEY" | "BACKUP_ENCRYPTION_KEY") {
  const raw = requireEnv(variable);
  const decoded = Buffer.from(raw, "base64");

  if (decoded.byteLength !== 32) {
    throw new Error(`${variable} must be a base64-encoded 32-byte key.`);
  }

  return decoded;
}

export function encryptSecret(
  value: string,
  variable: "TOKEN_ENCRYPTION_KEY" | "BACKUP_ENCRYPTION_KEY" =
    "TOKEN_ENCRYPTION_KEY",
) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", readKey(variable), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [VERSION, iv, tag, encrypted]
    .map((part) => (typeof part === "string" ? part : part.toString("base64url")))
    .join(".");
}

export function decryptSecret(
  value: string,
  variable: "TOKEN_ENCRYPTION_KEY" | "BACKUP_ENCRYPTION_KEY" =
    "TOKEN_ENCRYPTION_KEY",
) {
  const [version, ivValue, tagValue, encryptedValue] = value.split(".");

  if (version !== VERSION || !ivValue || !tagValue || !encryptedValue) {
    throw new Error("Unsupported encrypted value format.");
  }

  const decipher = createDecipheriv(
    "aes-256-gcm",
    readKey(variable),
    Buffer.from(ivValue, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tagValue, "base64url"));

  return Buffer.concat([
    decipher.update(Buffer.from(encryptedValue, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

export function sha256(value: string | Buffer) {
  return createHash("sha256").update(value).digest("hex");
}

export function timingSafeSecretHash(value: string) {
  return sha256(`life-os:${value}`);
}

export function createWebhookToken(channelId: string) {
  return createHmac("sha256", requireEnv("GOOGLE_WEBHOOK_SECRET"))
    .update(channelId)
    .digest("base64url");
}

export function safeEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return (
    leftBuffer.byteLength === rightBuffer.byteLength &&
    timingSafeEqual(leftBuffer, rightBuffer)
  );
}
