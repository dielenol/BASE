import { ArrowLeft, FolderKanban } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";

export function ThinkingWorkspacePageHeader({ project }: { project: { id: string; name: string } }) {
  return (
    <header className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b pb-4 sm:mb-6 sm:pb-5">
      <div className="min-w-0 space-y-2">
        <p className="flex items-start gap-1.5 text-xs font-medium text-muted-foreground">
          <FolderKanban aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="min-w-0 wrap-anywhere">{project.name}</span>
        </p>
        <h1 className="font-heading text-[1.7rem] leading-tight font-semibold tracking-[-0.04em] sm:text-[2rem]">생각 공간</h1>
      </div>
      <Button variant="ghost" size="content" className="px-2 text-muted-foreground" asChild>
        <Link href={`/projects/${project.id}`} prefetch={false}><ArrowLeft aria-hidden="true" />프로젝트로</Link>
      </Button>
    </header>
  );
}
