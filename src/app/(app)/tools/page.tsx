import { eq } from "drizzle-orm";
import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { ToolboxImageTool } from "@/components/toolbox-image-tool";
import { ToolCatalog } from "@/components/tool-catalog";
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
        <div id="tools-image" className="grid min-w-0 scroll-mt-6">
          <ToolboxImageTool toolboxUrl={toolboxUrl} />
        </div>
        <div id="tools-projects" className="grid min-w-0 scroll-mt-6">
          <ToolCatalog projects={catalogProjects.map((project) => ({ id: project.id, name: project.name, url: project.url, kind: project.kind, isLocalOnly: project.isLocalOnly, updatedAt: project.updatedAt.toISOString() }))} />
        </div>
      </div>
    </>
  );
}
