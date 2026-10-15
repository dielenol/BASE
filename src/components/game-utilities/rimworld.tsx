"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { GameUtilityProps } from "@/modules/game-hub/utilities/types";
import { applyEnvironmentImport, compareModLists, ENVIRONMENT_KEYS, exportEnvironment, exportModList, exportModsXml, MAX_MOD_FILE_BYTES, parseModImport, type EnvironmentImport } from "@/modules/game-hub/utilities/rimworld";
import { ComparisonSelect, UtilitySection } from "./shared";

export function RimworldUtility({ draft, records, recordId, disabled, onChange }: GameUtilityProps) {
  const id = useId();
  const [source, setSource] = useState("");
  const [preview, setPreview] = useState<EnvironmentImport>();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [reading, setReading] = useState(false);
  const [comparisonId, setComparisonId] = useState("");
  const readGeneration = useRef({ value: 0 });
  const downloads = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const activeDownloads = downloads.current;
    const generation = readGeneration.current;
    return () => { generation.value++; activeDownloads.forEach((timer, url) => { clearTimeout(timer); URL.revokeObjectURL(url); }); activeDownloads.clear(); };
  }, []);
  const mods = draft.tables.mods ?? [];
  const otherRecords = records.filter((record) => record.id !== recordId && record.gameKey === "rimworld");
  const other = otherRecords.find((record) => record.id === comparisonId);
  const comparison = other ? compareModLists(mods, other.tables.mods ?? []) : undefined;
  const busy = disabled || reading;
  function parse(sourceText: string) {
    setError(""); setMessage(""); setPreview(undefined);
    try { setPreview(parseModImport(sourceText)); } catch (cause) { setError(cause instanceof Error ? cause.message : "가져오지 못했습니다."); }
  }
  async function readFile(file: File | undefined) {
    const generation = ++readGeneration.current.value;
    setPreview(undefined); setError(""); setMessage("");
    if (!file) { setReading(false); return; }
    if (file.size > MAX_MOD_FILE_BYTES) { setReading(false); setError("파일이 2MiB를 넘습니다. 더 작은 모드 목록을 선택하세요."); return; }
    setReading(true);
    try {
      const contents = await file.text();
      if (generation !== readGeneration.current.value) return;
      setSource(contents); parse(contents);
    } catch { if (generation === readGeneration.current.value) setError("파일을 읽지 못했습니다. 텍스트로 붙여넣거나 파일 권한을 확인하세요."); }
    finally { if (generation === readGeneration.current.value) setReading(false); }
  }
  function download(format: "environment" | "xml" | "text") {
    setError(""); setMessage("");
    let url: string | undefined;
    try {
      const content = format === "environment" ? exportEnvironment(draft) : format === "xml" ? exportModsXml(mods, draft.fields.version ?? "") : exportModList(mods);
      if (typeof URL.createObjectURL !== "function") throw new Error("이 브라우저는 파일 다운로드를 지원하지 않습니다. 다른 브라우저에서 다시 시도하세요.");
      url = URL.createObjectURL(new Blob([content], { type: format === "environment" ? "application/json;charset=utf-8" : format === "xml" ? "application/xml;charset=utf-8" : "text/plain;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url; link.download = format === "environment" ? "rimworld-environment.json" : format === "xml" ? "ModsConfig.xml" : "rimworld-mods.txt";
      document.body.append(link);
      try { link.click(); } finally { link.remove(); }
      const downloadUrl = url;
      const timer = setTimeout(() => { URL.revokeObjectURL(downloadUrl); downloads.current.delete(downloadUrl); }, 1000);
      downloads.current.set(url, timer);
      setMessage("다운로드를 요청했습니다. 브라우저의 다운로드 목록을 확인하세요. 현재 초안을 내보냈습니다.");
    } catch (cause) { if (url) URL.revokeObjectURL(url); setError(cause instanceof Error ? cause.message : "다운로드하지 못했습니다. 다시 시도하세요."); }
  }
  return <div className="space-y-5">
    <UtilitySection title="모드 목록 · 환경 가져오기" description="ModsConfig.xml, Package ID JSON 배열, 줄별 Package ID, Life OS 환경 JSON을 지원합니다 (최대 500개 / 파일 2MiB). 파일 내 순서를 로드 순서로 유지합니다. 실행 파일·모드 파일·바이너리 세이브는 보관하지 않습니다.">
      <div className="space-y-2"><Label htmlFor={`${id}-file`}>모드 또는 환경 파일</Label><Input id={`${id}-file`} type="file" accept=".xml,.json,.txt,text/plain,application/json,application/xml,text/xml" disabled={disabled} onChange={(event) => { void readFile(event.target.files?.[0]); event.target.value = ""; }} /></div>
      <div className="space-y-2"><Label htmlFor={`${id}-paste`}>모드 목록 붙여넣기</Label><Textarea id={`${id}-paste`} value={source} disabled={disabled} placeholder={'ludeon.rimworld\nauthor.modname'} onChange={(event) => { readGeneration.current.value++; setReading(false); setSource(event.target.value); setPreview(undefined); setError(""); setMessage(""); }} className="min-h-32 font-mono text-xs" /></div>
      <Button type="button" variant="outline" disabled={busy || !source.trim()} onClick={() => parse(source)}>가져오기 미리보기</Button>
      {reading && <p role="status" className="text-sm">파일을 읽고 있습니다.</p>}
      {preview && <div className="space-y-3 rounded-lg border p-3"><p className="font-medium">미리보기: 모드 {preview.mods.length}개 · 표시 순서대로 적용</p>{preview.settings && <div className="space-y-1 text-sm"><p>환경 설정도 함께 적용합니다. 기존 생존일지·정착민·목표·메모는 유지됩니다.</p>{ENVIRONMENT_KEYS.filter((key) => preview.settings?.[key] !== undefined).map((key) => <p key={key} className="break-words">{({ version: "게임 버전", dlc: "DLC", seed: "시드", difficulty: "난이도", storyteller: "이야기꾼" })[key]}: {preview.settings?.[key] || "비움"}</p>)}</div>}<div className="max-h-72 overflow-auto"><Table><TableHeader><TableRow><TableHead>순서</TableHead><TableHead>Package ID</TableHead><TableHead>버전</TableHead></TableRow></TableHeader><TableBody>{preview.mods.map((row, index) => <TableRow key={row.packageId}><TableCell>{index + 1}</TableCell><TableCell>{row.packageId}</TableCell><TableCell>{row.version || "미확인"}</TableCell></TableRow>)}</TableBody></Table></div><p className="text-xs text-muted-foreground">적용하면 현재 모드 목록 전체를 교체합니다. 아래 저장 버튼을 눌러야 기록에 저장됩니다.</p><Button type="button" disabled={busy} onClick={() => { try { onChange(applyEnvironmentImport(draft, preview)); setPreview(undefined); setError(""); setMessage("초안에 적용했습니다. 기록을 저장해 변경을 확정하세요."); } catch (cause) { setError(cause instanceof Error ? cause.message : "적용하지 못했습니다."); } }}>현재 모드 목록 교체 (초안)</Button></div>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}{message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
    </UtilitySection>
    <UtilitySection title="환경 프리셋 내보내기" description="현재 초안의 게임 버전·DLC·시드·난이도·이야기꾼과 모드 목록을 환경 JSON으로 보관합니다. ModsConfig.xml에는 활성 Package ID만 들어갑니다. 표의 행 순서가 실제 내보내기 순서이며 순서 필드는 가져올 때 다시 매깁니다. 모드 호환성·의존성·파일 설치 여부는 게임에서 확인하세요. Package ID가 없는 기존 모드는 ID를 입력해야 내보낼 수 있습니다."><div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={busy} onClick={() => download("environment")}>환경 JSON 다운로드</Button><Button type="button" variant="outline" disabled={busy} onClick={() => download("xml")}>ModsConfig.xml 다운로드</Button><Button type="button" variant="outline" disabled={busy} onClick={() => download("text")}>Package ID 목록 다운로드</Button></div></UtilitySection>
    <UtilitySection title="저장한 환경과 모드 비교" description="비교 환경 → 현재 초안 기준으로 추가·제거·순서 이동·버전 변경을 표시합니다. Package ID로 식별하며 버전이 비어 있거나 식별자가 불명확하면 동일 환경임을 보장할 수 없습니다.">
      <ComparisonSelect records={otherRecords} value={comparisonId} onChange={setComparisonId} disabled={disabled} label="비교할 저장 환경" />
      {comparison && <div className="space-y-3" aria-live="polite"><p className="font-medium">추가 {comparison.added.length} · 제거 {comparison.removed.length} · 이동 {comparison.moved.length} · 버전 변경 {comparison.versions.length}</p>{[{ title: "추가", rows: comparison.added }, { title: "제거", rows: comparison.removed }].map((group) => group.rows.length > 0 && <div key={group.title}><h4 className="text-sm font-medium">{group.title}</h4><ul className="list-inside list-disc break-words text-sm">{group.rows.map((row, index) => <li key={index}>{row.packageId || row.name}</li>)}</ul></div>)}{comparison.moved.length > 0 && <div><h4 className="text-sm font-medium">로드 순서 이동</h4><ul className="list-inside list-disc break-words text-sm">{comparison.moved.map((entry) => <li key={entry.name}>{entry.name}: {entry.from} → {entry.to}</li>)}</ul></div>}{comparison.versions.length > 0 && <div><h4 className="text-sm font-medium">버전 변경</h4><ul className="list-inside list-disc break-words text-sm">{comparison.versions.map((entry) => <li key={entry.name}>{entry.name}: {entry.from} → {entry.to}</li>)}</ul></div>}{comparison.warnings.length > 0 && <div className="max-h-52 overflow-y-auto rounded-lg border p-3"><h4 className="text-sm font-medium">확인 필요</h4><ul className="list-inside list-disc break-words text-xs leading-6 text-muted-foreground">{comparison.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul></div>}{!comparison.warnings.length && !comparison.added.length && !comparison.removed.length && !comparison.moved.length && !comparison.versions.length && <p className="text-sm text-muted-foreground">입력한 Package ID·순서·버전이 일치합니다. 실제 모드 파일과 설정의 일치 여부는 별도로 확인하세요.</p>}</div>}
    </UtilitySection>
  </div>;
}
