import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { LanguageSpeechControls, LanguageSpeechProvider, SpeakButton } from "@learning/components/languages/language-speech";
import { installFakeSpeechSynthesis } from "../helpers/fake-speech-synthesis";

let fake: ReturnType<typeof installFakeSpeechSynthesis> | undefined;

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  fake?.uninstall();
  fake = undefined;
});

function renderSpeech(lang: "en" | "ja") {
  return render(
    <LanguageSpeechProvider lang={lang}>
      <LanguageSpeechControls />
      <SpeakButton id="example-0" text="Hi, I'm Mina." label="예문 1" />
      <SpeakButton id="example-1" text="I live in Seoul." label="예문 2" />
    </LanguageSpeechProvider>,
  );
}

describe("LanguageSpeechProvider", () => {
  it("speaks with the en-GB voice at the normal rate and stops on a second click", async () => {
    fake = installFakeSpeechSynthesis(["en-US", "en_GB", "ko-KR"]);
    renderSpeech("en");
    const button = screen.getByRole("button", { name: "예문 1 듣기" });
    await userEvent.click(button);
    expect(fake.synth.cancel).toHaveBeenCalledTimes(1);
    expect(fake.spoken).toHaveLength(1);
    expect(fake.spoken[0]).toMatchObject({ text: "Hi, I'm Mina.", lang: "en-GB", rate: 0.95 });
    expect(fake.spoken[0].voice).toBe(fake.voices[1]);
    const playing = screen.getByRole("button", { name: "예문 1 듣기 멈추기" });
    // A toggle must not also change its accessible name, so the name switch stands alone without aria-pressed.
    expect(playing).not.toHaveAttribute("aria-pressed");
    await userEvent.click(playing);
    expect(fake.synth.cancel).toHaveBeenCalledTimes(2);
    expect(fake.spoken).toHaveLength(1);
    expect(screen.getByRole("button", { name: "예문 1 듣기" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "예문 1 듣기 멈추기" })).toBeNull();
  });

  it("slows the rate with the switch and remembers it in localStorage", async () => {
    fake = installFakeSpeechSynthesis(["en-GB"]);
    renderSpeech("en");
    await userEvent.click(screen.getByRole("switch", { name: "천천히 듣기" }));
    expect(window.localStorage.getItem("life-os.language-speech-rate")).toBe("slow");
    await userEvent.click(screen.getByRole("button", { name: "예문 2 듣기" }));
    expect(fake.spoken[0]).toMatchObject({ text: "I live in Seoul.", rate: 0.7 });
  });

  it("replaces a playing utterance and clears the state only for the current one", async () => {
    fake = installFakeSpeechSynthesis(["en-GB"]);
    renderSpeech("en");
    await userEvent.click(screen.getByRole("button", { name: "예문 1 듣기" }));
    await userEvent.click(screen.getByRole("button", { name: "예문 2 듣기" }));
    expect(fake.spoken).toHaveLength(2);
    // The cancelled first utterance reports late; the second one must stay marked as playing.
    act(() => fake?.spoken[0].onend?.());
    expect(screen.getByRole("button", { name: "예문 2 듣기 멈추기" })).toBeVisible();
    act(() => fake?.spoken[1].onend?.());
    expect(screen.getByRole("button", { name: "예문 2 듣기" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "예문 2 듣기 멈추기" })).toBeNull();
  });

  it("ignores a late error from a stopped utterance after the same text is played again", async () => {
    fake = installFakeSpeechSynthesis(["en-GB"]);
    renderSpeech("en");
    await userEvent.click(screen.getByRole("button", { name: "예문 1 듣기" }));
    await userEvent.click(screen.getByRole("button", { name: "예문 1 듣기 멈추기" }));
    await userEvent.click(screen.getByRole("button", { name: "예문 1 듣기" }));
    expect(fake.spoken).toHaveLength(2);
    act(() => fake?.spoken[0].onerror?.());
    expect(screen.getByRole("button", { name: "예문 1 듣기 멈추기" })).toBeVisible();
    act(() => fake?.spoken[1].onend?.());
    expect(screen.getByRole("button", { name: "예문 1 듣기" })).toBeVisible();
  });

  it("keeps the replayed text playing when its earlier utterance reports late", async () => {
    fake = installFakeSpeechSynthesis(["en-GB"]);
    renderSpeech("en");
    await userEvent.click(screen.getByRole("button", { name: "예문 1 듣기" }));
    await userEvent.click(screen.getByRole("button", { name: "예문 2 듣기" }));
    await userEvent.click(screen.getByRole("button", { name: "예문 1 듣기" }));
    expect(fake.spoken).toHaveLength(3);
    act(() => fake?.spoken[0].onend?.());
    expect(screen.getByRole("button", { name: "예문 1 듣기 멈추기" })).toBeVisible();
    expect(screen.getByRole("button", { name: "예문 2 듣기" })).toBeVisible();
  });

  it("cancels speech and drops the voice listener on unmount", async () => {
    fake = installFakeSpeechSynthesis(["en-GB"]);
    const view = renderSpeech("en");
    expect(fake.listeners.size).toBe(1);
    await userEvent.click(screen.getByRole("button", { name: "예문 1 듣기" }));
    fake.synth.cancel.mockClear();
    view.unmount();
    expect(fake.synth.cancel).toHaveBeenCalledTimes(1);
    expect(fake.listeners.size).toBe(0);
  });

  it("follows voiceschanged between the missing-voice notice and the listen buttons", () => {
    fake = installFakeSpeechSynthesis([]);
    renderSpeech("ja");
    expect(screen.getAllByRole("button")).toHaveLength(2);
    act(() => fake?.emitVoicesChanged(["ko-KR", "en-GB"]));
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText(/이 언어의 음성이 기기에 없어/)).toBeInTheDocument();
    act(() => fake?.emitVoicesChanged(["ko-KR", "en-GB", "ja-JP"]));
    expect(screen.getAllByRole("button")).toHaveLength(2);
    expect(screen.queryByText(/이 언어의 음성이 기기에 없어/)).toBeNull();
  });

  it("renders no buttons and an unsupported notice without speechSynthesis", () => {
    renderSpeech("en");
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.getByText(/읽어 주기 음성을 지원하지 않습니다/)).toBeInTheDocument();
  });

  it("tells the learner to add a Japanese voice when only Korean voices exist", () => {
    fake = installFakeSpeechSynthesis(["ko-KR", "ko_KR"]);
    renderSpeech("ja");
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText(/이 언어의 음성이 기기에 없어/)).toBeInTheDocument();
  });

  it("lets the browser pick a voice when the list is still empty", async () => {
    fake = installFakeSpeechSynthesis([]);
    renderSpeech("ja");
    await userEvent.click(screen.getByRole("button", { name: "예문 1 듣기" }));
    expect(fake.spoken[0]).toMatchObject({ lang: "ja-JP", voice: null });
  });
});
