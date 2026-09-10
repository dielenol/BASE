import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  type GlossaryDisplayEntry,
  GlossaryLauncher,
  GlossaryProvider,
  GlossaryTerm,
} from "@learning/components/learning/glossary-explorer";
import { HardwareGlossaryProvider } from "@learning/components/learning/hardware-glossary-provider";
import { TooltipProvider } from "@/components/ui/tooltip";

const { hardwareModuleLoaded } = vi.hoisted(() => ({
  hardwareModuleLoaded: vi.fn(),
}));
vi.mock("@learning/lib/hardware/glossary", () => {
  hardwareModuleLoaded();
  return { hardwareGlossaryEntries: [localEntry, remoteEntry] };
});

const localEntry: GlossaryDisplayEntry = {
  id: "clock",
  term: "클럭",
  aliases: ["clock speed"],
  category: "시스템 구조",
  definition: "클럭은 디지털 회로의 동작 시점을 맞춥니다.",
  whyItMatters: "속도를 비교할 때 기준이 됩니다.",
  lookFor: "기본 클럭과 최대 부스트 클럭을 비교합니다.",
  related: ["panel"],
  sources: [],
};
const remoteEntry: GlossaryDisplayEntry = {
  ...localEntry,
  id: "panel",
  term: "모니터 패널",
  aliases: ["display panel"],
  definition: "패널은 화면을 구성하는 소자입니다.",
  related: ["clock"],
};

function deferredEntries() {
  let resolve!: (entries: readonly GlossaryDisplayEntry[]) => void;
  const promise = new Promise<readonly GlossaryDisplayEntry[]>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const scrollToDescriptor = Object.getOwnPropertyDescriptor(
  HTMLElement.prototype,
  "scrollTo",
);
const scrollIntoViewDescriptor = Object.getOwnPropertyDescriptor(
  HTMLElement.prototype,
  "scrollIntoView",
);

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Object.defineProperty(HTMLElement.prototype, "scrollTo", {
    configurable: true,
    value: vi.fn(),
  });
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value: vi.fn(),
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  if (scrollToDescriptor) {
    Object.defineProperty(
      HTMLElement.prototype,
      "scrollTo",
      scrollToDescriptor,
    );
  } else {
    Reflect.deleteProperty(HTMLElement.prototype, "scrollTo");
  }
  if (scrollIntoViewDescriptor) {
    Object.defineProperty(
      HTMLElement.prototype,
      "scrollIntoView",
      scrollIntoViewDescriptor,
    );
  } else {
    Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  }
});

