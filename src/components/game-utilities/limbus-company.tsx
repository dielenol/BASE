"use client";

import { useState } from "react";

import { UtilityFields, UtilitySection, UtilityTable } from "@/components/game-utilities/shared";
import { Button } from "@/components/ui/button";
import { LIMBUS_UTILITY, limbusShareCode } from "@/modules/game-hub/utilities/limbus-company";
import type { GameUtilityProps } from "@/modules/game-hub/utilities/types";

export function LimbusUtility({ profile, draft, disabled, onChange }: GameUtilityProps) {
  const [copyResult, setCopyResult] = useState<{ code: string; message: string } | null>(null);
  const code = limbusShareCode(draft.fields);
  const fields = profile.fields.filter((field) => ["keyword", "content", "version", "shareCode", "favorite"].includes(field.key));

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setCopyResult({ code, message: "공유 코드를 복사했습니다." });
    } catch {
      setCopyResult({ code, message: "복사하지 못했습니다. 공유 코드 입력란에서 직접 복사해 주세요." });
    }
  }

  return <div className="min-w-0 space-y-4">
    <UtilitySection title="덱 프리셋" description="공유 코드는 원문 그대로 저장·복사하며, 인격이나 게임 데이터로 해석하지 않습니다. 편집한 내용은 기록 저장 버튼으로 저장하세요.">
      <UtilityFields fields={fields} value={draft.fields} disabled={disabled} onChange={(next) => onChange({ ...draft, fields: next })} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" disabled={disabled || !code.trim()} onClick={() => void copyCode()}>공유 코드 복사</Button>
        <p role="status" className="text-sm text-muted-foreground">{copyResult?.code === code ? copyResult.message : ""}</p>
      </div>
    </UtilitySection>
    {LIMBUS_UTILITY.tables.map((table) => <UtilityTable key={table.key} table={table} value={draft.tables[table.key] ?? []} disabled={disabled}
      onChange={(next) => onChange({ ...draft, tables: { ...draft.tables, [table.key]: next } })} />)}
  </div>;
}
