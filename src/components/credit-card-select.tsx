"use client";

import { useRef, useState } from "react";

import { CreditCardDialog } from "@/components/ledger-credit-card-dialog";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CREDIT_CARD_CATALOG, findRegisteredCatalogCard, type CreditCardCatalogId } from "@/modules/ledger/credit-card-catalog";
import type { CreditCard } from "@/modules/ledger/domain";

const MANUAL_CARD_VALUE = "__manual-card__";

export function CreditCardSelect({
  id,
  creditCards,
  value,
  onValueChange,
  disabled = false,
  emptyLabel = "직접 입력(기존 방식)",
}: {
  id: string;
  creditCards: readonly CreditCard[];
  value: CreditCard | null;
  onValueChange: (value: CreditCard | null) => void;
  disabled?: boolean;
  emptyLabel?: string;
}) {
  const [registrationId, setRegistrationId] = useState<CreditCardCatalogId | null>(null);
  const registrationCard = CREDIT_CARD_CATALOG.find((card) => card.id === registrationId);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const registeredCards = value && !creditCards.some((card) => card.id === value.id)
    ? [...creditCards, value]
    : creditCards;
  const unregisteredCards = CREDIT_CARD_CATALOG.filter((card) => (
    !findRegisteredCatalogCard(registeredCards, card.id)
  ));

  return (
    <>
      <Select
        disabled={disabled}
        value={value?.id ?? MANUAL_CARD_VALUE}
        onValueChange={(nextValue) => {
          const catalogCard = unregisteredCards.find((card) => `catalog:${card.id}` === nextValue);
          if (catalogCard) {
            setRegistrationId(catalogCard.id);
          } else if (nextValue === MANUAL_CARD_VALUE) {
            onValueChange(null);
          } else {
            const registeredCard = registeredCards.find((card) => card.id === nextValue);
            if (registeredCard) onValueChange(registeredCard);
          }
        }}
      >
        <SelectTrigger ref={triggerRef} id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent onCloseAutoFocus={(event) => {
          if (registrationId) event.preventDefault();
        }}>
          {registeredCards.map((card) => (
            <SelectItem key={card.id} value={card.id}>{card.name}</SelectItem>
          ))}
          {unregisteredCards.length > 0 && <SelectGroup>
            <SelectLabel>보유 카드 · 처음 선택 시 결제 정보 설정</SelectLabel>
            {unregisteredCards.map((card) => (
              <SelectItem key={card.id} value={`catalog:${card.id}`}>{card.name}</SelectItem>
            ))}
          </SelectGroup>}
          <SelectItem value={MANUAL_CARD_VALUE}>{emptyLabel}</SelectItem>
        </SelectContent>
      </Select>
      <CreditCardDialog
        key={registrationId}
        trigger={null}
        defaultName={registrationCard?.name}
        catalogCardId={registrationCard?.id}
        open={registrationId !== null}
        onOpenChange={(open) => { if (!open) setRegistrationId(null); }}
        onSaved={onValueChange}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          triggerRef.current?.focus();
        }}
      />
    </>
  );
}
