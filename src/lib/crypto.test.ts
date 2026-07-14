import { beforeAll, describe, expect, it } from "vitest";

import { decryptSecret, encryptSecret } from "@/lib/crypto";

beforeAll(() => {
  process.env.DATABASE_URL = "postgresql://test:test@127.0.0.1:5432/life_os_test";
  process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
});

describe("secret encryption", () => {
  it("round-trips with authenticated encryption without exposing plaintext", () => {
    const plaintext = "refresh-token-sensitive-value";
    const ciphertext = encryptSecret(plaintext);
    expect(ciphertext).not.toContain(plaintext);
    expect(decryptSecret(ciphertext)).toBe(plaintext);
  });

  it("rejects tampered ciphertext", () => {
    const ciphertext = encryptSecret("secret");
    const tampered = `${ciphertext.slice(0, -1)}${ciphertext.endsWith("a") ? "b" : "a"}`;
    expect(() => decryptSecret(tampered)).toThrow();
  });
});
