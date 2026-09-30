"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  Scissors,
  WifiOff,
} from "lucide-react";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  buildCutoutFilename,
  getLocalNetworkPermissionState,
  probeToolbox,
  requestCutout,
  resolveLoopbackToolboxOrigin,
  TOOLBOX_TASKS,
  ToolboxClientError,
  type CutoutCandidate,
  type ToolboxTaskId,
  validateCutoutFile,
} from "@/lib/toolbox-client";

type ConnectionStatus = "checking" | "ready" | "offline" | "permission" | "invalid";
type CandidateKey = "primary" | "fallback";
type PreviewCandidate = CutoutCandidate & { previewUrl: string };

export function ToolboxImageTool({ toolboxUrl }: { toolboxUrl: string }) {
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>("checking");
  const [connectionMessage, setConnectionMessage] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [task, setTask] = useState<ToolboxTaskId>("general");
  const [primary, setPrimary] = useState<PreviewCandidate | null>(null);
  const [fallback, setFallback] = useState<PreviewCandidate | null>(null);
  const [activeCandidate, setActiveCandidate] = useState<CandidateKey>("primary");
  const [processing, setProcessing] = useState<CandidateKey | null>(null);
  const [processError, setProcessError] = useState("");
  const connectionAttempt = useRef(0);
  const mounted = useRef(true);
  const objectUrls = useRef(new Set<string>());
  const localOrigin = resolveLoopbackToolboxOrigin(toolboxUrl);
  const selectedCandidate = activeCandidate === "fallback" ? fallback ?? primary : primary;
  const selectedTask = TOOLBOX_TASKS.find((entry) => entry.id === task) ?? TOOLBOX_TASKS[0];

  const checkConnection = useCallback(async () => {
    const attempt = ++connectionAttempt.current;
    setConnectionStatus("checking");
    setConnectionMessage("");
    try {
      await probeToolbox(toolboxUrl);
      if (attempt !== connectionAttempt.current) return false;
      setConnectionStatus("ready");
      return true;
    } catch (error) {
      const permission = error instanceof ToolboxClientError && error.kind === "network"
        ? await getLocalNetworkPermissionState()
        : null;
      if (attempt !== connectionAttempt.current) return false;
      const failure = connectionFailure(error, permission);
      setConnectionStatus(failure.status);
      setConnectionMessage(failure.message);
      return false;
    }
  }, [toolboxUrl]);

  useEffect(() => {
    const timer = window.setTimeout(() => void checkConnection(), 0);
    return () => {
      window.clearTimeout(timer);
      connectionAttempt.current += 1;
    };
  }, [checkConnection]);

  useEffect(() => {
    mounted.current = true;
    const trackedUrls = objectUrls.current;
    return () => {
      mounted.current = false;
      for (const url of trackedUrls) URL.revokeObjectURL(url);
      trackedUrls.clear();
    };
  }, []);

  function createPreviewUrl(blob: Blob) {
    const url = URL.createObjectURL(blob);
    objectUrls.current.add(url);
    return url;
  }

  function releasePreviewUrl(url: string | null | undefined) {
    if (!url || !objectUrls.current.delete(url)) return;
    URL.revokeObjectURL(url);
  }

  function resetCandidates() {
    releasePreviewUrl(primary?.previewUrl);
    releasePreviewUrl(fallback?.previewUrl);
    setPrimary(null);
    setFallback(null);
    setActiveCandidate("primary");
    setProcessError("");
  }

  function selectFile(nextFile: File | null) {
    if (!nextFile) return;
    const validationMessage = validateCutoutFile(nextFile);
    if (validationMessage) {
      releasePreviewUrl(sourceUrl);
      setFile(null);
      setSourceUrl(null);
      resetCandidates();
      setProcessError(validationMessage);
      return;
    }
    releasePreviewUrl(sourceUrl);
    setFile(nextFile);
    setSourceUrl(createPreviewUrl(nextFile));
    resetCandidates();
  }

  async function runCutout(kind: CandidateKey) {
    if (!file || processing) return;
    if (connectionStatus !== "ready" && !(await checkConnection())) return;

    const fallbackModel = primary?.manifest.fallback_model;
    if (kind === "fallback" && !fallbackModel) return;

    setProcessing(kind);
    setProcessError("");
    if (kind === "primary") resetCandidates();

    try {
      const candidate = kind === "primary"
        ? await requestCutout({ baseUrl: toolboxUrl, file, task })
        : await requestCutout({ baseUrl: toolboxUrl, file, modelName: fallbackModel });
      if (!mounted.current) return;
      const previewCandidate = { ...candidate, previewUrl: createPreviewUrl(candidate.blob) };
      if (kind === "primary") {
        setPrimary(previewCandidate);
        setActiveCandidate("primary");
      } else {
        setFallback(previewCandidate);
        setActiveCandidate("fallback");
      }
      setConnectionStatus("ready");
    } catch (error) {
      if (!mounted.current) return;
      if (error instanceof ToolboxClientError && ["network", "timeout"].includes(error.kind)) {
        const permission = error.kind === "network"
          ? await getLocalNetworkPermissionState()
          : null;
        const failure = connectionFailure(error, permission);
        setConnectionStatus(failure.status);
        setConnectionMessage(failure.message);
      }
      setProcessError(processingFailureMessage(error));
    } finally {
      if (mounted.current) setProcessing(null);
    }
  }

  function downloadSelected() {
    if (!file || !selectedCandidate?.manifest.quality.structurally_valid) return;
    const url = URL.createObjectURL(selectedCandidate.blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = buildCutoutFilename(file.name);
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success("검수한 투명 PNG 다운로드를 시작했습니다.");
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="grid size-9 place-items-center rounded-xl bg-muted">
              <Scissors className="size-4" />
            </div>
            <div>
              <CardTitle>Toolbox · Image</CardTitle>
              <CardDescription className="mt-1">
                이 Mac의 최고 품질 로컬 모델로 누끼를 만들고 네 가지 배경에서 검수합니다.
              </CardDescription>
            </div>
          </div>
          <ConnectionBadge status={connectionStatus} />
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        {connectionStatus !== "ready" && (
          <ConnectionAlert
            status={connectionStatus}
            message={connectionMessage}
            localOrigin={localOrigin}
            onRetry={() => void checkConnection()}
          />
        )}

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="toolbox-cutout-file">원본 이미지</Label>
            <Input
              id="toolbox-cutout-file"
              type="file"
              accept=".png,.jpg,.jpeg,.webp,.bmp,.tif,.tiff,image/png,image/jpeg,image/webp,image/bmp,image/tiff"
              disabled={processing !== null}
              onChange={(event) => selectFile(event.currentTarget.files?.[0] ?? null)}
            />
            <p className="text-xs leading-5 text-muted-foreground">
              PNG, JPG, WebP, BMP, TIFF · 최대 100 MB · Vercel에는 업로드되지 않습니다.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="toolbox-cutout-task">이미지 유형</Label>
            <Select
              value={task}
              disabled={processing !== null}
              onValueChange={(value) => {
                setTask(value as ToolboxTaskId);
                resetCandidates();
              }}
            >
              <SelectTrigger id="toolbox-cutout-task" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {TOOLBOX_TASKS.map((entry) => (
                  <SelectItem key={entry.id} value={entry.id}>{entry.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs leading-5 text-muted-foreground">{selectedTask.description}</p>
          </div>
        </div>

        {file && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted/50 p-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{file.name}</p>
              <p className="text-xs text-muted-foreground">{formatBytes(file.size)}</p>
            </div>
            <Button
              onClick={() => void runCutout("primary")}
              disabled={processing !== null || connectionStatus !== "ready"}
            >
              {processing === "primary" ? <Loader2 className="animate-spin" /> : <Scissors />}
              {processing === "primary" ? "로컬 모델 처리 중" : "누끼 만들기"}
            </Button>
          </div>
        )}

        {processing && (
          <div role="status" className="flex items-start gap-3 rounded-lg bg-muted/50 p-3 text-sm">
            <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin" />
            <div>
              <p className="font-medium">
                {processing === "primary" ? "권장 모델" : "대체 모델"}이 이 Mac에서 처리 중입니다.
              </p>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                원본 해상도와 모델에 따라 몇 분 걸릴 수 있습니다. 첫 실행은 모델 준비 시간이 추가됩니다.
              </p>
            </div>
          </div>
        )}

        {processError && (
          <Alert variant="destructive" className="border-transparent bg-muted/50">
            <AlertTriangle />
            <AlertTitle>이미지를 처리하지 못했습니다</AlertTitle>
            <AlertDescription>{processError}</AlertDescription>
          </Alert>
        )}

        {primary && sourceUrl && selectedCandidate && (
          <CutoutReview
            sourceUrl={sourceUrl}
            resultUrl={selectedCandidate.previewUrl}
            primary={primary}
            fallback={fallback}
            selected={activeCandidate}
            processing={processing}
            onSelect={setActiveCandidate}
            onFallback={() => void runCutout("fallback")}
            onDownload={downloadSelected}
          />
        )}
      </CardContent>
    </Card>
  );
}

function ConnectionBadge({ status }: { status: ConnectionStatus }) {
  if (status === "ready") {
    return <Badge variant="outline" className="border-emerald-500/40 text-emerald-700 dark:text-emerald-300"><CheckCircle2 />로컬 연결됨</Badge>;
  }
  if (status === "checking") {
    return <Badge variant="secondary"><Loader2 className="animate-spin" />연결 확인 중</Badge>;
  }
  return <Badge variant="destructive"><WifiOff />연결 필요</Badge>;
}

function ConnectionAlert({
  status,
  message,
  localOrigin,
  onRetry,
}: {
  status: ConnectionStatus;
  message: string;
  localOrigin: string | null;
  onRetry: () => void;
}) {
  const title = status === "checking"
    ? "로컬 Toolbox를 확인하고 있습니다"
    : status === "permission"
      ? "Chrome 로컬 네트워크 권한이 필요합니다"
      : status === "invalid"
        ? "Toolbox 주소를 확인해주세요"
        : "로컬 Toolbox에 연결하지 못했습니다";

  return (
    <Alert variant={status === "checking" ? "default" : "destructive"} className="border-transparent bg-muted/50">
      {status === "checking" ? <Loader2 className="animate-spin" /> : <WifiOff />}
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription className="space-y-3">
        <p>{message || "잠시만 기다려주세요."}</p>
        {status === "permission" && (
          <p>Chrome 주소창 왼쪽의 사이트 설정에서 <strong>로컬 네트워크 액세스</strong>를 허용하세요.</p>
        )}
        {status === "offline" && (
          <p>
            Toolbox 페이지는 열리는데 연결되지 않으면 Chrome 사이트 설정에서 로컬 네트워크 액세스를 허용하세요.
            페이지도 열리지 않으면 Toolbox 프로젝트에서 <code className="rounded bg-muted px-1 py-0.5">pnpm service:install</code>을 한 번 실행하세요.
          </p>
        )}
        {status !== "checking" && (
          <span className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={onRetry}>
              <RefreshCw />다시 연결
            </Button>
            {localOrigin && (
              <Button type="button" size="sm" variant="outline" asChild>
                <a href={localOrigin} target="_blank" rel="noreferrer">Toolbox 열기 <ExternalLink /></a>
              </Button>
            )}
          </span>
        )}
      </AlertDescription>
    </Alert>
  );
}

function CutoutReview({
  sourceUrl,
  resultUrl,
  primary,
  fallback,
  selected,
  processing,
  onSelect,
  onFallback,
  onDownload,
}: {
  sourceUrl: string;
  resultUrl: string;
  primary: CutoutCandidate;
  fallback: CutoutCandidate | null;
  selected: CandidateKey;
  processing: CandidateKey | null;
  onSelect: (candidate: CandidateKey) => void;
  onFallback: () => void;
  onDownload: () => void;
}) {
  const candidate = selected === "fallback" ? fallback ?? primary : primary;
  const { manifest } = candidate;
  const quality = manifest.quality;

  return (
    <div className="space-y-4 border-t pt-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold">결과 검수</p>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            체커보드·흰색·검정에서 halo, 잘린 머리카락, 내부 구멍, 배경 잔여를 확인하세요.
          </p>
        </div>
        <Badge variant={quality.structurally_valid ? "outline" : "destructive"}>
          {quality.structurally_valid ? <CheckCircle2 /> : <AlertTriangle />}
          {quality.structurally_valid ? "구조 검사 통과" : "구조 검사 실패"}
        </Badge>
      </div>

      {fallback && (
        <div className="inline-flex rounded-lg border bg-muted/30 p-1">
          <Button size="sm" variant={selected === "primary" ? "secondary" : "ghost"} onClick={() => onSelect("primary")}>
            권장 결과
          </Button>
          <Button size="sm" variant={selected === "fallback" ? "secondary" : "ghost"} onClick={() => onSelect("fallback")}>
            대체 결과
          </Button>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <QaPanel label="원본" src={sourceUrl} background="muted" />
        <QaPanel label="체커보드" src={resultUrl} background="checker" />
        <QaPanel label="흰색 배경" src={resultUrl} background="white" />
        <QaPanel label="검정 배경" src={resultUrl} background="black" />
      </div>

      <Alert variant={quality.structurally_valid ? "default" : "destructive"} className="border-transparent bg-muted/50">
        {quality.structurally_valid ? <CheckCircle2 /> : <AlertTriangle />}
        <AlertTitle>{manifest.model_label} · {(manifest.process_time_ms / 1000).toFixed(1)}초</AlertTitle>
        <AlertDescription>
          {quality.warnings.length > 0
            ? quality.warnings.join(" ")
            : "크기와 알파 구조 검사를 통과했습니다. 최종 품질은 위 네 배경에서 직접 확인해주세요."}
        </AlertDescription>
      </Alert>

      <div className="flex flex-wrap gap-2">
        {!fallback && (
          <Button type="button" variant="outline" onClick={onFallback} disabled={processing !== null}>
            {processing === "fallback" ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            대체 모델 1회 실행 · {primary.manifest.fallback_model_label}
          </Button>
        )}
        <Button type="button" onClick={onDownload} disabled={!quality.structurally_valid || processing !== null}>
          <Download />선택 결과 PNG 저장
        </Button>
      </div>

      {!quality.structurally_valid && fallback && (
        <p className="text-xs leading-5 text-destructive">
          선택한 후보가 구조 검사를 통과하지 못했습니다. 두 후보 모두 실패했다면 저장하지 말고 수동 알파 마스크 교정이 필요합니다.
        </p>
      )}
    </div>
  );
}

function QaPanel({
  label,
  src,
  background,
}: {
  label: string;
  src: string;
  background: "muted" | "checker" | "white" | "black";
}) {
  const backgroundStyle = background === "checker"
    ? {
        backgroundColor: "#ffffff",
        backgroundImage: "linear-gradient(45deg,#d4d4d8 25%,transparent 25%),linear-gradient(-45deg,#d4d4d8 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#d4d4d8 75%),linear-gradient(-45deg,transparent 75%,#d4d4d8 75%)",
        backgroundPosition: "0 0,0 8px,8px -8px,-8px 0",
        backgroundSize: "16px 16px",
      }
    : undefined;
  const backgroundClass = background === "white"
    ? "bg-white"
    : background === "black"
      ? "bg-zinc-950"
      : background === "muted"
        ? "bg-muted"
        : "";

  return (
    <figure className="space-y-1.5">
      <figcaption className="text-xs font-medium text-muted-foreground">{label}</figcaption>
      <div className={`relative aspect-square overflow-hidden rounded-lg border ${backgroundClass}`} style={backgroundStyle}>
        <Image src={src} alt={`${label} 검수 이미지`} fill unoptimized sizes="(max-width: 640px) 100vw, 50vw" className="object-contain" />
      </div>
    </figure>
  );
}

function connectionFailure(error: unknown, permission: PermissionState | null): {
  status: Exclude<ConnectionStatus, "checking" | "ready">;
  message: string;
} {
  if (error instanceof ToolboxClientError && error.kind === "invalid-url") {
    return { status: "invalid", message: error.message };
  }
  if (permission === "denied") {
    return {
      status: "permission",
      message: "브라우저가 lenol.me에서 이 Mac의 로컬 서비스로 보내는 요청을 차단했습니다.",
    };
  }
  if (error instanceof ToolboxClientError && error.kind === "invalid-response") {
    return { status: "invalid", message: error.message };
  }
  return {
    status: "offline",
    message: "자동 실행 서비스가 아직 시작되지 않았거나 로컬 요청이 차단되었습니다. 잠시 후 다시 연결해보세요.",
  };
}

function processingFailureMessage(error: unknown) {
  if (!(error instanceof ToolboxClientError)) return "예상하지 못한 로컬 처리 오류가 발생했습니다.";
  if (error.kind === "timeout") {
    return "12분 안에 응답을 받지 못했습니다. 서버에서는 처리가 이어질 수 있으니 잠시 기다린 뒤 연결 상태를 확인하세요.";
  }
  if (error.kind === "network") {
    return "Toolbox 연결이 끊겼습니다. 권한과 자동 실행 상태를 확인한 뒤 다시 시도하세요.";
  }
  return error.message;
}

function formatBytes(value: number) {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}
