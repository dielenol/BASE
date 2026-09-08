"use client";

import { ChevronDown, ExternalLink, Search } from "lucide-react";
import { useDeferredValue, useId, useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type IndexEntry = {
  readonly id: string;
  readonly term: string;
  readonly aliases: readonly string[];
  readonly category: string;
  readonly definition: string;
  readonly whyItMatters: string;
  readonly lookFor: string;
  readonly example: string;
  readonly related: readonly string[];
  readonly sources: readonly { readonly title: string; readonly url: string }[];
};

type OwnerUnit = { readonly slug: string; readonly title: string };

function normalize(value: string) {
  return value.trim().toLocaleLowerCase("ko");
}

function matches(entry: IndexEntry, query: string) {
  return [entry.term, ...entry.aliases, entry.category, entry.definition]
    .join(" ")
    .toLocaleLowerCase("ko")
    .includes(query);
}

/**
 * 용어를 한 번에 모두 펼치면 문서가 지나치게 커지므로,
 * 목록은 요약만 그리고 상세는 선택한 항목에서만 펼친다.
 */
export function GlossaryIndex({
  entries,
  categories,
  ownerByTermId,
}: {
  entries: readonly IndexEntry[];
  categories: readonly string[];
  ownerByTermId: Record<string, OwnerUnit>;
}) {
  const searchId = useId();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const deferredQuery = useDeferredValue(query);
  const normalizedQuery = normalize(deferredQuery);

  const termById = useMemo(
    () => new Map(entries.map((entry) => [entry.id, entry])),
    [entries],
  );

  const visible = useMemo(
    () =>
      entries.filter(
        (entry) =>
          (!category || entry.category === category) &&
          (!normalizedQuery || matches(entry, normalizedQuery)),
      ),
    [category, entries, normalizedQuery],
  );

  const countByCategory = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of entries) {
      counts.set(entry.category, (counts.get(entry.category) ?? 0) + 1);
    }
    return counts;
  }, [entries]);

  return (
    <div className="space-y-6">
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <label htmlFor={searchId} className="sr-only">
          하드웨어 용어 검색
        </label>
        <Input
          id={searchId}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="예: PCIe, 주사율, 임피던스, 쓰기 증폭"
          className="pl-9"
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          variant="ghost"
          type="button"
          onClick={() => setCategory(null)}
          aria-pressed={category === null}
          className={cn(
            "rounded-full border px-3 py-1.5 text-xs transition-colors",
            category === null
              ? "border-primary/40 bg-primary/10 text-primary"
              : "border-border text-muted-foreground hover:text-foreground",
          )}
        >
          전체 <span className="ml-1">{entries.length}</span>
        </Button>
        {categories.map((name) => (
          <Button
            variant="ghost"
            key={name}
            type="button"
            onClick={() => setCategory(name === category ? null : name)}
            aria-pressed={name === category}
            className={cn(
              "rounded-full border px-3 py-1.5 text-xs transition-colors",
              name === category
                ? "border-primary/40 bg-primary/10 text-primary"
                : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            {name}{" "}
            <span className="ml-1">{countByCategory.get(name) ?? 0}</span>
          </Button>
        ))}
      </div>

      <p className="text-xs text-muted-foreground" aria-live="polite">
        {visible.length}개 표시 중
      </p>

      {visible.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          일치하는 용어가 없습니다. 한국어 또는 영문 용어로 다시 검색해 보세요.
        </p>
      ) : (
        <ul className="grid gap-2">
          {visible.map((entry) => {
            const open = openId === entry.id;
            const owner = ownerByTermId[entry.id];
            return (
              <li
                key={entry.id}
                className="overflow-hidden rounded-xl border border-border bg-card/45"
              >
                <Button
                  variant="ghost"
                  type="button"
                  onClick={() => setOpenId(open ? null : entry.id)}
                  aria-expanded={open}
                  className="h-auto whitespace-normal sm:h-auto flex w-full items-start gap-3 p-4 text-left transition-colors hover:bg-primary/5 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{entry.term}</span>
                      <Badge variant="secondary" className="text-[10px]">
                        {entry.category}
                      </Badge>
                    </span>
                    <span
                      className={cn(
                        "mt-1.5 block text-sm leading-6 text-muted-foreground",
                        !open && "line-clamp-1",
                      )}
                    >
                      {entry.definition}
                    </span>
                  </span>
                  <ChevronDown
                    className={cn(
                      "mt-1 size-4 shrink-0 text-muted-foreground transition-transform",
                      open && "rotate-180",
                    )}
                    aria-hidden
                  />
                </Button>

                {open ? (
                  <div className="border-t border-border p-4 sm:p-5">
                    {entry.aliases.length ? (
                      <p className="text-xs text-muted-foreground">
                        함께 찾을 수 있는 말 · {entry.aliases.join(" · ")}
                      </p>
                    ) : null}
                    <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                      <div className="rounded-lg border border-border bg-background/45 p-3.5">
                        <dt className="text-xs font-medium">왜 중요한가</dt>
                        <dd className="mt-1.5 text-xs leading-5 text-muted-foreground">
                          {entry.whyItMatters}
                        </dd>
                      </div>
                      <div className="rounded-lg border border-border bg-background/45 p-3.5">
                        <dt className="text-xs font-medium">직접 확인할 때</dt>
                        <dd className="mt-1.5 text-xs leading-5 text-muted-foreground">
                          {entry.lookFor}
                        </dd>
                      </div>
                    </dl>
                    <p className="mt-3 rounded-lg bg-primary/6 px-3 py-2 font-mono text-xs leading-5 text-muted-foreground">
                      {entry.example}
                    </p>
                    <div className="mt-4 flex flex-wrap items-center gap-1.5">
                      {entry.related.map((relatedId) => {
                        const related = termById.get(relatedId);
                        if (!related) return null;
                        return (
                          <Button
                            key={relatedId}
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setOpenId(relatedId)}
                          >
                            {related.term}
                          </Button>
                        );
                      })}
                    </div>
                    <div className="mt-4 flex flex-wrap items-center gap-3">
                      {entry.sources.map((source) => (
                        <a
                          key={source.url}
                          href={source.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
                        >
                          {source.title}
                          <ExternalLink className="size-3" aria-hidden />
                        </a>
                      ))}
                      {owner ? (
                        <a
                          href={`/learning/hardware/${owner.slug}`}
                          className="text-xs text-primary underline underline-offset-4"
                        >
                          {owner.title}에서 배우기
                        </a>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
