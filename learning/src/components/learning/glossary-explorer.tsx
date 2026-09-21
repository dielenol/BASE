"use client";

import {
  ArrowLeft,
  BookOpenText,
  ExternalLink,
  Info,
  Search,
  X,
} from "lucide-react";
import {
  createContext,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { glossaryEntries } from "@learning/lib/content/glossary";
import { cn } from "@/lib/utils";

/**
 * 용어집 UI가 실제로 읽는 최소 형태.
 * 공통 커리큘럼 용어집과 번외 하드웨어 용어집이 같은 시트 UI를 공유한다.
 */
export type GlossaryDisplayEntry = {
  readonly id: string;
  readonly term: string;
  readonly aliases: readonly string[];
  readonly category: string;
  readonly definition: string;
  readonly whyItMatters: string;
  readonly lookFor: string;
  readonly example?: string;
  readonly related: readonly string[];
  readonly sources: readonly { readonly title: string; readonly url: string }[];
};

type GlossaryContextValue = {
  openSearch: () => void;
  openTerm: (termId: string) => void;
  getEntry: (termId: string) => GlossaryDisplayEntry | undefined;
};

const GlossaryContext = createContext<GlossaryContextValue | null>(null);

const subscribeToHydration = () => () => undefined;
const clientSnapshot = () => true;
const serverSnapshot = () => false;

function useGlossaryHydrated() {
  // Static lesson HTML can arrive before React can handle glossary clicks.
  return useSyncExternalStore(
    subscribeToHydration,
    clientSnapshot,
    serverSnapshot,
  );
}

function rememberFocusedElement() {
  return document.activeElement instanceof HTMLElement
    ? document.activeElement
    : null;
}

function normalize(value: string) {
  return value.trim().toLocaleLowerCase("ko");
}

function matchesQuery(entry: GlossaryDisplayEntry, query: string) {
  const searchable = [
    entry.term,
    ...entry.aliases,
    entry.category,
    entry.definition,
    entry.whyItMatters,
    entry.lookFor,
  ]
    .join(" ")
    .toLocaleLowerCase("ko");

  return searchable.includes(query);
}

function searchRank(entry: GlossaryDisplayEntry, query: string) {
  const term = normalize(entry.term);
  const aliases = entry.aliases.map(normalize);

  if (term === query) return 0;
  if (aliases.includes(query)) return 1;
  if (term.startsWith(query)) return 2;
  if (aliases.some((alias) => alias.startsWith(query))) return 3;
  return 4;
}

function useGlossary() {
  const value = useContext(GlossaryContext);

  if (!value) {
    throw new Error(
      "Glossary components must be used inside GlossaryProvider.",
    );
  }

  return value;
}

function SearchResults({
  entries,
  onSelect,
}: {
  entries: readonly GlossaryDisplayEntry[];
  onSelect: (termId: string) => void;
}) {
  if (!entries.length) {
    return (
      <div className="rounded-xl border border-dashed border-border p-8 text-center">
        <p className="font-medium">일치하는 용어가 없습니다.</p>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          한국어 또는 영문 용어로 다시 검색해 보세요.
        </p>
      </div>
    );
  }

  return (
    <ul className="grid gap-2" aria-label="용어 검색 결과">
      {entries.map((entry) => (
        <li key={entry.id}>
          <Button
            variant="ghost"
            type="button"
            onClick={() => onSelect(entry.id)}
            className="group block h-auto whitespace-normal sm:h-auto w-full rounded-xl border border-border bg-card/45 p-4 text-left transition-colors hover:border-primary/30 hover:bg-primary/5 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-foreground group-hover:text-primary">
                {entry.term}
              </span>
              <Badge variant="secondary" className="text-[10px]">
                {entry.category}
              </Badge>
            </span>
            <span className="mt-2 line-clamp-2 block text-sm leading-6 text-muted-foreground">
              {entry.definition}
            </span>
          </Button>
        </li>
      ))}
    </ul>
  );
}

function EntryDetail({
  entry,
  getEntry,
  headingRef,
  onBack,
  onSelectRelated,
}: {
  entry: GlossaryDisplayEntry;
  getEntry: (termId: string) => GlossaryDisplayEntry | undefined;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onBack: () => void;
  onSelectRelated: (termId: string) => void;
}) {
  return (
    <article>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="-ml-2 mb-5"
        onClick={onBack}
      >
        <ArrowLeft /> 전체 용어
      </Button>

      <Badge variant="secondary">{entry.category}</Badge>
      <h3
        ref={headingRef}
        tabIndex={-1}
        className="mt-3 rounded-sm text-2xl font-semibold tracking-[-0.03em] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
      >
        {entry.term}
      </h3>
      {entry.aliases.length ? (
        <p className="mt-2 text-xs leading-5 text-muted-foreground">
          함께 찾을 수 있는 말 · {entry.aliases.join(" · ")}
        </p>
      ) : null}

      <p className="mt-6 text-base leading-7 text-foreground">
        {entry.definition}
      </p>

      <div className="mt-7 grid gap-4">
        <section className="rounded-xl border border-border bg-card/45 p-4">
          <h4 className="text-sm font-medium">왜 중요한가</h4>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            {entry.whyItMatters}
          </p>
        </section>
        <section className="rounded-xl border border-border bg-card/45 p-4">
          <h4 className="text-sm font-medium">직접 확인할 때</h4>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            {entry.lookFor}
          </p>
        </section>
        {entry.example ? (
          <section className="rounded-xl border border-primary/20 bg-primary/6 p-4">
            <h4 className="text-sm font-medium">예시</h4>
            <p className="mt-2 font-mono text-xs leading-6 text-muted-foreground">
              {entry.example}
            </p>
          </section>
        ) : null}
      </div>

      {entry.related.length ? (
        <section className="mt-8">
          <h4 className="text-sm font-medium">연결해서 볼 용어</h4>
          <div className="mt-3 flex flex-wrap gap-2">
            {entry.related.map((termId) => {
              const related = getEntry(termId);
              if (!related) return null;

              return (
                <Button
                  key={termId}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onSelectRelated(termId)}
                >
                  {related.term}
                </Button>
              );
            })}
          </div>
        </section>
      ) : null}

      <section className="mt-8 border-t border-border pt-6">
        <h4 className="text-sm font-medium">공식 자료</h4>
        <ul className="mt-3 grid gap-2">
          {entry.sources.map((source) => (
            <li key={source.url}>
              <a
                href={source.url}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5 text-sm text-muted-foreground transition-colors hover:border-primary/25 hover:text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                {source.title}
                <ExternalLink className="size-3.5 shrink-0" aria-hidden />
              </a>
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}

export function GlossaryProvider({
  children,
  entries = glossaryEntries,
  loadEntries,
  title = "커리큘럼 개념 용어집",
  description = "레슨을 벗어나지 않고 정의, 관찰 지점, 연결 개념을 찾아봅니다.",
  searchPlaceholder = "예: 캐시, 렌더링, 트랜잭션, RAG",
  emptyLabel = "커리큘럼 핵심 용어",
}: {
  children: ReactNode;
  /** 생략하면 공통 커리큘럼 용어집을 사용한다. */
  entries?: readonly GlossaryDisplayEntry[];
  /** 시트를 처음 열 때 전체 용어를 불러온다. entries는 즉시 표시할 용어다. */
  loadEntries?: () => Promise<readonly GlossaryDisplayEntry[]>;
  title?: string;
  description?: string;
  searchPlaceholder?: string;
  emptyLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedTermId, setSelectedTermId] = useState<string | null>(null);
  const [loadedEntries, setLoadedEntries] = useState<
    readonly GlossaryDisplayEntry[] | null
  >(null);
  const [loadStatus, setLoadStatus] = useState<"idle" | "loading" | "error">(
    "idle",
  );
  const loadRequestRef = useRef<Promise<void> | null>(null);
  const availableEntries = loadedEntries ?? entries;
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const detailHeadingRef = useRef<HTMLHeadingElement>(null);
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const deferredQuery = useDeferredValue(query);
  const normalizedQuery = normalize(deferredQuery);
  const entryById = useMemo(
    () => new Map(availableEntries.map((entry) => [entry.id, entry])),
    [availableEntries],
  );
  const getEntry = useCallback(
    (termId: string) => entryById.get(termId),
    [entryById],
  );
  const filteredEntries = useMemo(
    () =>
      normalizedQuery
        ? [...availableEntries]
            .filter((entry) => matchesQuery(entry, normalizedQuery))
            .sort(
              (left, right) =>
                searchRank(left, normalizedQuery) -
                searchRank(right, normalizedQuery),
            )
        : availableEntries,
    [availableEntries, normalizedQuery],
  );
  const selectedEntry = selectedTermId ? getEntry(selectedTermId) : undefined;
  const showSearchResults = Boolean(normalizedQuery) || !selectedEntry;

  const loadFullGlossary = useCallback(() => {
    if (!loadEntries || loadRequestRef.current) return;

    setLoadStatus("loading");
    // Keep the fulfilled request, too: reopening the sheet reuses its result.
    loadRequestRef.current = Promise.resolve()
      .then(loadEntries)
      .then(
        (fullEntries) => {
          setLoadedEntries(fullEntries);
          setLoadStatus("idle");
        },
        () => {
          loadRequestRef.current = null;
          setLoadStatus("error");
        },
      );
  }, [loadEntries]);

  const scrollContentToTop = useCallback(() => {
    scrollAreaRef.current
      ?.querySelector<HTMLElement>("[data-slot='scroll-area-viewport']")
      ?.scrollTo({ top: 0 });
  }, []);

  const focusDetailHeading = useCallback(() => {
    scrollContentToTop();
    const heading = detailHeadingRef.current;
    if (!heading) return;

    heading.focus();
    heading.scrollIntoView({ block: "start" });
  }, [scrollContentToTop]);

  const openSearch = useCallback(() => {
    returnFocusRef.current = rememberFocusedElement();
    setSelectedTermId(null);
    setQuery("");
    setOpen(true);
    loadFullGlossary();
  }, [loadFullGlossary]);

  const openTerm = useCallback(
    (termId: string) => {
      if (!getEntry(termId)) return;

      returnFocusRef.current = rememberFocusedElement();
      setSelectedTermId(termId);
      setQuery("");
      setOpen(true);
      loadFullGlossary();
    },
    [getEntry, loadFullGlossary],
  );

  const selectTerm = useCallback((termId: string) => {
    setSelectedTermId(termId);
    setQuery("");
  }, []);

  const showAllTerms = useCallback(() => {
    setSelectedTermId(null);
    setQuery("");
    window.requestAnimationFrame(() => {
      scrollContentToTop();
      inputRef.current?.focus();
    });
  }, [scrollContentToTop]);

  const contextValue = useMemo(
    () => ({ openSearch, openTerm, getEntry }),
    [getEntry, openSearch, openTerm],
  );

  useEffect(() => {
    if (!open || showSearchResults || !selectedEntry) return;

    const frame = window.requestAnimationFrame(focusDetailHeading);
    return () => window.cancelAnimationFrame(frame);
  }, [focusDetailHeading, open, selectedEntry, showSearchResults]);

  useEffect(() => {
    if (!open || !showSearchResults) return;
    scrollContentToTop();
  }, [normalizedQuery, open, scrollContentToTop, showSearchResults]);

  return (
    <GlossaryContext.Provider value={contextValue}>
      {children}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          showCloseButton={false}
          className="gap-0 data-[side=right]:w-[calc(100%-1.5rem)] sm:max-w-2xl sm:data-[side=right]:w-full"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            if (showSearchResults) {
              window.requestAnimationFrame(() => inputRef.current?.focus());
            }
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            returnFocusRef.current?.focus();
          }}
        >
          <SheetClose asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="absolute right-3 top-3"
              aria-label="닫기"
            >
              <X aria-hidden />
            </Button>
          </SheetClose>
          <SheetHeader className="border-b border-border px-5 py-5 pr-14 sm:px-7">
            <SheetTitle className="flex items-center gap-2 text-lg">
              <BookOpenText className="size-5 text-primary" aria-hidden />
              {title}
            </SheetTitle>
            <SheetDescription className="leading-6">
              {description}
            </SheetDescription>
            <div className="relative mt-4">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <label htmlFor="lesson-glossary-search" className="sr-only">
                개념 용어 검색
              </label>
              <Input
                ref={inputRef}
                id="lesson-glossary-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={searchPlaceholder}
                className="pl-9"
              />
            </div>
            <p
              className="mt-2 text-xs text-muted-foreground"
              aria-live="polite"
            >
              {loadStatus === "loading"
                ? "전체 용어를 불러오는 중입니다."
                : normalizedQuery
                  ? `${filteredEntries.length}개 검색 결과`
                  : selectedEntry
                    ? `${selectedEntry.term} 상세 설명`
                    : `${emptyLabel} ${availableEntries.length}개`}
            </p>
            {loadStatus === "error" ? (
              <div role="alert" className="mt-3 text-sm">
                <p className="text-muted-foreground">
                  전체 용어를 불러오지 못했습니다. 현재 단원의 용어는 계속 볼 수
                  있습니다.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-2"
                  onClick={loadFullGlossary}
                >
                  용어집 다시 불러오기
                </Button>
              </div>
            ) : null}
          </SheetHeader>

          <ScrollArea ref={scrollAreaRef} className="min-h-0 flex-1">
            <div className="p-5 sm:p-7">
              {showSearchResults ? (
                loadStatus === "loading" && !filteredEntries.length ? null : (
                  <SearchResults
                    entries={filteredEntries}
                    onSelect={selectTerm}
                  />
                )
              ) : selectedEntry ? (
                <EntryDetail
                  entry={selectedEntry}
                  getEntry={getEntry}
                  headingRef={detailHeadingRef}
                  onBack={showAllTerms}
                  onSelectRelated={selectTerm}
                />
              ) : null}
            </div>
          </ScrollArea>
        </SheetContent>
      </Sheet>
    </GlossaryContext.Provider>
  );
}

export function GlossaryLauncher({ className }: { className?: string }) {
  const { openSearch } = useGlossary();
  const hydrated = useGlossaryHydrated();

  return (
    <Button
      type="button"
      variant="outline"
      disabled={!hydrated}
      className={cn("w-full justify-between transition-colors", className)}
      onClick={openSearch}
    >
      용어 검색하기 <Search aria-hidden />
    </Button>
  );
}

export function GlossaryTerm({
  id,
  children,
}: {
  id: string;
  children?: ReactNode;
}) {
  const { openTerm, getEntry } = useGlossary();
  const hydrated = useGlossaryHydrated();
  const entry = getEntry(id);

  if (!entry) return <>{children ?? id}</>;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          type="button"
          disabled={!hydrated}
          onClick={() => openTerm(id)}
          className="group h-auto sm:h-auto p-0 text-[1em] leading-[inherit] whitespace-normal mx-0.5 inline-flex items-baseline gap-0.5 rounded-sm border-b border-dotted border-primary/70 font-medium text-foreground underline-offset-4 transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
        >
          <span>{children ?? entry.term}</span>
          <span className="sr-only"> 용어 설명 열기</span>
          <Info
            className="size-3 self-center text-primary/70 group-hover:text-primary"
            aria-hidden
          />
        </Button>
      </TooltipTrigger>
      <TooltipContent
        sideOffset={7}
        className="block max-w-sm p-3 text-left leading-5"
      >
        <span className="block font-medium">{entry.term}</span>
        <span className="mt-1 block text-background/85">
          {entry.definition}
        </span>
        <span className="mt-1.5 block text-[10px] text-background/65">
          클릭하면 전체 설명과 연결 개념을 볼 수 있습니다.
        </span>
      </TooltipContent>
    </Tooltip>
  );
}
