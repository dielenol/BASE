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
    <header className="mb-6 flex flex-wrap items-end gap-x-6 gap-y-4 border-b pb-5 sm:mb-7 sm:pb-6">
      <div data-page-header-content className="flex min-w-0 flex-[1_1_20rem] items-start gap-3">
        {leading}
        <div className="min-w-0">
          {eyebrow && (
            <p className="mb-2 flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
              <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-foreground" />
              {eyebrow}
            </p>
          )}
          <h1 className="break-words font-heading text-[1.75rem] font-semibold leading-[1.15] tracking-[-0.04em] sm:text-[2.125rem]">{title}</h1>
          {description && <p className="mt-2 max-w-2xl text-pretty break-keep text-sm leading-6 text-muted-foreground [overflow-wrap:anywhere]">{description}</p>}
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
