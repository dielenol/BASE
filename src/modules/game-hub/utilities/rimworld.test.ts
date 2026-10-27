// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { RimworldUtility } from "@/components/game-utilities/rimworld";
import type { GameUtilityProps } from "./types";
import type { GameRecordInput } from "@/modules/game-hub/types";
import { applyEnvironmentImport, compareModLists, exportEnvironment, exportModList, exportModsXml, ENVIRONMENT_KEYS, MAX_MOD_FILE_BYTES, parseModImport, RIMWORLD_UTILITY } from "./rimworld";

const draft = (): GameRecordInput => ({ title: "콜로니", status: "active", notes: "개인 메모", fields: { version: "1.6", dlc: "Royalty", seed: "seed", difficulty: "custom", storyteller: "Cassandra" }, tables: { mods: [{ packageId: "ludeon.rimworld", name: "Core", version: "1.6", notes: "keep" }], journal: [{ event: "습격" }], colonists: [{ name: "A" }], goals: [{ target: "생존" }] } });
const xml = (content: string) => `<ModsConfigData><version>1.6</version><activeMods>${content}</activeMods></ModsConfigData>`;

describe("RimWorld import", () => {
  it("XML activeMods 순서·대소문자를 보존하고 자동 번호를 붙인다", () => {
    const result = parseModImport(xml("<li>ludeon.rimworld</li><li>Author.Second</li>"));
    expect(result.mods.map((row) => [row.packageId, row.order])).toEqual([["ludeon.rimworld", "1"], ["Author.Second", "2"]]);
    expect(RIMWORLD_UTILITY.extendTables?.mods.maxRows).toBe(500);
  });
  it("JSON 문자열/객체 혼합 배열과 줄별 목록을 받는다", () => {
    expect(parseModImport('["core",{"packageId":"author.mod","name":"모드","version":"v2","order":"99","notes":"메모"}]').mods[1]).toEqual({ packageId: "author.mod", name: "모드", version: "v2", order: "2", notes: "메모" });
    expect(parseModImport(" core \r\n\n author.mod ").mods.map((row) => row.packageId)).toEqual(["core", "author.mod"]);
    expect(parseModImport("\uFEFFcore\nauthor.mod").mods).toHaveLength(2);
  });
  it.each([
    "", "   ", "[]", "[broken", '{"activeMods":[]}', '[{"name":"unknown"}]', '[{"packageId":"a","unexpected":"x"}]', "core\nCORE", '["a","A"]', "invalid id", xml("<li>a</li><li>A</li>"),
    "<ModsConfigData><activeMods><li>a</activeMods></ModsConfigData>", "<wrong><activeMods><li>a</li></activeMods></wrong>", "<ModsConfigData/>", "<ModsConfigData><activeMods/><activeMods/></ModsConfigData>", xml("stray<li>core</li>"), xml('<li attr="x">core</li>'), xml("<li><nested>core</nested></li>"), xml("<other>core</other>"), xml("<li/>"),
    '<!DOCTYPE ModsConfigData [<!ENTITY external SYSTEM "file:///etc/passwd">]><ModsConfigData><activeMods><li>&external;</li></activeMods></ModsConfigData>',
  ])("잘못되거나 모호한 입력을 거부한다: %s", (source) => expect(() => parseModImport(source)).toThrow());
  it("개수·파일 크기·값 길이·최종 출력 제한을 강제한다", () => {
    expect(parseModImport(Array.from({ length: 500 }, (_, index) => `author.mod${index}`).join("\n")).mods).toHaveLength(500);
    expect(() => parseModImport(Array.from({ length: 501 }, (_, index) => `author.mod${index}`).join("\n"))).toThrow("500");
    expect(() => parseModImport("a".repeat(MAX_MOD_FILE_BYTES + 1))).toThrow("2MiB");
    expect(() => parseModImport(JSON.stringify([{ packageId: "a", notes: "n".repeat(4001) }]))).toThrow("4000");
    expect(() => parseModImport(JSON.stringify(Array.from({ length: 100 }, (_, index) => ({ packageId: `a${index}`, notes: "n".repeat(4000) }))))).toThrow("150KB");
  });
});

