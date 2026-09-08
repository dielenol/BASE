"use client";

import type { ReactNode } from "react";

import {
  type GlossaryDisplayEntry,
  GlossaryProvider,
} from "@learning/components/learning/glossary-explorer";

async function loadHardwareGlossary() {
  const { hardwareGlossaryEntries } = await import("@learning/lib/hardware/glossary");
  return hardwareGlossaryEntries;
}

export function HardwareGlossaryProvider({
  children,
  entries,
}: {
  children: ReactNode;
  entries: readonly GlossaryDisplayEntry[];
}) {
  return (
    <GlossaryProvider
      entries={entries}
      loadEntries={loadHardwareGlossary}
      title="하드웨어 용어집"
      description="본체·모니터·음향 용어의 정의, 어디서 확인하는지, 함께 볼 개념을 화면을 벗어나지 않고 찾습니다."
      searchPlaceholder="예: 캐시, PCIe, 주사율, 임피던스"
      emptyLabel="하드웨어 용어"
    >
      {children}
    </GlossaryProvider>
  );
}
