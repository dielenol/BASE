import { PageGuideDialog } from "@/components/page-guide-dialog";
import type { PageGuideConfig } from "@/content/page-guides";

export function PageHeader({
  eyebrow,
  title,
  description,
  leading,
  guide,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  leading?: React.ReactNode;
  guide?: PageGuideConfig;
  actions?: React.ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end gap-x-6 gap-y-3">
      <div data-page-header-content className="flex min-w-0 flex-[1_1_20rem] items-start gap-3">
        {leading}
        <div className="min-w-0">
          {eyebrow && <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-violet-600 dark:text-violet-300">{eyebrow}</p>}
          <h1 className="break-words font-heading text-2xl font-semibold tracking-[-0.035em] sm:text-3xl">{title}</h1>
          {description && <p className="mt-1.5 max-w-2xl text-pretty break-keep text-sm leading-6 text-muted-foreground [overflow-wrap:anywhere]">{description}</p>}
        </div>
      </div>
      {(guide || actions) && (
        <div data-page-header-actions className="flex min-w-0 max-w-full flex-wrap items-center gap-2 sm:ml-auto sm:justify-end">
          {guide && <PageGuideDialog pageTitle={title} description={description} guide={guide} />}
          {actions}
        </div>
      )}
    </header>
  );
}
