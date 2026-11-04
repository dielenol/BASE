"use client";

import { useState } from "react";

import { SpeakButton, useLanguageSpeechStatus, type LanguageSpeechLang } from "@learning/components/languages/language-speech";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type ExampleSentence = { text: string; meaning: string; reading?: string };

type ExampleMode = "all" | "hide-text" | "listen";

const MODES: { value: ExampleMode; label: string }[] = [
  { value: "all", label: "모두 보기" },
  { value: "hide-text", label: "원문 가리기" },
  { value: "listen", label: "듣기만" },
];

function modeInstruction(mode: ExampleMode) {
  if (mode === "hide-text") return "한국어 뜻만 보고 원문을 말한 뒤 원문 보기로 비교하세요. 듣기 버튼으로 먼저 들어도 됩니다.";
  if (mode === "listen") return "글 없이 듣고 받아쓰거나 따라 말한 뒤 원문·뜻 보기로 확인하세요.";
  return "뜻을 확인한 뒤 원문을 천천히 두 번 읽으세요. 원문을 가리고 한국어 뜻만 보고 말한 다음, 녹음을 듣고 예문과 다른 부분 하나를 고칩니다.";
}

export function ExamplePractice({ lang, examples }: { lang: LanguageSpeechLang; examples: ExampleSentence[] }) {
  const speechStatus = useLanguageSpeechStatus();
  const [mode, setMode] = useState<ExampleMode>("all");
  const [revealed, setRevealed] = useState<ReadonlySet<number>>(() => new Set());

  const changeMode = (value: string) => {
    setMode(value as ExampleMode);
    setRevealed(new Set());
  };

  const reveal = (index: number) => {
    setRevealed((previous) => new Set(previous).add(index));
  };

  return (
    <Tabs value={mode} onValueChange={changeMode} className="gap-3">
      <TabsList aria-label="예문 연습 방식" className="h-auto max-w-full flex-wrap group-data-horizontal/tabs:h-auto">
        {/* Size each tab to its label: equal-width tabs crowd the longest label on a Fold cover screen. */}
        {MODES.map((entry) => <TabsTrigger key={entry.value} value={entry.value} className="flex-none px-3">{entry.label}</TabsTrigger>)}
      </TabsList>
      {MODES.map((entry) => (
        <TabsContent key={entry.value} value={entry.value} className="space-y-4">
          <p className="text-sm leading-6 text-muted-foreground">{modeInstruction(entry.value)}</p>
          {entry.value === "listen" && speechStatus !== "ready" ? (
            <p className="text-sm leading-6 text-muted-foreground">이 브라우저에서는 읽어 주기 음성을 쓸 수 없습니다. 아래 공식 자료의 음성으로 같은 구간을 듣고 받아쓰기를 해 보세요.</p>
          ) : null}
          <ul className="grid gap-3">
            {examples.map((example, index) => {
              const open = revealed.has(index);
              const showText = entry.value === "all" || open;
              const showMeaning = entry.value !== "listen" || open;
              const number = index + 1;
              return (
                <li key={`${index}-${example.text}`} className="min-w-0 rounded-xl border border-border bg-card/50 p-5">
                  <div className="flex min-w-0 items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-2">
                      {showText ? (
                        <>
                          <p lang={lang} className="whitespace-pre-wrap break-words text-lg leading-8">{example.text}</p>
                          {example.reading ? <p className="text-sm leading-6 text-muted-foreground">읽기 · <span lang={lang}>{example.reading}</span></p> : null}
                        </>
                      ) : null}
                      {showMeaning ? <p className="whitespace-pre-wrap text-sm leading-6 text-muted-foreground">{example.meaning}</p> : null}
                      {!showText ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label={entry.value === "listen" ? `예문 ${number} 원문·뜻 보기` : `예문 ${number} 원문 보기`}
                          onClick={() => reveal(index)}
                        >
                          {entry.value === "listen" ? "원문·뜻 보기" : "원문 보기"}
                        </Button>
                      ) : null}
                    </div>
                    <SpeakButton id={`example-${index}`} text={example.text} label={`예문 ${number}`} className="-mt-1 -mr-2 shrink-0" />
                  </div>
                </li>
              );
            })}
          </ul>
        </TabsContent>
      ))}
    </Tabs>
  );
}
