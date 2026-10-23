"use client";

import { createContext, useCallback, useContext, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import type { FgoCalculatorDrafts } from "@/modules/fgo/calculator-drafts";

type Tool = keyof FgoCalculatorDrafts;
type Draft<K extends Tool> = NonNullable<FgoCalculatorDrafts[K]>;
type DraftContext = {
  drafts: FgoCalculatorDrafts;
  disabled?: boolean;
  update: <K extends Tool>(tool: K, updater: (previous: FgoCalculatorDrafts[K]) => FgoCalculatorDrafts[K]) => void;
};
const CalculatorDrafts = createContext<DraftContext | null>(null);
export const useFgoCalculatorDisabled = () => useContext(CalculatorDrafts)?.disabled ?? false;

export function FgoCalculatorDraftProvider({ children, ...value }: DraftContext & { children: ReactNode }) {
  return <CalculatorDrafts.Provider value={value}>{children}</CalculatorDrafts.Provider>;
}

/** Only user events publish drafts; mounting and fetching source data never mark the account dirty. */
export function useFgoCalculatorDraft<K extends Tool>(tool: K, initial: Draft<K> | (() => Draft<K>)): [Draft<K>, Dispatch<SetStateAction<Draft<K>>>] {
  const context = useContext(CalculatorDrafts);
  const [local, setLocal] = useState(initial);
  const update = context?.update;
  const setDraft = useCallback<Dispatch<SetStateAction<Draft<K>>>>((action) => {
    if (!update) { setLocal(action); return; }
    update(tool, (previous) => {
      const current = (previous ?? local) as Draft<K>;
      return typeof action === "function" ? action(current) : action;
    });
  }, [local, tool, update]);
  return [(context?.drafts[tool] ?? local) as Draft<K>, setDraft];
}
