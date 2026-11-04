import { vi } from "vitest";

export class FakeSpeechSynthesisUtterance {
  text: string;
  lang = "";
  rate = 1;
  voice: SpeechSynthesisVoice | null = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(text: string) {
    this.text = text;
  }
}

function makeVoices(voiceLangs: string[]) {
  return voiceLangs.map((lang, index) => ({
    lang,
    name: `Fake ${lang} ${index}`,
    voiceURI: `fake-${index}`,
    default: index === 0,
    localService: true,
  })) as SpeechSynthesisVoice[];
}

/** Installs a silent `speechSynthesis` on the jsdom window and records every utterance handed to it. */
export function installFakeSpeechSynthesis(voiceLangs: string[]) {
  const spoken: FakeSpeechSynthesisUtterance[] = [];
  const listeners = new Set<() => void>();
  const synth = {
    getVoices: vi.fn(() => [...fake.voices]),
    speak: vi.fn((utterance: FakeSpeechSynthesisUtterance) => { spoken.push(utterance); }),
    cancel: vi.fn(),
    addEventListener: vi.fn((type: string, listener: () => void) => { if (type === "voiceschanged") listeners.add(listener); }),
    removeEventListener: vi.fn((type: string, listener: () => void) => { if (type === "voiceschanged") listeners.delete(listener); }),
  };
  const fake = {
    synth,
    spoken,
    voices: makeVoices(voiceLangs),
    listeners,
    /** Replaces the voice list and fires every `voiceschanged` listener, as a browser does when voices load. */
    emitVoicesChanged(nextVoiceLangs: string[]) {
      fake.voices = makeVoices(nextVoiceLangs);
      for (const listener of [...listeners]) listener();
    },
    uninstall() {
      Reflect.deleteProperty(window, "speechSynthesis");
      Reflect.deleteProperty(window, "SpeechSynthesisUtterance");
    },
  };
  Object.defineProperty(window, "speechSynthesis", { configurable: true, value: synth });
  Object.defineProperty(window, "SpeechSynthesisUtterance", { configurable: true, value: FakeSpeechSynthesisUtterance });
  return fake;
}
