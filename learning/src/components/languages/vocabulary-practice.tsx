"use client";

import { useState } from "react";

import { SpeakButton, type LanguageSpeechLang } from "@learning/components/languages/language-speech";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type VocabularyWord = { term: string; meaning: string; reading?: string };

type VocabularyMode = "all" | "meaning" | "term";

const MODES: { value: VocabularyMode; label: string }[] = [
  { value: "all", label: "모두 보기" },
  { value: "meaning", label: "뜻 가리기" },
  { value: "term", label: "단어 가리기" },
];

function modeInstruction(mode: VocabularyMode, lang: LanguageSpeechLang) {
  if (mode === "meaning") return "단어를 보고 한국어 뜻을 말한 뒤 뜻 보기로 확인하세요. 틀린 단어는 다음 날 먼저 다시 봅니다.";
  if (mode === "term") {
    return lang === "ja"
      ? "뜻을 보고 일본어를 가나로 노트에 쓴 뒤 단어 보기로 확인하세요. 한자는 읽기를 우선하고 가나 쓰기를 허용합니다."
      : "뜻을 보고 영어 철자를 노트에 쓴 뒤 단어 보기로 확인하세요. 소리로 외운 단어도 철자를 한 번 써 봅니다.";
  }
  return "단어만 외우기보다 예문 속에서 찾고, 내 상황에 맞춘 짧은 문장에 한 번씩 써 보세요. 뜻이나 단어를 가리는 방식으로 바꾸면 떠올리기 연습이 됩니다.";
}

export function VocabularyPractice({ lang, words }: { lang: LanguageSpeechLang; words: VocabularyWord[] }) {
  const [mode, setMode] = useState<VocabularyMode>("all");
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(() => new Set());

  const changeMode = (value: string) => {
    setMode(value as VocabularyMode);
    setRevealed(new Set());
  };

  const reveal = (term: string) => {
    setRevealed((previous) => new Set(previous).add(term));
  };

  return (
    <Tabs value={mode} onValueChange={changeMode} className="gap-3">
      <TabsList aria-label="어휘 연습 방식" className="h-auto max-w-full flex-wrap group-data-horizontal/tabs:h-auto">
        {/* Size each tab to its label: equal-width tabs crowd the longest label on a Fold cover screen. */}
        {MODES.map((entry) => <TabsTrigger key={entry.value} value={entry.value} className="flex-none px-3">{entry.label}</TabsTrigger>)}
      </TabsList>
      {MODES.map((entry) => (
        <TabsContent key={entry.value} value={entry.value} className="space-y-4">
          <p className="text-sm leading-6 text-muted-foreground">{modeInstruction(entry.value, lang)}</p>
          {entry.value !== "all" ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm font-medium" aria-live="polite">확인 {revealed.size}/{words.length}</p>
              <Button type="button" variant="outline" size="sm" onClick={() => setRevealed(new Set())}>모두 다시 가리기</Button>
            </div>
          ) : null}
          <dl className="grid gap-3 sm:grid-cols-2">
            {words.map((word, index) => {
              const showTerm = entry.value !== "term" || revealed.has(word.term);
              const showMeaning = entry.value !== "meaning" || revealed.has(word.term);
              return (
                <div key={word.term} className="min-w-0 rounded-xl border border-border p-4">
                  <dt className="flex min-w-0 items-center justify-between gap-2">
                    {showTerm ? (
                      <>
                        <span lang={lang} className="min-w-0 break-words text-base font-medium">{word.term}</span>
                        <SpeakButton id={`vocabulary-${index}`} text={word.term} label={word.term} className="-mr-1 shrink-0" />
                      </>
                    ) : (
                      <Button type="button" variant="outline" size="sm" aria-label={`${word.meaning} 단어 보기`} onClick={() => reveal(word.term)}>단어 보기</Button>
                    )}
                  </dt>
                  {word.reading && showTerm ? <dd className="mt-1 text-xs leading-5 text-muted-foreground">읽기 · <span lang={lang}>{word.reading}</span></dd> : null}
                  <dd className="mt-2 text-sm leading-6 text-muted-foreground">
                    {showMeaning
                      ? word.meaning
                      : <Button type="button" variant="outline" size="sm" aria-label={`${word.term} 뜻 보기`} onClick={() => reveal(word.term)}>뜻 보기</Button>}
                  </dd>
                </div>
              );
            })}
          </dl>
        </TabsContent>
      ))}
    </Tabs>
  );
}
