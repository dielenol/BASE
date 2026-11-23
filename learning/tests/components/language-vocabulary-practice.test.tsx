import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { LanguageSpeechProvider } from "@learning/components/languages/language-speech";
import { VocabularyPractice } from "@learning/components/languages/vocabulary-practice";
import { installFakeSpeechSynthesis } from "../helpers/fake-speech-synthesis";

const words = [
  { term: "ノート", meaning: "공책", reading: "のーと" },
  { term: "机", meaning: "책상", reading: "つくえ" },
  { term: "本", meaning: "책", reading: "ほん" },
];

let fake: ReturnType<typeof installFakeSpeechSynthesis> | undefined;

afterEach(() => {
  cleanup();
  fake?.uninstall();
  fake = undefined;
});

function renderPractice() {
  render(<LanguageSpeechProvider lang="ja"><VocabularyPractice lang="ja" words={words} /></LanguageSpeechProvider>);
  return screen.getByRole("tablist", { name: "어휘 연습 방식" });
}

function cards() {
  return [...document.querySelectorAll("dl > div")] as HTMLElement[];
}

describe("VocabularyPractice", () => {
  it("shows every term, reading and meaning by default", () => {
    renderPractice();
    expect(screen.getByRole("tab", { name: "모두 보기" })).toHaveAttribute("aria-selected", "true");
    expect(cards()).toHaveLength(3);
    expect(screen.getByText("ノート")).toHaveAttribute("lang", "ja");
    expect(screen.getByText("のーと")).toBeInTheDocument();
    expect(screen.getByText("공책")).toBeInTheDocument();
    expect(screen.queryByText(/^확인 /)).toBeNull();
  });

  it("hides meanings, reveals one at a time, counts and re-hides everything", async () => {
    renderPractice();
    await userEvent.click(screen.getByRole("tab", { name: "뜻 가리기" }));
    expect(screen.queryByText("공책")).toBeNull();
    expect(screen.getByText("ノート")).toBeInTheDocument();
    expect(screen.getByText("확인 0/3")).toBeInTheDocument();
    const first = cards()[0];
    await userEvent.click(within(first).getByRole("button", { name: "ノート 뜻 보기" }));
    expect(within(first).getByText("공책")).toBeInTheDocument();
    expect(within(first).queryByRole("button", { name: "ノート 뜻 보기" })).toBeNull();
    expect(screen.queryByText("책상")).toBeNull();
    expect(screen.getByText("확인 1/3")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "모두 다시 가리기" }));
    expect(screen.queryByText("공책")).toBeNull();
    expect(screen.getByText("확인 0/3")).toBeInTheDocument();
    expect(screen.getByText(/뜻 보기로 확인하세요/)).toBeInTheDocument();
  });

  it("hides the term, its reading and the listen button until revealed", async () => {
    fake = installFakeSpeechSynthesis(["ja-JP"]);
    renderPractice();
    expect(screen.getAllByRole("button", { name: /듣기$/ })).toHaveLength(3);
    await userEvent.click(screen.getByRole("tab", { name: "단어 가리기" }));
    expect(screen.queryByText("ノート")).toBeNull();
    expect(screen.queryByText("のーと")).toBeNull();
    expect(screen.queryByRole("button", { name: /듣기$/ })).toBeNull();
    expect(screen.getByText("공책")).toBeInTheDocument();
    expect(screen.getByText(/가나로 노트에 쓴 뒤/)).toBeInTheDocument();
    const first = cards()[0];
    await userEvent.click(within(first).getByRole("button", { name: "공책 단어 보기" }));
    expect(within(first).getByText("ノート")).toBeInTheDocument();
    expect(within(first).getByText("のーと")).toBeInTheDocument();
    expect(within(first).getByRole("button", { name: "ノート 듣기" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /듣기$/ })).toHaveLength(1);
    expect(screen.getByText("확인 1/3")).toBeInTheDocument();
  });

  it("resets reveals when the mode changes", async () => {
    renderPractice();
    await userEvent.click(screen.getByRole("tab", { name: "뜻 가리기" }));
    await userEvent.click(screen.getByRole("button", { name: "机 뜻 보기" }));
    expect(screen.getByText("확인 1/3")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: "단어 가리기" }));
    expect(screen.getByText("확인 0/3")).toBeInTheDocument();
    expect(screen.queryByText("机")).toBeNull();
  });
});
