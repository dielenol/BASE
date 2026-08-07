import { eq } from "drizzle-orm";
import { Boxes, ExternalLink, MonitorUp } from "lucide-react";
import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { ToolboxImageTool } from "@/components/toolbox-image-tool";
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
  const toolbox = projects.find((project) => project.slug === "toolbox");
  const toolboxUrl = toolbox?.url ?? "http://127.0.0.1:8000";
  const catalogProjects = projects.filter((project) => project.slug !== "toolbox");
  return (
    <>
      <PageHeader eyebrow="Local companion" title="도구" description="로컬 도구와 사이드 프로젝트를 한곳에서 엽니다." guide={pageGuides.tools} />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <ToolboxImageTool toolboxUrl={toolboxUrl} />
        <Card className="h-fit"><CardHeader><CardTitle>사이드 프로젝트</CardTitle><CardDescription>카탈로그와 실행 위치를 관리합니다.</CardDescription></CardHeader><CardContent className="space-y-2">{catalogProjects.length > 0 ? catalogProjects.map((project) => <div key={project.id} className="flex items-center gap-3 rounded-lg border p-3"><div className="grid size-8 place-items-center rounded-lg bg-muted">{project.isLocalOnly ? <MonitorUp className="size-4" /> : <Boxes className="size-4" />}</div><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{project.name}</p><p className="text-[11px] text-muted-foreground">{project.kind}</p></div><Badge variant="outline">{project.isLocalOnly ? "Local" : "Catalog"}</Badge>{project.url && <a href={project.url} target="_blank" rel="noreferrer" aria-label={`${project.name} 열기`}><ExternalLink className="size-4 text-muted-foreground" /></a>}</div>) : <p className="text-sm text-muted-foreground">등록된 사이드 프로젝트가 없습니다.</p>}</CardContent></Card>
      </div>
    </>
  );
}