describe("deferred glossary", () => {
  it("enables server-rendered glossary controls only after hydration and handles their first activation", async () => {
    const user = userEvent.setup();
    const tree = (
      <TooltipProvider>
        <GlossaryProvider entries={[localEntry]}>
          <GlossaryTerm id="clock" />
          <GlossaryLauncher />
        </GlossaryProvider>
      </TooltipProvider>
    );
    const container = document.createElement("div");
    container.innerHTML = renderToString(tree);
    document.body.append(container);
    const inlineTerm = within(container).getByRole("button", {
      name: /클럭\s*용어 설명 열기/,
    });
    const launcher = within(container).getByRole("button", {
      name: "용어 검색하기",
    });
    const hydrationErrors: unknown[] = [];
    let root: Root | undefined;

    try {
      expect(inlineTerm).toBeDisabled();
      expect(launcher).toBeDisabled();
      await act(async () => {
        root = hydrateRoot(container, tree, {
          onRecoverableError: (error) => hydrationErrors.push(error),
        });
      });
      expect(inlineTerm).toBeEnabled();
      expect(launcher).toBeEnabled();
      expect(hydrationErrors).toEqual([]);

      await user.click(inlineTerm);
      const heading = screen.getByRole("heading", { name: "클럭" });
      expect(heading).toBeVisible();
      await waitFor(() => expect(heading).toHaveFocus());
      await user.keyboard("{Escape}");
      await waitFor(() => expect(inlineTerm).toHaveFocus());
      await user.click(launcher);
      expect(screen.getByRole("dialog")).toBeVisible();
      expect(
        screen.getByRole("list", { name: "용어 검색 결과" }),
      ).toBeVisible();
    } finally {
      await act(async () => root?.unmount());
      container.remove();
    }
  });

  it("shows the inline definition immediately and loads related terms once across sheet reopening", async () => {
    const user = userEvent.setup();
    const pending = deferredEntries();
    const loadEntries = vi.fn(() => pending.promise);
    render(
      <StrictMode>
        <TooltipProvider>
          <GlossaryProvider entries={[localEntry]} loadEntries={loadEntries}>
            <GlossaryTerm id="clock" />
            <GlossaryLauncher />
          </GlossaryProvider>
        </TooltipProvider>
      </StrictMode>,
    );
    const inlineTerm = screen.getByRole("button", {
      name: /클럭\s*용어 설명 열기/,
    });
    await user.hover(inlineTerm);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      localEntry.definition,
    );
    expect(loadEntries).not.toHaveBeenCalled();

    await user.click(inlineTerm);
    expect(screen.getByRole("heading", { name: "클럭" })).toBeVisible();
    expect(loadEntries).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "닫기" }));
    await user.click(screen.getByRole("button", { name: "용어 검색하기" }));
    expect(loadEntries).toHaveBeenCalledTimes(1);
    await user.type(screen.getByLabelText("개념 용어 검색"), "display panel");
    expect(screen.getByText("전체 용어를 불러오는 중입니다.")).toBeVisible();
    expect(screen.queryByText("일치하는 용어가 없습니다.")).toBeNull();

    await act(async () => pending.resolve([localEntry, remoteEntry]));
    await user.click(
      await screen.findByRole("button", { name: /모니터 패널/ }),
    );
    expect(screen.getByRole("heading", { name: "모니터 패널" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "클럭" }));
    expect(screen.getByRole("heading", { name: "클럭" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "닫기" }));
    await user.click(screen.getByRole("button", { name: "용어 검색하기" }));
    expect(screen.getByText("커리큘럼 핵심 용어 2개")).toBeVisible();
    expect(loadEntries).toHaveBeenCalledTimes(1);
  });

  it("keeps the initial entries after failure and retries the full search without losing the query", async () => {
    const user = userEvent.setup();
    const retry = deferredEntries();
    const loadEntries = vi
      .fn<() => Promise<readonly GlossaryDisplayEntry[]>>()
      .mockImplementationOnce(() => {
        throw new Error("offline");
      })
      .mockReturnValueOnce(retry.promise);
    render(
      <GlossaryProvider entries={[localEntry]} loadEntries={loadEntries}>
        <GlossaryLauncher />
      </GlossaryProvider>,
    );
    await user.click(screen.getByRole("button", { name: "용어 검색하기" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "전체 용어를 불러오지 못했습니다.",
    );
    expect(
      within(screen.getByRole("list", { name: "용어 검색 결과" })).getByRole(
        "button",
        { name: /클럭/ },
      ),
    ).toBeVisible();
    await user.type(screen.getByLabelText("개념 용어 검색"), "display panel");
    await user.click(
      screen.getByRole("button", { name: "용어집 다시 불러오기" }),
    );
    expect(loadEntries).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
    await act(async () => retry.resolve([localEntry, remoteEntry]));
    expect(screen.getByLabelText("개념 용어 검색")).toHaveValue(
      "display panel",
    );
    expect(
      await screen.findByRole("button", { name: /모니터 패널/ }),
    ).toBeVisible();
    expect(screen.getByText("1개 검색 결과")).toBeVisible();
  });

  it("imports the hardware module only when the hardware sheet opens", async () => {
    const user = userEvent.setup();
    render(
      <HardwareGlossaryProvider entries={[localEntry]}>
        <GlossaryLauncher />
      </HardwareGlossaryProvider>,
    );
    expect(hardwareModuleLoaded).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "용어 검색하기" }));
    await waitFor(() => expect(hardwareModuleLoaded).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("하드웨어 용어 2개")).toBeVisible();
  });

  it("continues to search the default curriculum glossary without a loader", async () => {
    const user = userEvent.setup();
    render(
      <GlossaryProvider>
        <GlossaryLauncher />
      </GlossaryProvider>,
    );
    await user.click(screen.getByRole("button", { name: "용어 검색하기" }));
    await user.type(screen.getByLabelText("개념 용어 검색"), "트랜잭션");
    const results = screen.getByRole("list", { name: "용어 검색 결과" });
    expect(within(results).getAllByRole("button").length).toBeGreaterThan(0);
    expect(screen.queryByText("전체 용어를 불러오는 중입니다.")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
