import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ThinkingWorkspaceView } from "@/components/thinking/thinking-workspace";
import { PublicHttpError } from "@/lib/errors";
import { requirePageUser } from "@/modules/auth/page";
import { getThinkingWorkspace } from "@/modules/thinking/repository";
import { thinkingIdSchema } from "@/modules/thinking/schemas";

export const metadata: Metadata = { title: "생각 공간" };

export default async function ThinkingPage({ params, searchParams }: PageProps<"/projects/[projectId]/thinking">) {
  const user = await requirePageUser();
  const { projectId } = await params;
  if (!thinkingIdSchema.safeParse(projectId).success) notFound();
  const query = await searchParams;
  const workspace = await getThinkingWorkspace(user.id, projectId).catch((error: unknown) => {
    if (error instanceof PublicHttpError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  });
  const requested = typeof query.thought === "string" ? query.thought : undefined;
  const initialThoughtId = workspace.thoughts.find((thought) => thought.id === requested)?.id;
  return <ThinkingWorkspaceView key={projectId} workspace={workspace} userId={user.id} timeZone={user.timeZone} initialThoughtId={initialThoughtId} />;
}
