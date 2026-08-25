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
    <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div data-page-header-content className="flex min-w-0 items-start gap-3">
        {leading}
        <div className="min-w-0">
          {eyebrow && <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-violet-600 dark:text-violet-300">{eyebrow}</p>}
          <h1 className="font-heading text-2xl font-semibold tracking-[-0.035em] sm:text-3xl">{title}</h1>
          {description && <p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted-foreground">{description}</p>}
        </div>
      </div>
      {(guide || actions) && (
        <div data-page-header-actions className="flex max-w-full shrink-0 flex-wrap items-center justify-start gap-2 self-start sm:justify-end sm:self-auto">
          {guide && <PageGuideDialog pageTitle={title} description={description} guide={guide} />}
          {actions}
        </div>
      )}
    </header>
  );
}