describe("RimWorld environment", () => {
  it("버전 명시 환경 JSON을 왕복하고 사용자 기록을 보존한다", () => {
    const original = draft();
    const snapshot = JSON.stringify(original);
    const exported = exportEnvironment(original);
    const imported = parseModImport(exported);
    expect(ENVIRONMENT_KEYS).toEqual(["version", "dlc"]);
    expect(JSON.parse(exported).settings).toEqual({ version: "1.6", dlc: "Royalty" });
    expect(imported.settings).toEqual({ version: "1.6", dlc: "Royalty" });
    expect(imported.mods[0]).toMatchObject(original.tables.mods[0]);
    const current = { ...draft(), notes: "보존 메모", fields: { ...draft().fields, version: "1.5", dlc: "Biotech", seed: "다른 시드" } };
    const next = applyEnvironmentImport(current, imported);
    expect(next.fields).toEqual({ ...current.fields, version: "1.6", dlc: "Royalty" });
    expect(next.notes).toBe("보존 메모");
    expect(next.tables.journal).toEqual(current.tables.journal);
    expect(next.tables.colonists).toEqual(current.tables.colonists);
    expect(next.tables.goals).toEqual(current.tables.goals);
    expect(next.title).toBe(current.title);
    expect(JSON.stringify(original)).toBe(snapshot);
    expect(current.fields.seed).toBe("다른 시드");
  });
  it("이전 v1 환경의 설정을 읽되 현재 초안의 숨긴 기록은 덮어쓰지 않는다", () => {
    const legacySettings = { version: "1.5", dlc: "Biotech", seed: "외부 시드", difficulty: "외부 난이도", storyteller: "Randy" };
    const imported = parseModImport(JSON.stringify({ format: "life-os-rimworld-environment", version: 1, settings: legacySettings, mods: [{ packageId: "author.legacy" }] }));
    expect(imported.settings).toEqual({ version: "1.5", dlc: "Biotech" });
    const current = draft();
    for (const next of [applyEnvironmentImport(current, imported), applyEnvironmentImport(current, { ...imported, settings: legacySettings })]) {
      expect(next.fields).toEqual({ ...current.fields, version: "1.5", dlc: "Biotech" });
      expect(next.tables).toEqual({ ...current.tables, mods: imported.mods });
      expect(next.notes).toBe(current.notes);
      expect(next.status).toBe(current.status);
      expect(next.title).toBe(current.title);
      expect(JSON.parse(exportEnvironment(next)).settings).toEqual({ version: "1.5", dlc: "Biotech" });
    }
  });
  it("이전 v1 환경에 활성 설정이 없으면 현재 버전과 DLC를 유지한다", () => {
    const imported = parseModImport(JSON.stringify({ format: "life-os-rimworld-environment", version: 1, settings: { seed: "이전 시드" }, mods: [{ packageId: "author.legacy" }] }));
    expect(imported.settings).toEqual({});
    expect(applyEnvironmentImport(draft(), imported).fields).toEqual(draft().fields);
  });
  it("일반 모드 import는 환경 설정·생존일지와 원본을 건드리지 않는다", () => {
    const current = draft(); const snapshot = JSON.stringify(current);
    const next = applyEnvironmentImport(current, parseModImport("other.mod"));
    expect(next.fields).toEqual(current.fields);
    expect(next.tables.journal).toEqual(current.tables.journal);
    expect(next.tables.mods[0].packageId).toBe("other.mod");
    expect(JSON.stringify(current)).toBe(snapshot);
  });
  it("지원하지 않는 형식 버전·오염된 설정·전체 기록 초과를 거부한다", () => {
    const bundle = JSON.parse(exportEnvironment(draft()));
    expect(() => parseModImport(JSON.stringify({ ...bundle, version: 2 }))).toThrow("버전 1");
    expect(() => parseModImport(JSON.stringify({ ...bundle, settings: { ...bundle.settings, unexpected: "x" } }))).toThrow();
    expect(() => parseModImport(JSON.stringify({ ...bundle, settings: { seed: 3 } }))).toThrow();
    expect(() => applyEnvironmentImport({ ...draft(), notes: "한".repeat(50001) }, parseModImport("core"))).toThrow("150KB");
    expect(() => applyEnvironmentImport(draft(), { mods: [{ packageId: "core" }], settings: { invalid: "x" } })).toThrow("설정");
  });
  it("ModsConfig.xml은 활성 목록 순서를 왕복하며 메타데이터를 XML escape한다", () => {
    const rows = [{ packageId: "core" }, { packageId: "author.mod" }];
    const output = exportModsXml(rows, '1.6<&"\'');
    expect(output).toContain("1.6&lt;&amp;&quot;&apos;");
    expect(parseModImport(output).mods.map((row) => row.packageId)).toEqual(["core", "author.mod"]);
    expect(exportModList(rows)).toBe("core\nauthor.mod");
    expect(() => exportModsXml([{ name: "legacy" }])).toThrow("Package ID");
    expect(() => exportEnvironment({ ...draft(), tables: { mods: [{ packageId: "x", unexpected: "y" }] } })).toThrow("필드");
  });
});

