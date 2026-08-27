"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { CreditCard } from "@/modules/ledger/domain";

const MANUAL_CARD_VALUE = "__manual-card__";

export function CreditCardSelect({
  id,
  creditCards,
  value,
  onValueChange,
}: {
  id: string;
  creditCards: readonly CreditCard[];
  value: string | null;
  onValueChange: (value: string | null) => void;
}) {
  return (
    <Select
      value={value ?? MANUAL_CARD_VALUE}
      onValueChange={(nextValue) => {
        onValueChange(nextValue === MANUAL_CARD_VALUE ? null : nextValue);
      }}
    >
      <SelectTrigger id={id} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {creditCards.map((card) => (
          <SelectItem key={card.id} value={card.id}>{card.name}</SelectItem>
        ))}
        <SelectItem value={MANUAL_CARD_VALUE}>직접 입력(기존 방식)</SelectItem>
      </SelectContent>
    </Select>
  );
}
