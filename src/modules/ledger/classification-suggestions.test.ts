import { describe, expect, it } from "vitest";

import {
  buildClassificationSuggestions,
  buildClassificationSuggestionsFromSamples,
  normalizeMerchantKey,
  type Category,
  type ClassificationSuggestionSample,
  type LedgerEntry,
} from "@/modules/ledger/domain";

describe("weighted classification suggestions", () => {
  it("merges singleton Unicode merchant groups without losing their evidence", () => {
    const samples = ["Ｆｏｏ™！", "FOOtm"].map((merchantName, index) => ({
      merchantName,
      merchantKey: normalizeMerchantKey(merchantName),
      category: "개인 생활비" as const,
      aggregationStatus: "included" as const,
      paymentMethod: "bank-account" as const,
      sampleCount: 1,
      lastPosition: index,
    }));
    expect(buildClassificationSuggestionsFromSamples(samples)).toEqual([{
      merchantKey: "footm", merchantName: "FOOtm", category: "개인 생활비",
      aggregationStatus: "included", paymentMethod: "bank-account", sampleCount: 2,
    }]);
  });

  it("preserves oldest labels and first-appearance tie ordering when groups overlap", () => {
    const first: Category = "개인 생활비";
    const second: Category = "개인 식비/카페";
    const entries = [
      entry("0", "Foo!", first), entry("1", "FOO", second),
      entry("2", "FOO", first), entry("3", "Foo!", second),
      entry("4", "Foo!", first), entry("5", "Foo!", second),
    ];
    const sample = (merchantName: string, category: Category, sampleCount: number, lastPosition: number): ClassificationSuggestionSample => ({
      merchantKey: "foo", merchantName, category, sampleCount, lastPosition,
      aggregationStatus: "included", paymentMethod: "bank-account",
    });
    const grouped = [
      sample("Foo!", first, 2, 4), sample("FOO", second, 1, 1),
      sample("FOO", first, 1, 2), sample("Foo!", second, 2, 5),
    ];
    expect(buildClassificationSuggestionsFromSamples(grouped)).toEqual(buildClassificationSuggestions(entries));
    expect(buildClassificationSuggestionsFromSamples(grouped).map((item) => item.category)).toEqual([first, second]);
    expect(buildClassificationSuggestionsFromSamples(grouped).map((item) => item.merchantName)).toEqual(["Foo!", "Foo!"]);
  });
});

function entry(id: string, title: string, category: Category): LedgerEntry {
  return {
    id, title, category, amount: 100, date: "2020-01-01", account: "계좌",
    kind: "expense", cadence: "variable", repeat: "none", settled: true,
  };
}
