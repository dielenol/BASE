import type { LimbusCatalog } from "./types";
import type { LimbusDeck } from "./workspace";

// Protocol reference: https://github.com/eldritchtools/limbus/blob/9d77e15b7d6d1db467d05f3bc517472326cb8550/src/app/lib/teamCodeEncoding.js
// A game team is 560 bits, base64 encoded, gzip compressed, then base64 encoded again.
export const TEAM_CODE_RANKS = ["ZAYIN", "TETH", "HE", "WAW", "ALEPH"] as const;

function fail(message: string): never { throw new Error(message); }
function bytesToBase64(bytes: Uint8Array) { return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join("")); }
function base64ToBytes(value: string) {
  if (!value || value.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) fail("올바른 Base64 게임 코드가 아닙니다.");
  const decoded = atob(value);
  if (btoa(decoded) !== value) fail("게임 코드의 Base64 인코딩이 올바르지 않습니다.");
  return Uint8Array.from(decoded, (character) => character.charCodeAt(0));
}
async function transform(bytes: Uint8Array, compress: boolean) {
  const stream = compress ? new CompressionStream("gzip") : new DecompressionStream("gzip");
  const source = new Blob([Uint8Array.from(bytes).buffer]).stream().pipeThrough(stream);
  const reader = source.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) break;
      length += result.value.length;
      if (length > 2_048) fail("지원하는 게임 코드 크기를 초과했습니다.");
      chunks.push(result.value);
    }
  } finally { await reader.cancel(); }
  const output = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { output.set(chunk, offset); offset += chunk.length; }
  return output;
}
function validateMembers(members: LimbusDeck["members"], catalog: LimbusCatalog) {
  if (members.length !== 12 || new Set(members.map((member) => member.sinnerId)).size !== 12) fail("게임 코드에는 수감자 12명이 필요합니다.");
  for (const member of members) {
    if (member.sinnerId < 1 || member.sinnerId > 12) fail("알 수 없는 수감자입니다.");
    const identity = catalog.identities.find((entry) => entry.id === member.identityId);
    if (!identity || identity.sinnerId !== member.sinnerId) fail(`${member.sinnerId}번 수감자의 인격이 카탈로그에 없습니다.`);
    const ranks = new Set<string>();
    for (const id of member.egoIds) {
      const ego = catalog.egos.find((entry) => entry.id === id);
      if (!ego || ego.sinnerId !== member.sinnerId) fail(`알 수 없는 E.G.O: ${id}`);
      if (!TEAM_CODE_RANKS.includes(ego.rank as typeof TEAM_CODE_RANKS[number]) || ranks.has(ego.rank)) fail("E.G.O 등급은 수감자마다 하나씩만 배치할 수 있습니다.");
      ranks.add(ego.rank);
    }
  }
}
function idBits(id: string, type: number, sinnerId: number) {
  const prefix = `${type}${String(sinnerId).padStart(2, "0")}`;
  const suffix = id.slice(3);
  const value = Number(suffix);
  if (!id.startsWith(prefix) || !/^\d{2,3}$/.test(suffix) || value < 1 || value > 127) fail(`지원하지 않는 게임 식별자: ${id}`);
  return value.toString(2).padStart(7, "0");
}

