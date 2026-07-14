"use client";

import {
  Archive,
  Download,
  ExternalLink,
  FolderDown,
  ImageDown,
  KeyRound,
  Loader2,
  PlugZap,
  RotateCcw,
  Scissors,
  UploadCloud,
  X,
} from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  contentDispositionFilename,
  toolboxOutputName,
  type ToolboxMode,
  validateToolboxFiles,
} from "@/modules/toolbox/files";

const origin = process.env.NEXT_PUBLIC_TOOLBOX_ORIGIN ?? "http://127.0.0.1:8000";

type ModelOption = { id: string; name: string; description?: string };
type ResultFile = { blob: Blob; url: string; name: string; format: string };
type QueueItem = {
  id: string;
  file: File;
  inputUrl: string;
  status: "queued" | "processing" | "done" | "failed";
  error?: string;
  result?: ResultFile;
};
type RemovalOptions = {
  alphaMatting: boolean;
  postProcessMask: boolean;
  foregroundRefine: boolean;
  foregroundThreshold: number;
  backgroundThreshold: number;
  erodeSize: number;
  edgeFeather: number;
  pngCompression: number;
};

const fallbackModels: ModelOption[] = [
  { id: "birefnet-hq", name: "BiRefNet HQ", description: "사진·제품·머리카락 범용 최고 품질" },
  { id: "birefnet-massive", name: "BiRefNet Massive", description: "캐릭터와 복잡한 실루엣" },
  { id: "birefnet-portrait", name: "BiRefNet Portrait", description: "인물 중심" },
  { id: "isnet-anime", name: "ISNet Anime", description: "일러스트와 2D 캐릭터" },
  { id: "birefnet-general-lite", name: "BiRefNet General Lite", description: "벌크 처리 속도 균형" },
];

const removalPresets: Record<string, RemovalOptions> = {
  ultra: { alphaMatting: true, postProcessMask: true, foregroundRefine: true, foregroundThreshold: 245, backgroundThreshold: 5, erodeSize: 8, edgeFeather: 0.6, pngCompression: 4 },
  studio: { alphaMatting: true, postProcessMask: true, foregroundRefine: true, foregroundThreshold: 240, backgroundThreshold: 10, erodeSize: 10, edgeFeather: 0.4, pngCompression: 4 },
  balanced: { alphaMatting: true, postProcessMask: true, foregroundRefine: false, foregroundThreshold: 235, backgroundThreshold: 15, erodeSize: 8, edgeFeather: 0.25, pngCompression: 5 },
  fast: { alphaMatting: false, postProcessMask: false, foregroundRefine: false, foregroundThreshold: 240, backgroundThreshold: 10, erodeSize: 0, edgeFeather: 0, pngCompression: 6 },
};

