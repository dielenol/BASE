import { eq } from "drizzle-orm";
import { Boxes, ExternalLink, MonitorUp } from "lucide-react";
import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { ToolboxPanel } from "@/components/toolbox-panel";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { pageGuides } from "@/content/page-guides";
import { getDb } from "@/db/client";
import { sideProjects } from "@/db/schema";
import { requirePageUser } from "@/modules/auth/page";

export const metadata: Metadata = { title: "도구" };

export default async function ToolsPage() {
  const user = await requirePageUser();
  const projects = await getDb().select().from(sideProjects).where(eq(sideProjects.userId, user.id));
  return (
    <>
      <PageHeader eyebrow="Local companion" title="도구" description="로컬 연산은 Mac에 남겨두고, Life OS에서는 연결 상태와 필요한 화면만 통합합니다." guide={pageGuides.tools} />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card><CardHeader><CardTitle>Toolbox · Image</CardTitle><CardDescription>FastAPI companion service</CardDescription></CardHeader><CardContent><ToolboxPanel /></CardContent></Card>
        <Card className="h-fit"><CardHeader><CardTitle>사이드 프로젝트</CardTitle><CardDescription>먼저 카탈로그와 상태만 관리합니다.</CardDescription></CardHeader><CardContent className="space-y-2">{projects.map((project) => <div key={project.id} className="flex items-center gap-3 rounded-lg border p-3"><div className="grid size-8 place-items-center rounded-lg bg-muted">{project.isLocalOnly ? <MonitorUp className="size-4" /> : <Boxes className="size-4" />}</div><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{project.name}</p><p className="text-[11px] text-muted-foreground">{project.kind}</p></div><Badge variant="outline">{project.isLocalOnly ? "Local" : "Catalog"}</Badge>{project.url && <a href={project.url} target="_blank" rel="noreferrer" aria-label={`${project.name} 열기`}><ExternalLink className="size-4 text-muted-foreground" /></a>}</div>)}</CardContent></Card>
      </div>
    </>
  );
}