export async function encodeTeamCode(members: LimbusDeck["members"], catalog: LimbusCatalog): Promise<string> {
  validateMembers(members, catalog);
  const active = members.filter((member) => member.active).map((member) => member.sinnerId);
  let bits = "0";
  for (let sinnerId = 1; sinnerId <= 12; sinnerId++) {
    const member = members.find((entry) => entry.sinnerId === sinnerId)!;
    bits += idBits(member.identityId!, 1, sinnerId);
    bits += (active.indexOf(sinnerId) + 1).toString(2).padStart(4, "0");
    for (const rank of TEAM_CODE_RANKS) {
      const ego = member.egoIds.map((id) => catalog.egos.find((entry) => entry.id === id)!).find((entry) => entry.rank === rank);
      // The upstream/game encoder fills an empty ZAYIN slot with the base E.G.O.
      const fallbackId = `2${String(sinnerId).padStart(2, "0")}01`;
      const baseEgo = rank === "ZAYIN" && !ego ? catalog.egos.find((entry) => entry.id === fallbackId && entry.sinnerId === sinnerId && entry.rank === "ZAYIN") : undefined;
      if (rank === "ZAYIN" && !ego && !baseEgo) fail(`${sinnerId}번 수감자의 기본 ZAYIN E.G.O를 찾을 수 없습니다.`);
      bits += ego ? idBits(ego.id, 2, sinnerId) : baseEgo ? idBits(baseEgo.id, 2, sinnerId) : "0000000";
    }
  }
  bits = bits.padEnd(560, "0");
  const bytes = Uint8Array.from({ length: 70 }, (_, index) => Number.parseInt(bits.slice(index * 8, index * 8 + 8), 2));
  const compressed = await transform(new TextEncoder().encode(bytesToBase64(bytes)), true);
  // Match the game's gzip header, as documented by the upstream encoder.
  compressed[8] = 0;
  compressed[9] = 10;
  return bytesToBase64(compressed);
}

export async function parseTeamCode(raw: string, catalog: LimbusCatalog): Promise<LimbusDeck["members"]> {
  const code = raw.trim();
  if (code.length > 4_000) fail("게임 코드가 너무 깁니다.");
  let bytes: Uint8Array;
  try { bytes = base64ToBytes(new TextDecoder("utf-8", { fatal: true }).decode(await transform(base64ToBytes(code), false))); }
  catch (error) { if (error instanceof Error && /크기|Base64/.test(error.message)) throw error; fail("게임 코드의 압축 또는 인코딩을 읽을 수 없습니다."); }
  if (bytes.length !== 70) fail("지원하지 않는 게임 코드 형식입니다. 560비트 형식만 지원합니다.");
  const bits = Array.from(bytes, (byte) => byte.toString(2).padStart(8, "0")).join("");
  if (bits[0] !== "0" || !/^0+$/.test(bits.slice(553))) fail("지원하지 않는 게임 코드 버전입니다.");
  const positions = new Set<number>();
  const entries: { member: LimbusDeck["members"][number]; position: number }[] = [];
  for (let sinnerId = 1; sinnerId <= 12; sinnerId++) {
    const offset = 1 + (sinnerId - 1) * 46;
    const read = (start: number, width: number) => Number.parseInt(bits.slice(offset + start, offset + start + width), 2);
    const identityId = `1${String(sinnerId).padStart(2, "0")}${String(read(0, 7)).padStart(2, "0")}`;
    const position = read(7, 4);
    if (position > 12 || (position > 0 && positions.has(position))) fail("게임 코드의 출전 순서가 중복되거나 잘못되었습니다.");
    if (position) positions.add(position);
    const egoIds: string[] = [];
    for (let rank = 0; rank < 5; rank++) {
      const value = read(11 + rank * 7, 7);
      if (!value) continue;
      const id = `2${String(sinnerId).padStart(2, "0")}${String(value).padStart(2, "0")}`;
      const ego = catalog.egos.find((entry) => entry.id === id);
      if (!ego || ego.rank !== TEAM_CODE_RANKS[rank]) fail(`카탈로그에 없거나 등급이 다른 E.G.O: ${id}`);
      egoIds.push(id);
    }
    entries.push({ member: { sinnerId, identityId, egoIds, active: position > 0 }, position });
  }
  if ([...positions].some((position) => position > positions.size)) fail("게임 코드의 출전 순서는 1부터 연속되어야 합니다.");
  const members = entries.sort((a, b) => (a.position || 99) - (b.position || 99)).map((entry) => entry.member);
  validateMembers(members, catalog);
  return members;
}