export function ToolboxPanel() {
  const token = useSyncExternalStore(subscribeToToken, readToken, () => "");
  const [connected, setConnected] = useState<boolean | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [models, setModels] = useState(fallbackModels);
  const [model, setModel] = useState("birefnet-hq");
  const [mode, setMode] = useState<ToolboxMode>("remove");
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const queueRef = useRef(queue);
  const [processing, setProcessing] = useState(false);
  const [completed, setCompleted] = useState(0);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const [preset, setPreset] = useState("ultra");
  const [removal, setRemoval] = useState<RemovalOptions>(removalPresets.ultra);
  const [cutoutFormat, setCutoutFormat] = useState("png");
  const [format, setFormat] = useState("png");
  const [quality, setQuality] = useState(90);
  const [lossless, setLossless] = useState(false);
  const [outputSize, setOutputSize] = useState(0);
  const [backgroundColor, setBackgroundColor] = useState("#ffffff");
  const [icoSizes, setIcoSizes] = useState("16,32,48,64,128,256");

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);
  useEffect(() => () => revokeQueue(queueRef.current), []);

  function saveToken(value: string) {
    localStorage.setItem("life-os:toolbox-token", value);
    window.dispatchEvent(new Event("life-os:toolbox-token"));
  }

  async function checkConnection() {
    setConnecting(true);
    try {
      const headers = toolboxHeaders(token);
      const [healthResponse, modelsResponse] = await Promise.all([
        fetch(`${origin}/api/health`, { headers }),
        fetch(`${origin}/api/models`, { headers }),
      ]);
      if (!healthResponse.ok) throw new Error(await responseMessage(healthResponse, "페어링 토큰을 확인하세요."));
      if (modelsResponse.ok) {
        const payload = await modelsResponse.json() as { default?: string; models?: ModelOption[] };
        if (payload.models?.length) setModels(payload.models);
        if (payload.default) setModel(payload.default);
      }
      setConnected(true);
      toast.success("로컬 Toolbox와 모델 목록을 확인했습니다.");
    } catch (error) {
      setConnected(false);
      toast.error(error instanceof Error ? error.message : "Toolbox 실행 상태와 로컬 네트워크 권한을 확인하세요.");
    } finally {
      setConnecting(false);
    }
  }

  function changeMode(value: string) {
    const next = value as ToolboxMode;
    clearQueue();
    setMode(next);
    setOutputSize(0);
    if (next === "webp") setFormat("webp");
  }

  function addFiles(files: File[]) {
    const error = validateToolboxFiles(files, mode);
    if (error) {
      toast.error(error);
      return;
    }
    clearQueue();
    setCompleted(0);
    setQueue(files.map((file) => ({
      id: crypto.randomUUID(),
      file,
      inputUrl: URL.createObjectURL(file),
      status: "queued",
    })));
  }

  function clearQueue() {
    setQueue((current) => {
      revokeQueue(current);
      return [];
    });
    if (inputRef.current) inputRef.current.value = "";
    setCompleted(0);
  }

  function applyPreset(value: string) {
    setPreset(value);
    setRemoval(removalPresets[value]);
  }

  async function runQueue() {
    if (connected !== true) {
      toast.error("먼저 로컬 Toolbox 연결을 확인해주세요.");
      return;
    }
    if (queue.length === 0) {
      toast.error("처리할 파일을 선택해주세요.");
      return;
    }
    setProcessing(true);
    setCompleted(0);
    let successCount = 0;
    for (const [index, item] of queue.entries()) {
      updateQueueItem(item.id, { status: "processing", error: undefined });
      try {
        const result = await processFile(item.file);
        updateQueueItem(item.id, { status: "done", result });
        successCount += 1;
      } catch (error) {
        updateQueueItem(item.id, {
          status: "failed",
          error: error instanceof Error ? error.message : "처리에 실패했습니다.",
        });
      }
      setCompleted(index + 1);
    }
    setProcessing(false);
    if (successCount === queue.length) toast.success(`${successCount}개 파일의 로컬 처리를 완료했습니다.`);
    else toast.warning(`${successCount}개 성공 · ${queue.length - successCount}개 실패. 성공 결과는 그대로 저장할 수 있습니다.`);
  }

  async function processFile(file: File): Promise<ResultFile> {
    if (mode === "remove" || mode === "bulk") {
      const data = new FormData();
      data.append("file", file);
      data.append("model_name", model);
      data.append("alpha_matting", String(removal.alphaMatting));
      data.append("post_process_mask", String(removal.postProcessMask));
      data.append("foreground_refine", String(removal.foregroundRefine));
      data.append("foreground_threshold", String(removal.foregroundThreshold));
      data.append("background_threshold", String(removal.backgroundThreshold));
      data.append("erode_size", String(removal.erodeSize));
      data.append("edge_feather", String(removal.edgeFeather));
      data.append("png_compression", String(removal.pngCompression));
      const response = await toolboxFetch("/api/remove", { method: "POST", body: data }, token);
      let blob = await response.blob();
      let resultFormat = "png";
      if (cutoutFormat === "webp") {
        blob = await convertBlob(blob, toolboxOutputName(file.name, mode, "png"), "webp");
        resultFormat = "webp";
      }
      const fallback = toolboxOutputName(file.name, mode, resultFormat);
      return {
        blob,
        url: URL.createObjectURL(blob),
        name: resultFormat === "png" ? contentDispositionFilename(response.headers.get("content-disposition"), fallback) : toolboxOutputName(file.name, mode, resultFormat),
        format: resultFormat,
      };
    }
    const targetFormat = mode === "webp" ? "webp" : format;
    const data = conversionData(file, targetFormat);
    const response = await toolboxFetch("/api/convert", { method: "POST", body: data }, token);
    const blob = await response.blob();
    const fallback = toolboxOutputName(file.name, mode, targetFormat);
    return {
      blob,
      url: URL.createObjectURL(blob),
      name: contentDispositionFilename(response.headers.get("content-disposition"), fallback),
      format: targetFormat,
    };
  }

  function conversionData(file: Blob, targetFormat: string, name?: string) {
    const data = new FormData();
    data.append("file", file, name ?? (file instanceof File ? file.name : `toolbox.${targetFormat}`));
    data.append("output_format", targetFormat);
    data.append("background_color", backgroundColor);
    data.append("quality", String(quality));
    data.append("webp_lossless", String(lossless));
    data.append("ico_sizes", icoSizes);
    data.append("output_size", String(outputSize));
    return data;
  }

  async function convertBlob(blob: Blob, name: string, targetFormat: string) {
    const response = await toolboxFetch(
      "/api/convert",
      { method: "POST", body: conversionData(blob, targetFormat, name) },
      token,
    );
    return response.blob();
  }

  function updateQueueItem(id: string, patch: Partial<QueueItem>) {
    setQueue((current) => current.map((item) => {
      if (item.id !== id) return item;
      if (patch.result && item.result) URL.revokeObjectURL(item.result.url);
      return { ...item, ...patch };
    }));
  }

  async function saveResult(result: ResultFile, localDialog = false) {
    try {
      if (localDialog) {
        const data = new FormData();
        data.append("file", result.blob, result.name);
        data.append("suggested_name", result.name);
        data.append("output_format", result.format);
        const response = await toolboxFetch("/api/save", { method: "POST", body: data }, token);
        const payload = await response.json() as { saved?: boolean };
        if (!payload.saved) return;
      } else {
        if (!(await saveWithBrowser(result.blob, result.name))) return;
      }
      toast.success(`${result.name} 저장을 완료했습니다.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "결과를 저장하지 못했습니다.");
    }
  }

  async function saveArchive(localDialog = false) {
    const results = queue.flatMap((item) => item.result ? [item.result] : []);
    if (results.length === 0) return;
    try {
      const data = new FormData();
      for (const result of results) data.append("files", result.blob, result.name);
      data.append("archive_name", "life-os-toolbox-results.zip");
      const response = await toolboxFetch("/api/archive", { method: "POST", body: data }, token);
      const blob = await response.blob();
      await saveResult({ blob, url: "", name: "life-os-toolbox-results.zip", format: "zip" }, localDialog);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "ZIP을 만들지 못했습니다.");
    }
  }

  const successes = queue.filter((item) => item.result).length;
  const accept = mode === "convert" ? ".png,.jpg,.jpeg,.webp,.bmp,.tif,.tiff,.ico" : ".png,.jpg,.jpeg,.webp,.bmp,.tif,.tiff";

  return (
    <div className="space-y-5">
      <Alert><PlugZap /><AlertTitle>로컬 전용 연결</AlertTitle><AlertDescription>파일 본문은 이 브라우저와 {origin} 사이에서만 이동합니다. Life OS API나 Blob에는 업로드하지 않습니다.</AlertDescription></Alert>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]"><div className="space-y-2"><Label htmlFor="toolbox-token"><KeyRound className="mr-1 inline size-3.5" />페어링 토큰</Label><Input id="toolbox-token" type="password" value={token} onChange={(event) => saveToken(event.target.value)} placeholder="Toolbox에서 설정한 로컬 토큰" /></div><Button className="self-end" variant="outline" onClick={checkConnection} disabled={connecting}>{connecting ? <Loader2 className="animate-spin" /> : <PlugZap />}연결 확인</Button></div>
      <div className="flex flex-wrap items-center gap-2"><Badge variant={connected ? "secondary" : "outline"}>{connected === null ? "확인 전" : connected ? "연결됨" : "연결 실패"}</Badge><span className="text-xs text-muted-foreground">{connected ? `${models.length}개 모델 사용 가능` : "Chrome 로컬 네트워크 권한과 Toolbox 실행 상태를 확인하세요."}</span>{connected === false && <Button asChild variant="ghost" size="sm"><a href={origin} target="_blank" rel="noreferrer">기존 Toolbox 열기 <ExternalLink /></a></Button>}</div>
      <Tabs value={mode} onValueChange={changeMode}>
        <TabsList className="grid h-auto w-full grid-cols-2 sm:grid-cols-4"><TabsTrigger value="remove"><Scissors />단일 누끼</TabsTrigger><TabsTrigger value="bulk"><Scissors />벌크 누끼</TabsTrigger><TabsTrigger value="webp"><ImageDown />WebP</TabsTrigger><TabsTrigger value="convert"><RotateCcw />형식 변환</TabsTrigger></TabsList>
        <TabsContent value="remove"><RemovalOptionsPanel {...{ models, model, setModel, preset, applyPreset, removal, setRemoval, cutoutFormat, setCutoutFormat }} /></TabsContent>
        <TabsContent value="bulk"><RemovalOptionsPanel {...{ models, model, setModel, preset, applyPreset, removal, setRemoval, cutoutFormat, setCutoutFormat }} /></TabsContent>
        <TabsContent value="webp"><ConversionOptionsPanel mode="webp" {...{ format, setFormat, quality, setQuality, lossless, setLossless, outputSize, setOutputSize, backgroundColor, setBackgroundColor, icoSizes, setIcoSizes }} /></TabsContent>
        <TabsContent value="convert"><ConversionOptionsPanel mode="convert" {...{ format, setFormat, quality, setQuality, lossless, setLossless, outputSize, setOutputSize, backgroundColor, setBackgroundColor, icoSizes, setIcoSizes }} /></TabsContent>
      </Tabs>
      <div
        className={`rounded-xl border-2 border-dashed p-6 text-center transition ${dragging ? "border-violet-500 bg-violet-50 dark:bg-violet-950/20" : "border-border"}`}
        onDragEnter={(event) => { event.preventDefault(); setDragging(true); }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => { event.preventDefault(); setDragging(false); addFiles(Array.from(event.dataTransfer.files)); }}
      >
        <UploadCloud className="mx-auto size-8 text-muted-foreground" />
        <p className="mt-2 text-sm font-medium">이미지를 놓거나 파일을 선택하세요</p>
        <p className="mt-1 text-xs text-muted-foreground">{mode === "remove" ? "단일 파일" : "최대 30개"} · 파일당 100MB · 지원 형식만 로컬로 전송</p>
        <input ref={inputRef} type="file" className="hidden" accept={accept} multiple={mode !== "remove"} onChange={(event) => addFiles(Array.from(event.target.files ?? []))} />
        <Button type="button" className="mt-3" variant="outline" onClick={() => inputRef.current?.click()}>파일 선택</Button>
      </div>
      {queue.length > 0 && <div className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-medium">처리 큐 {queue.length}개</p><p className="text-xs text-muted-foreground">{processing ? `${completed}/${queue.length} 처리 중` : `${successes}개 결과 준비`}</p></div><div className="flex flex-wrap gap-2">{successes > 1 && <><Button size="sm" variant="outline" onClick={() => saveArchive(false)}><Archive />ZIP 저장</Button><Button size="sm" variant="outline" onClick={() => saveArchive(true)}><FolderDown />ZIP 로컬 저장</Button></>}<Button size="sm" variant="ghost" onClick={clearQueue} disabled={processing}><X />비우기</Button><Button size="sm" onClick={runQueue} disabled={processing || connected !== true}>{processing ? <Loader2 className="animate-spin" /> : <Scissors />}처리 시작</Button></div></div>{processing && <Progress value={(completed / queue.length) * 100} />}<div className="grid gap-3 sm:grid-cols-2">{queue.map((item) => <ResultCard key={item.id} item={item} onSave={saveResult} />)}</div></div>}
    </div>
  );
}

function RemovalOptionsPanel({ models, model, setModel, preset, applyPreset, removal, setRemoval, cutoutFormat, setCutoutFormat }: { models: ModelOption[]; model: string; setModel: (value: string) => void; preset: string; applyPreset: (value: string) => void; removal: RemovalOptions; setRemoval: React.Dispatch<React.SetStateAction<RemovalOptions>>; cutoutFormat: string; setCutoutFormat: (value: string) => void }) {
  return <div className="mt-3 grid gap-4 rounded-xl border p-4 md:grid-cols-3"><Option label="모델"><Select value={model} onValueChange={setModel}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{models.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent></Select></Option><Option label="품질 프리셋"><Select value={preset} onValueChange={applyPreset}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ultra">Ultra</SelectItem><SelectItem value="studio">Studio</SelectItem><SelectItem value="balanced">Balanced</SelectItem><SelectItem value="fast">Fast</SelectItem></SelectContent></Select></Option><Option label="결과 형식"><Select value={cutoutFormat} onValueChange={setCutoutFormat}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="png">PNG</SelectItem><SelectItem value="webp">WebP</SelectItem></SelectContent></Select></Option><details className="md:col-span-3"><summary className="cursor-pointer text-sm font-medium">엣지·마스크 세부 설정</summary><div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><SwitchOption label="머리카락/반투명 보정" checked={removal.alphaMatting} onCheckedChange={(value) => setRemoval((current) => ({ ...current, alphaMatting: value }))} /><SwitchOption label="마스크 정리" checked={removal.postProcessMask} onCheckedChange={(value) => setRemoval((current) => ({ ...current, postProcessMask: value }))} /><SwitchOption label="테두리 색 번짐 제거" checked={removal.foregroundRefine} onCheckedChange={(value) => setRemoval((current) => ({ ...current, foregroundRefine: value }))} /><RangeOption label="피사체 확신" value={removal.foregroundThreshold} min={0} max={255} step={1} onChange={(value) => setRemoval((current) => ({ ...current, foregroundThreshold: value }))} /><RangeOption label="배경 확신" value={removal.backgroundThreshold} min={0} max={255} step={1} onChange={(value) => setRemoval((current) => ({ ...current, backgroundThreshold: value }))} /><RangeOption label="안쪽으로 줄이기" value={removal.erodeSize} min={0} max={40} step={1} onChange={(value) => setRemoval((current) => ({ ...current, erodeSize: value }))} /><RangeOption label="부드럽게" value={removal.edgeFeather} min={0} max={2} step={0.1} onChange={(value) => setRemoval((current) => ({ ...current, edgeFeather: value }))} /><RangeOption label="PNG 압축" value={removal.pngCompression} min={0} max={9} step={1} onChange={(value) => setRemoval((current) => ({ ...current, pngCompression: value }))} /></div></details></div>;
}

function ConversionOptionsPanel({ mode, format, setFormat, quality, setQuality, lossless, setLossless, outputSize, setOutputSize, backgroundColor, setBackgroundColor, icoSizes, setIcoSizes }: { mode: "webp" | "convert"; format: string; setFormat: (value: string) => void; quality: number; setQuality: (value: number) => void; lossless: boolean; setLossless: (value: boolean) => void; outputSize: number; setOutputSize: (value: number) => void; backgroundColor: string; setBackgroundColor: (value: string) => void; icoSizes: string; setIcoSizes: (value: string) => void }) {
  const effectiveFormat = mode === "webp" ? "webp" : format;
  return <div className="mt-3 grid gap-4 rounded-xl border p-4 sm:grid-cols-2 lg:grid-cols-4">{mode === "convert" && <Option label="출력 형식"><Select value={format} onValueChange={setFormat}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{["png", "jpg", "webp", "bmp", "tiff", "ico"].map((item) => <SelectItem key={item} value={item}>{item.toUpperCase()}</SelectItem>)}</SelectContent></Select></Option>}<RangeOption label="품질" value={quality} min={1} max={100} step={1} onChange={setQuality} /><Option label="긴 변 최대 크기"><Select value={String(outputSize)} onValueChange={(value) => setOutputSize(Number(value))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{(mode === "webp" ? [0, 512, 1024, 1920, 2048] : [0, 128, 256, 512]).map((size) => <SelectItem key={size} value={String(size)}>{size === 0 ? "원본 유지" : `${size}px`}</SelectItem>)}</SelectContent></Select></Option>{effectiveFormat === "webp" && <SwitchOption label="무손실 WebP" checked={lossless} onCheckedChange={setLossless} />}{["jpg", "bmp"].includes(effectiveFormat) && <Option label="배경색"><Input type="color" value={backgroundColor} onChange={(event) => setBackgroundColor(event.target.value)} /></Option>}{effectiveFormat === "ico" && <Option label="ICO 크기"><Input value={icoSizes} onChange={(event) => setIcoSizes(event.target.value)} /></Option>}</div>;
}

function ResultCard({ item, onSave }: { item: QueueItem; onSave: (result: ResultFile, localDialog?: boolean) => Promise<void> }) {
  return <div className="overflow-hidden rounded-xl border"><div className="grid grid-cols-2 bg-[linear-gradient(45deg,#eee_25%,transparent_25%,transparent_75%,#eee_75%),linear-gradient(45deg,#eee_25%,transparent_25%,transparent_75%,#eee_75%)] bg-[length:16px_16px] bg-[position:0_0,8px_8px]"><Image src={item.inputUrl} alt={`${item.file.name} 원본`} width={480} height={320} unoptimized className="h-40 w-full object-contain" />{item.result ? <Image src={item.result.url} alt={`${item.file.name} 결과`} width={480} height={320} unoptimized className="h-40 w-full object-contain" /> : <div className="grid h-40 place-items-center bg-background/80 text-xs text-muted-foreground">{item.status === "processing" ? <Loader2 className="animate-spin" /> : item.status === "failed" ? "실패" : "결과 미리보기"}</div>}</div><div className="space-y-2 p-3"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="truncate text-sm font-medium">{item.file.name}</p><p className="text-xs text-muted-foreground">{formatBytes(item.file.size)}</p></div><Badge variant={item.status === "done" ? "secondary" : item.status === "failed" ? "destructive" : "outline"}>{item.status}</Badge></div>{item.error && <p className="text-xs text-destructive">{item.error}</p>}{item.result && <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => onSave(item.result!)}><Download />저장</Button><Button size="sm" variant="outline" onClick={() => onSave(item.result!, true)}><FolderDown />로컬 저장</Button></div>}</div></div>;
}

function Option({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-2"><Label>{label}</Label>{children}</div>;
}

function SwitchOption({ label, checked, onCheckedChange }: { label: string; checked: boolean; onCheckedChange: (value: boolean) => void }) {
  return <label className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm"><span>{label}</span><Switch checked={checked} onCheckedChange={onCheckedChange} /></label>;
}

function RangeOption({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (value: number) => void }) {
  return <div className="space-y-2"><div className="flex justify-between text-xs"><Label>{label}</Label><span>{value}</span></div><Input type="range" value={value} min={min} max={max} step={step} onChange={(event) => onChange(Number(event.target.value))} /></div>;
}

function toolboxHeaders(token: string): Record<string, string> {
  return token ? { "X-Life-OS-Token": token } : {};
}

async function toolboxFetch(path: string, init: RequestInit, token: string) {
  const headers = new Headers(init.headers);
  if (token) headers.set("X-Life-OS-Token", token);
  const response = await fetch(`${origin}${path}`, {
    ...init,
    headers,
  });
  if (!response.ok) throw new Error(await responseMessage(response, `Toolbox ${response.status}`));
  return response;
}

async function responseMessage(response: Response, fallback: string) {
  const payload = await response.clone().json().catch(() => ({})) as { detail?: string; message?: string };
  return payload.detail ?? payload.message ?? fallback;
}

async function saveWithBrowser(blob: Blob, filename: string) {
  const pickerWindow = window as Window & {
    showSaveFilePicker?: (options: { suggestedName: string }) => Promise<{
      createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }>;
    }>;
  };
  if (pickerWindow.showSaveFilePicker) {
    try {
      const handle = await pickerWindow.showSaveFilePicker({ suggestedName: filename });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return true;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return false;
    }
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  return true;
}

function revokeQueue(queue: QueueItem[]) {
  for (const item of queue) {
    URL.revokeObjectURL(item.inputUrl);
    if (item.result) URL.revokeObjectURL(item.result.url);
  }
}

function formatBytes(value: number) {
  if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))}KB`;
  return `${(value / 1024 / 1024).toFixed(1)}MB`;
}

function subscribeToToken(callback: () => void) {
  window.addEventListener("life-os:toolbox-token", callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("life-os:toolbox-token", callback);
    window.removeEventListener("storage", callback);
  };
}

function readToken() {
  return localStorage.getItem("life-os:toolbox-token") ?? "";
}
