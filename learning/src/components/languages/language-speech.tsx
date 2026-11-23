"use client";

import { Square, Volume2 } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

export type LanguageSpeechLang = "en" | "ja";
/** `pending` is the server/hydration value: nothing speech-related renders until the browser is known. */
export type LanguageSpeechStatus = "pending" | "unsupported" | "missing-voice" | "ready";

type LanguageSpeechContextValue = {
  status: LanguageSpeechStatus;
  playingId: string | null;
  slow: boolean;
  setSlow: (slow: boolean) => void;
  speak: (id: string, text: string) => void;
};

const RATE_STORAGE_KEY = "life-os.language-speech-rate";
const NORMAL_RATE = 0.95;
const SLOW_RATE = 0.7;
const UTTERANCE_LANG: Record<LanguageSpeechLang, string> = { en: "en-GB", ja: "ja-JP" };
const EMPTY_VOICES: SpeechSynthesisVoice[] = [];

const LanguageSpeechContext = createContext<LanguageSpeechContextValue>({
  status: "pending",
  playingId: null,
  slow: false,
  setSlow: () => {},
  speak: () => {},
});

function subscribeToNothing() {
  return () => {};
}

function isSpeechSupported() {
  return typeof window !== "undefined" && "speechSynthesis" in window && typeof window.SpeechSynthesisUtterance === "function";
}

// getVoices() returns a fresh array on every call; keep the last list while its contents are unchanged
// so useSyncExternalStore sees a stable snapshot.
let cachedVoiceKey = "";
let cachedVoices = EMPTY_VOICES;

function getVoicesSnapshot() {
  if (!isSpeechSupported()) return EMPTY_VOICES;
  const voices = window.speechSynthesis.getVoices();
  const key = voices.map((voice) => `${voice.lang}|${voice.name}`).join("\n");
  if (key !== cachedVoiceKey) {
    cachedVoiceKey = key;
    cachedVoices = voices;
  }
  return cachedVoices;
}

function getServerVoicesSnapshot() {
  return EMPTY_VOICES;
}

function subscribeToVoices(onChange: () => void) {
  if (!isSpeechSupported()) return () => {};
  const synth = window.speechSynthesis;
  synth.addEventListener("voiceschanged", onChange);
  return () => synth.removeEventListener("voiceschanged", onChange);
}

function normaliseLang(lang: string) {
  return lang.replace("_", "-").toLowerCase();
}

function pickVoice(voices: SpeechSynthesisVoice[], lang: LanguageSpeechLang) {
  const matches = voices.filter((voice) => normaliseLang(voice.lang).startsWith(lang));
  if (lang === "en") {
    return matches.find((voice) => normaliseLang(voice.lang) === "en-gb")
      ?? matches.find((voice) => normaliseLang(voice.lang) === "en-us")
      ?? matches[0];
  }
  return matches[0];
}

function readStoredSlow() {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(RATE_STORAGE_KEY) === "slow";
  } catch {
    return false;
  }
}

function storeSlow(slow: boolean) {
  try {
    window.localStorage.setItem(RATE_STORAGE_KEY, slow ? "slow" : "normal");
  } catch {
    // Private mode or blocked storage: the choice still applies for this page.
  }
}

export function LanguageSpeechProvider({ lang, children }: { lang: LanguageSpeechLang; children: ReactNode }) {
  const hydrated = useSyncExternalStore(subscribeToNothing, () => true, () => false);
  const voices = useSyncExternalStore(subscribeToVoices, getVoicesSnapshot, getServerVoicesSnapshot);
  // The stored rate is read during the first client render; nothing that depends on it renders before hydration.
  const [slow, setSlowState] = useState(readStoredSlow);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const playingRef = useRef<string | null>(null);
  // The utterance currently allowed to clear the playing state; a stopped or replaced one may still report later.
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  const supported = hydrated && isSpeechSupported();
  const voice = supported ? pickVoice(voices, lang) : undefined;
  const status: LanguageSpeechStatus = !hydrated
    ? "pending"
    : !supported
      ? "unsupported"
      : voices.length > 0 && !voice
        ? "missing-voice"
        : "ready";

  useEffect(() => () => {
    utteranceRef.current = null;
    if (isSpeechSupported()) window.speechSynthesis.cancel();
  }, []);

  const setSlow = useCallback((next: boolean) => {
    setSlowState(next);
    storeSlow(next);
  }, []);

  const speak = useCallback((id: string, text: string) => {
    if (!isSpeechSupported()) return;
    const synth = window.speechSynthesis;
    if (playingRef.current === id) {
      utteranceRef.current = null;
      playingRef.current = null;
      setPlayingId(null);
      synth.cancel();
      return;
    }
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = voice ? voice.lang.replace("_", "-") : UTTERANCE_LANG[lang];
    if (voice) utterance.voice = voice;
    utterance.rate = slow ? SLOW_RATE : NORMAL_RATE;
    const release = () => {
      // A cancelled utterance reports after its successor started, even one for the same id; only the
      // utterance that is still current may clear the state.
      if (utteranceRef.current !== utterance) return;
      utteranceRef.current = null;
      playingRef.current = null;
      setPlayingId(null);
    };
    utterance.onend = release;
    utterance.onerror = release;
    utteranceRef.current = utterance;
    playingRef.current = id;
    setPlayingId(id);
    synth.speak(utterance);
  }, [lang, slow, voice]);

  return (
    <LanguageSpeechContext.Provider value={{ status, playingId, slow, setSlow, speak }}>
      {children}
    </LanguageSpeechContext.Provider>
  );
}

export function useLanguageSpeechStatus() {
  return useContext(LanguageSpeechContext).status;
}

export function SpeakButton({ id, text, label, className }: { id: string; text: string; label: string; className?: string }) {
  const { status, playingId, speak } = useContext(LanguageSpeechContext);
  if (status !== "ready") return null;
  const playing = playingId === id;
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      className={className}
      aria-label={playing ? `${label} 듣기 멈추기` : `${label} 듣기`}
      onClick={() => speak(id, text)}
    >
      {playing ? <Square aria-hidden /> : <Volume2 aria-hidden />}
    </Button>
  );
}

export function LanguageSpeechControls() {
  const { status, slow, setSlow } = useContext(LanguageSpeechContext);
  const id = useId();
  if (status === "pending") return null;
  if (status === "unsupported") {
    return <p className="text-sm leading-6 text-muted-foreground">이 브라우저는 읽어 주기 음성을 지원하지 않습니다. 기기의 텍스트 읽어주기 기능이나 아래 공식 자료의 음성으로 들어 보세요.</p>;
  }
  if (status === "missing-voice") {
    return <p className="text-sm leading-6 text-muted-foreground">이 언어의 음성이 기기에 없어 듣기 버튼을 숨겼습니다. 기기 설정의 텍스트 읽어주기(음성) 항목에서 해당 언어 음성을 추가하거나, 아래 공식 자료의 음성으로 들어 보세요.</p>;
  }
  return (
    <div className="space-y-3">
      <p className="text-sm leading-6 text-muted-foreground">예문·어휘·표현 옆의 듣기 버튼으로 브라우저 음성을 재생합니다. 먼저 듣고, 글을 가린 채 따라 말한 뒤 다시 들어 비교하세요. 기계 음성은 원어민 발음을 보장하지 않으니 공식 자료의 소리와도 대조합니다.</p>
      <div className="flex items-center gap-3">
        <Switch id={`${id}-slow`} checked={slow} onCheckedChange={setSlow} />
        <Label htmlFor={`${id}-slow`}>천천히 듣기</Label>
      </div>
    </div>
  );
}