describe("RimWorld diff", () => {
  it("Package ID 대소문자를 정규화하고 추가·제거·이동·버전 변경을 구분한다", () => {
    const previous = [{ packageId: "CORE", version: "1" }, { packageId: "author.mod", version: "1" }, { packageId: "removed", version: "1" }];
    const current = [{ packageId: "author.mod", version: "2" }, { packageId: "core", version: "1" }, { packageId: "added", version: "1" }];
    const snapshot = JSON.stringify([current, previous]);
    const result = compareModLists(current, previous);
    expect(result.added.map((row) => row.packageId)).toEqual(["added"]);
    expect(result.removed.map((row) => row.packageId)).toEqual(["removed"]);
    expect(result.moved).toEqual([{ name: "author.mod", from: 2, to: 1 }, { name: "core", from: 1, to: 2 }]);
    expect(result.versions).toEqual([{ name: "author.mod", from: "1", to: "2" }]);
    expect(result.warnings).toEqual([]);
    expect(JSON.stringify([current, previous])).toBe(snapshot);
  });
  it("기존 이름·미상 버전·중복 ID는 확실한 동일성으로 보이지 않는다", () => {
    const result = compareModLists([{ name: "Legacy" }, { packageId: "dup" }, { packageId: "DUP" }, {}], [{ name: "legacy" }]);
    expect(result.warnings.some((warning) => warning.includes("이름으로만"))).toBe(true);
    expect(result.warnings.some((warning) => warning.includes("중복"))).toBe(true);
    expect(result.warnings.some((warning) => warning.includes("버전 미입력"))).toBe(true);
    expect(result.added).toEqual([]);
    expect(result.versions).toEqual([]);
  });
});


afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
function renderUtility(overrides: Partial<GameUtilityProps> = {}) {
  const onChange = vi.fn();
  const props: GameUtilityProps = { profile: { key: "rimworld", name: "림월드", englishName: "RimWorld", category: "", description: "", recordLabel: "모드 구성", recordPlural: "모드 구성 목록", titlePlaceholder: "", accent: "green", fields: [], tables: [], primaryTable: "mods", tips: [] }, recordId: "current", draft: draft(), records: [], disabled: false, onChange, ...overrides };
  return { ...render(createElement(RimworldUtility, props)), onChange };
}
describe("RimWorld import/export interaction", () => {
  it("미리보기만으로 저장하지 않고 명시적으로 적용한 초안의 다른 기록을 유지한다", () => {
    const { onChange } = renderUtility();
    fireEvent.change(screen.getByLabelText("모드 목록 붙여넣기"), { target: { value: "new.mod\nother.mod" } });
    fireEvent.click(screen.getByRole("button", { name: "가져오기 미리보기" }));
    expect(screen.getByText(/미리보기: 모드 2개/)).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "현재 모드 목록 교체 (초안)" }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0]).toMatchObject({ notes: "개인 메모", tables: { journal: [{ event: "습격" }], mods: [{ packageId: "new.mod", order: "1" }, { packageId: "other.mod", order: "2" }] } });
  });
  it("파일을 읽는 동안 새로 붙여넣은 입력을 늦게 완료한 파일로 덮지 않는다", async () => {
    renderUtility();
    let resolveFile!: (value: string) => void;
    const file = new File(["old.mod"], "ModsConfig.txt", { type: "text/plain" });
    Object.defineProperty(file, "text", { value: () => new Promise<string>((resolve) => { resolveFile = resolve; }) });
    fireEvent.change(screen.getByLabelText("모드 또는 환경 파일"), { target: { files: [file] } });
    fireEvent.change(screen.getByLabelText("모드 목록 붙여넣기"), { target: { value: "new.mod" } });
    resolveFile("old.mod");
    await waitFor(() => expect((screen.getByLabelText("모드 목록 붙여넣기") as HTMLTextAreaElement).value).toBe("new.mod"));
    expect(screen.queryByText(/미리보기: 모드/)).toBeNull();
  });
  it("다운로드 URL을 생성하고 언마운트 때 회수한다", () => {
    const createObjectURL = vi.fn(() => "blob:test-download");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    const { unmount } = renderUtility();
    fireEvent.click(screen.getByRole("button", { name: "ModsConfig.xml 다운로드" }));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status").textContent).toContain("다운로드를 요청");
    unmount();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:test-download");
  });
  it("다운로드 미지원과 비활성 상태를 명확히 표시한다", () => {
    vi.stubGlobal("URL", {});
    const { unmount } = renderUtility();
    fireEvent.click(screen.getByRole("button", { name: "환경 JSON 다운로드" }));
    expect(screen.getByRole("alert").textContent).toContain("다운로드를 지원하지");
    unmount();
    renderUtility({ disabled: true });
    expect((screen.getByRole("button", { name: "환경 JSON 다운로드" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText("모드 또는 환경 파일") as HTMLInputElement).disabled).toBe(true);
  });
});
