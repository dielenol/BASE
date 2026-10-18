"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";

type Integration = { id: string; name: string; scopes: string[]; createdAt: string; expiresAt: string; revokedAt: string | null; lastUsedAt: string | null };
export type IntegrationSettingsResponse = { integrations: Integration[]; mcpUrl: string };

export function IntegrationSettings({ initialSettings, initialAsOf = 0, timeZone = "Asia/Seoul" }: { initialSettings?: IntegrationSettingsResponse; initialAsOf?: number; timeZone?: string }) {
  const [integrations, setIntegrations] = useState<Integration[]>(initialSettings?.integrations ?? []);
  const [mcpUrl, setMcpUrl] = useState(initialSettings?.mcpUrl ?? "");
  const [name, setName] = useState("내 Codex");
  const [token, setToken] = useState("");
  const [tokenId, setTokenId] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [loaded, setLoaded] = useState(!!initialSettings);
  const [asOf, setAsOf] = useState(initialAsOf);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const lock = useRef(false);
  const mounted = useRef(false);
  const revision = useRef(0);
  useEffect(() => {
    // Preserve the server's expiry labels through hydration, then refresh against the browser clock.
    const refresh = window.setTimeout(() => setAsOf(Date.now()), 0);
    return () => window.clearTimeout(refresh);
  }, []);
  useEffect(() => {
    mounted.current = true;
    if (initialSettings) return () => { mounted.current = false; };
    const controller = new AbortController();
    const current = revision.current;
    void requestJson<IntegrationSettingsResponse>("/api/v1/agent/integrations", { signal: controller.signal }).then((data) => {
      if (mounted.current && current === revision.current) { setIntegrations(data.integrations); setMcpUrl(data.mcpUrl); setLoaded(true); }
    }).catch((cause) => { if (!controller.signal.aborted) { setError(getClientRequestMessage(cause)); setLoaded(true); } });
    return () => { mounted.current = false; controller.abort(); };
  }, [initialSettings]);
  async function change(id?: string) {
    if (lock.current) return;
    lock.current = true; revision.current++; setPending(true); setError(""); setNotice("");
    try {
      if (id) {
        await requestJson(`/api/v1/agent/integrations/${id}`, { method: "DELETE" });
        if (mounted.current) { setIntegrations((rows) => rows.map((row) => row.id === id ? { ...row, revokedAt: new Date().toISOString() } : row)); if (tokenId === id) { setToken(""); setTokenId(null); } setNotice("연결 토큰을 폐기했습니다."); }
      } else {
        const data = await requestJson<{ integration: Integration; token: string }>("/api/v1/agent/integrations", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: name.trim() }) });
        if (mounted.current) { setIntegrations((rows) => [data.integration, ...rows]); setToken(data.token); setTokenId(data.integration.id); }
      }
    } catch (cause) { if (mounted.current) setError(getClientRequestMessage(cause)); }
    finally { lock.current = false; if (mounted.current) setPending(false); }
  }
  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); if (mounted.current) setNotice("복사했습니다."); }
    catch { if (mounted.current) setError("복사하지 못했습니다. 표시된 내용을 직접 복사해주세요."); }
  }
  return <div className="space-y-4">
    <p className="text-sm text-muted-foreground">Codex는 할 일·목표·일정을 읽고 추천합니다. 토큰으로 작업 변경이나 일정 반영을 승인할 수 없습니다.</p>
    {!loaded ? <p role="status" className="text-sm">연결 목록을 불러오는 중…</p> : <>
      <div className="space-y-2"><Label>연결 주소</Label><p className="break-all rounded-lg bg-muted p-3 text-xs">{mcpUrl || "연결 주소를 불러오지 못했습니다."}</p><Button size="content" variant="outline" disabled={!mcpUrl} onClick={() => void copy(mcpUrl)}>연결 주소 복사</Button></div>
      <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); void change(); }}><div className="min-w-0 flex-1 space-y-2"><Label htmlFor="agent-integration-name">연결 이름</Label><Input id="agent-integration-name" value={name} maxLength={80} disabled={pending} onChange={(event) => setName(event.target.value)} /></div><Button size="content" type="submit" disabled={pending || !name.trim()}>읽기 전용 토큰 발급</Button></form>
      {token ? <div className="space-y-2 border-t pt-4"><p className="text-sm font-medium">이 토큰은 지금 한 번만 표시됩니다.</p><p className="text-xs text-muted-foreground">안전한 곳에 보관하세요. 화면을 닫거나 숨기면 다시 확인할 수 없습니다.</p><code className="block break-all whitespace-pre-wrap rounded bg-muted p-2 text-xs">{token}</code><div className="flex flex-wrap gap-2"><Button size="content" variant="outline" onClick={() => void copy(token)}>토큰 복사</Button><Button size="content" variant="outline" onClick={() => setToken("")}>토큰 숨기기</Button></div></div> : null}
      {integrations.length ? <ul className="divide-y border-y">{integrations.map((integration) => <li key={integration.id} className="flex flex-wrap items-start justify-between gap-2 py-3"><div className="min-w-0 flex-1 space-y-1"><p className="break-words text-sm font-medium">{integration.name}</p><p className="text-xs text-muted-foreground">만료 {new Intl.DateTimeFormat("ko-KR", { dateStyle: "short", timeZone }).format(new Date(integration.expiresAt))}</p><Badge variant="secondary">{integration.revokedAt ? "폐기됨" : new Date(integration.expiresAt).getTime() <= asOf ? "만료됨" : "읽기 전용"}</Badge></div><Button size="content" variant="outline" disabled={pending || !!integration.revokedAt} onClick={() => void change(integration.id)} aria-label={`${integration.name} 토큰 폐기`}>폐기</Button></li>)}</ul> : <p className="text-sm text-muted-foreground">아직 발급한 연결 토큰이 없습니다.</p>}
    </>}{notice ? <p role="status" className="text-sm">{notice}</p> : null}{error ? <p role="alert" className="break-words text-sm text-destructive">{error}</p> : null}
  </div>;
}
