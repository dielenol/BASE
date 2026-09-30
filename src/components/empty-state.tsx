import type { LucideIcon } from "lucide-react";

// A dashed frame marks an empty page region; inside a card the card is the frame.
export function EmptyState({ icon: Icon, title, description }: { icon: LucideIcon; title: string; description: string }) {
  return (
    <div data-slot="empty-state" className="grid min-h-40 place-items-center rounded-xl border border-dashed bg-muted/20 p-6 text-center in-data-[slot=card]:border-transparent in-data-[slot=card]:bg-transparent">
      <div>
        <Icon className="mx-auto mb-3 size-6 text-muted-foreground" />
        <p className="text-sm font-medium">{title}</p>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">{description}</p>
      </div>
    </div>
  );
}
