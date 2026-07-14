"use client";

import { ExternalLink, ImageDown, KeyRound, Loader2, PlugZap, Scissors } from "lucide-react";
import { useState, useSyncExternalStore, useTransition } from "react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const origin = process.env.NEXT_PUBLIC_TOOLBOX_ORIGIN ?? "http://127.0.0.1:8000";

export function ToolboxPanel() {
  const token = useSyncExternalStore(subscribeToToken, readToken, () => "");
  const [connected, setConnected] = useState<boolean | null>(null);
  const [pending, startTransition] = useTransition();
  const [format, setFormat] = useState("png");

  function saveToken(value: string) {
    localStorage.setItem("life-os:toolbox-token", value);
    window.dispatchEvent(new Event("life-os:toolbox-token"));
  }

  function checkConnection() {
    startTransition(async () => {
      try {
        const response = await fetch(`${origin}/api/health`, { headers: token ? { "X-Life-OS-Token": token } : {} });
        setConnected(response.ok);
        toast[response.ok ? "success" : "error"](response.ok ? "로컬 Toolbox에 연결했습니다." : "페어링 토큰을 확인하세요.");
      } catch {
        setConnected(false);
        toast.error("Toolbox 실행 상태와 Chrome의 로컬 네트워크 권한을 확인하세요.");
      }
    });
  }

  function process(event: React.FormEvent<HTMLFormElement>, endpoint: "convert" | "remove") {
    event.preventDefault();
    const form = event.currentTarget;
    startTransition(async () => {
      try {
        const data = new FormData(form);
        if (endpoint === "convert") data.set("output_format", format);
        const response = await fetch(`${origin}/api/${endpoint}`, {
          method: "POST",
          headers: token ? { "X-Life-OS-Token": token } : {},
          body: data,
        });
        if (!response.ok) throw new Error((await response.json().catch(() => ({}))).detail ?? "처리 실패");
        const blob = await response.blob();
        const objectUrl = URL.createObjectURL(blob);
        const disposition = response.headers.get("content-disposition") ?? "";
        const filename = disposition.match(/filename\*=UTF-8''([^;]+)/)?.[1] ?? disposition.match(/filename="?([^";]+)"?/)?.[1] ?? `toolbox-result.${endpoint === "remove" ? "png" : format}`;
        const anchor = document.createElement("a");
        anchor.href = objectUrl;
        anchor.download = decodeURIComponent(filename);
        anchor.click();
        URL.revokeObjectURL(objectUrl);
        toast.success("로컬 처리가 끝났습니다. 파일은 클라우드로 전송되지 않았습니다.");
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Toolbox 처리에 실패했습니다.");
      }
    });
  }

  return (
    <div className="space-y-5">
      <Alert><PlugZap /><AlertTitle>로컬 전용 연결</AlertTitle><AlertDescription>이미지 파일은 이 브라우저와 127.0.0.1 Toolbox 사이에서만 이동합니다. Life OS 서버에는 업로드되지 않습니다.</AlertDescription></Alert>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]"><div className="space-y-2"><Label htmlFor="toolbox-token"><KeyRound className="mr-1 inline size-3.5" />페어링 토큰</Label><Input id="toolbox-token" type="password" value={token} onChange={(event) => saveToken(event.target.value)} placeholder="Toolbox에서 설정한 로컬 토큰" /></div><Button className="self-end" variant="outline" onClick={checkConnection} disabled={pending}>{pending && <Loader2 className="animate-spin" />}연결 확인</Button></div>
      {connected === false && <Button asChild variant="secondary"><a href={origin} target="_blank" rel="noreferrer">기존 Toolbox 열기 <ExternalLink /></a></Button>}
      <Tabs defaultValue="remove">
        <TabsList><TabsTrigger value="remove"><Scissors />배경 제거</TabsTrigger><TabsTrigger value="convert"><ImageDown />포맷 변환</TabsTrigger></TabsList>
        <TabsContent value="remove"><form className="space-y-4 rounded-xl border p-4" onSubmit={(event) => process(event, "remove")}><div className="space-y-2"><Label htmlFor="remove-file">이미지</Label><Input id="remove-file" name="file" type="file" accept="image/*" required /></div><input type="hidden" name="model_name" value="birefnet-hq" /><Button type="submit" disabled={pending}>{pending && <Loader2 className="animate-spin" />}로컬에서 배경 제거</Button></form></TabsContent>
        <TabsContent value="convert"><form className="space-y-4 rounded-xl border p-4" onSubmit={(event) => process(event, "convert")}><div className="space-y-2"><Label htmlFor="convert-file">이미지</Label><Input id="convert-file" name="file" type="file" accept="image/*" required /></div><div className="space-y-2"><Label htmlFor="convert-format">출력 형식</Label><Select value={format} onValueChange={setFormat}><SelectTrigger id="convert-format"><SelectValue /></SelectTrigger><SelectContent>{["png", "jpg", "webp", "bmp", "tiff", "ico"].map((item) => <SelectItem key={item} value={item}>{item.toUpperCase()}</SelectItem>)}</SelectContent></Select></div><Button type="submit" disabled={pending}>{pending && <Loader2 className="animate-spin" />}로컬에서 변환</Button></form></TabsContent>
      </Tabs>
    </div>
  );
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
