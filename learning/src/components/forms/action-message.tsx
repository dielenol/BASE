import { AlertCircle, CheckCircle2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import type { ActionState } from "@learning/lib/actions/action-state";

export function ActionMessage({ state }: { state: ActionState }) {
  if (state.status === "idle" || !state.message) return null;

  const Icon = state.status === "success" ? CheckCircle2 : AlertCircle;
  return (
    <Alert
      className={
        state.status === "success"
          ? "border-primary/30 bg-primary/5 text-primary"
          : "border-destructive/35 bg-destructive/5"
      }
    >
      <Icon className="size-4" />
      <AlertDescription>{state.message}</AlertDescription>
    </Alert>
  );
}
