import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { ExamplePractice } from "@learning/components/languages/example-practice";
import { LanguageSpeechProvider } from "@learning/components/languages/language-speech";
import { installFakeSpeechSynthesis } from "../helpers/fake-speech-synthesis";

const examples = [
  { text: "Hi, I'm Mina. I live in Seoul.", meaning: "안녕하세요, 저는 미나예요. 서울에 살아요." },
  { text: "I am a learner.", meaning: "저는 학습자예요." },
];

let fake: ReturnType<typeof installFakeSpeechSynthesis> | undefined;

afterEach(() => {
  cleanup();
  fake?.uninstall();
  fake = undefined;
});

function renderPractice() {
  render(<LanguageSpeechProvider lang="en"><ExamplePractice lang="en" examples={examples} /></LanguageSpeechProvider>);
}

describe("ExamplePractice", () => {
  it("hides the original text behind a reveal button while keeping the meaning and the listen button", async () => {
    fake = installFakeSpeechSynthesis(["en-GB"]);
    renderPractice();
    expect(screen.getByText("Hi, I'm Mina. I live in Seoul.")).toHaveAttribute("lang", "en");
    await userEvent.click(screen.getByRole("tab", { name: "원문 가리기" }));
    expect(screen.queryByText("Hi, I'm Mina. I live in Seoul.")).toBeNull();
    expect(screen.getByText("안녕하세요, 저는 미나예요. 서울에 살아요.")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^예문 \d 듣기$/ })).toHaveLength(2);
    await userEvent.click(screen.getByRole("button", { name: "예문 1 원문 보기" }));
    expect(screen.getByText("Hi, I'm Mina. I live in Seoul.")).toHaveAttribute("lang", "en");
    expect(screen.queryByText("I am a learner.")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "예문 1 듣기" }));
    expect(fake.spoken[0]).toMatchObject({ text: "Hi, I'm Mina. I live in Seoul.", lang: "en-GB" });
  });

  it("shows only listen and reveal controls in listen mode", async () => {
    fake = installFakeSpeechSynthesis(["en-GB"]);
    renderPractice();
    await userEvent.click(screen.getByRole("tab", { name: "듣기만" }));
    expect(screen.queryByText("Hi, I'm Mina. I live in Seoul.")).toBeNull();
    expect(screen.queryByText("안녕하세요, 저는 미나예요. 서울에 살아요.")).toBeNull();
    expect(screen.queryByText(/공식 자료의 음성으로/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "예문 2 원문·뜻 보기" }));
    expect(screen.getByText("I am a learner.")).toBeInTheDocument();
    expect(screen.getByText("저는 학습자예요.")).toBeInTheDocument();
  });

  it("points to the official audio in listen mode when speech is unsupported", async () => {
    renderPractice();
    await userEvent.click(screen.getByRole("tab", { name: "듣기만" }));
    expect(screen.queryByRole("button", { name: /듣기$/ })).toBeNull();
    expect(screen.getByText(/공식 자료의 음성으로 같은 구간을 듣고/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /원문·뜻 보기$/ })).toHaveLength(2);
  });
});
