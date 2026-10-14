import { describe, expect, it } from "vitest";
import { MAX_CAREER_IMAGE_BYTES, validateCareerImage } from "./assets";
describe("career image validation", () => {
  it.each([
    ["image/png", [137,80,78,71,13,10,26,10]],
    ["image/jpeg", [255,216,255,224]],
    ["image/gif", [...Buffer.from("GIF89a")]],
    ["image/webp", [...Buffer.from("RIFF0000WEBP")]],
  ])("checks the signature of %s", (type, bytes) => {
    expect(validateCareerImage(new Uint8Array(bytes), type)).toBe(type);
    expect(() => validateCareerImage(new Uint8Array([60,115,99,114]), type)).toThrow();
  });
  it("rejects SVG, disguised images, empty and oversized uploads", () => {
    expect(() => validateCareerImage(Buffer.from("<svg/>"), "image/svg+xml")).toThrow();
    expect(() => validateCareerImage(new Uint8Array([255,216,255]), "image/png")).toThrow();
    expect(() => validateCareerImage(new Uint8Array(), "image/png")).toThrow();
    expect(() => validateCareerImage(new Uint8Array(MAX_CAREER_IMAGE_BYTES + 1), "image/png")).toThrow();
  });
});
