// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChatEntry, ChatLog } from "../../roomState";
import { emptyChatLog } from "../../roomState";
import "../../i18n"; // initializes i18next for useTranslation
import { ChatPanel } from "./ChatPanel";

afterEach(cleanup);

const NOW = new Date(2026, 10, 30, 15, 0).getTime(); // Nov 30 2026, 3:00 PM local

function entry(text: string, overrides: Partial<ChatEntry> = {}): ChatEntry {
  return {
    type: "chat-sent",
    peerId: "bbbb",
    displayName: "bold-lynx",
    isVisitor: true,
    text,
    sentAt: new Date(2026, 10, 30, 14, 32).getTime(),
    key: 0,
    ...overrides,
  };
}

function renderPanel(log: ChatLog = emptyChatLog(), you = "aaaa") {
  return render(<ChatPanel log={log} you={you} onSend={vi.fn()} now={NOW} />);
}

describe("ChatEntryRow (task 13)", () => {
  it("shows the name with its tags and the time on one line, the text below", () => {
    renderPanel({ entries: [entry("hello room")], isCropped: false });

    const row = screen.getByRole("listitem");

    expect(within(row).getByText("bold-lynx")).toBeTruthy();
    expect(within(row).getByText("(visitor)")).toBeTruthy();
    expect(row.querySelector("time")?.textContent).toBe("2:32 PM");
    expect(within(row).getByText("hello room")).toBeTruthy();
  });

  it("is plain text — line breaks kept, markup never interpreted", () => {
    renderPanel({ entries: [entry("first\n<b>second</b>")], isCropped: false });

    const text = screen.getByText("first <b>second</b>");

    expect(text.textContent).toBe("first\n<b>second</b>");
    expect(document.querySelector("b")).toBeNull();
  });

  it("an account's line carries no visitor tag; own lines say (you)", () => {
    renderPanel(
      {
        entries: [
          entry("theirs", { peerId: "cccc", displayName: "swift-heron", isVisitor: false, key: 0 }),
          entry("mine", { peerId: "aaaa", displayName: "amber-otter", isVisitor: true, key: 1 }),
        ],
        isCropped: false,
      },
      "aaaa",
    );

    const rows = screen.getAllByRole("listitem");

    expect(rows[0].textContent).toBe("swift-heron2:32 PMtheirs");
    expect(rows[1].textContent).toBe("amber-otter (visitor) (you)2:32 PMmine");
  });

  it("an older message shows its date — and the year once it is not this one", () => {
    const { rerender } = renderPanel({
      entries: [
        entry("yesterday", { key: 0, sentAt: new Date(2026, 10, 29, 14, 32).getTime() }),
        entry("last year", { key: 1, sentAt: new Date(2025, 10, 30, 14, 32).getTime() }),
      ],
      isCropped: false,
    });

    expect(screen.getByText("Nov 29, 2:32 PM")).toBeTruthy();
    expect(screen.getByText("Nov 30, 2025, 2:32 PM")).toBeTruthy();

    rerender(
      <ChatPanel
        log={{ entries: [entry("fresh")], isCropped: false }}
        you="aaaa"
        onSend={vi.fn()}
        now={new Date(2027, 0, 2).getTime()}
      />,
    );
    expect(screen.getByText("Nov 30, 2026, 2:32 PM")).toBeTruthy();
  });
});

describe("the cropped marker (task 13)", () => {
  it("is absent until something was dropped, then leads the log with the cap", () => {
    const { rerender } = renderPanel();

    expect(screen.queryByText(/Older messages are gone/)).toBeNull();

    rerender(<ChatPanel log={{ entries: [entry("x")], isCropped: true }} you="aaaa" onSend={vi.fn()} now={NOW} />);

    const marker = screen.getByText(/Older messages are gone/);

    expect(marker.textContent).toBe("Older messages are gone — this room keeps the last 10,000.");
    expect(screen.getByRole("log").firstElementChild).toBe(marker.closest("li"));
  });

  it("formats the cap in the UI language", () => {
    render(
      <ChatPanel
        log={{ entries: [entry("x")], isCropped: true }}
        you="aaaa"
        onSend={vi.fn()}
        now={NOW}
        locale="de"
      />,
    );

    expect(screen.getByText(/this room keeps the last 10\.000\./)).toBeTruthy();
  });
});

describe("the empty state", () => {
  it("says so, and there is no log region yet", () => {
    renderPanel();

    expect(screen.getByText("No messages yet — be the first.")).toBeTruthy();
    expect(screen.queryByRole("log")).toBeNull();
  });
});

describe("sticking to the bottom (task 13)", () => {
  // jsdom lays nothing out, so the scroll metrics are a mock with a
  // backing variable — the component only reads them and sets scrollTop.
  function mockScroll(list: HTMLElement) {
    let top = 0;
    Object.defineProperty(list, "scrollHeight", { configurable: true, get: () => 600 });
    Object.defineProperty(list, "clientHeight", { configurable: true, get: () => 200 });
    Object.defineProperty(list, "scrollTop", {
      configurable: true,
      get: () => top,
      set: (value: number) => {
        top = value;
      },
    });

    return {
      get top() {
        return top;
      },
      scrollTo: (value: number) => {
        top = value;
        fireEvent.scroll(list);
      },
    };
  }

  it("a reader at the bottom stays there as messages arrive", () => {
    const { rerender } = renderPanel({ entries: [entry("one", { key: 0 })], isCropped: false });
    const list = screen.getByRole("log");
    const scroll = mockScroll(list);

    rerender(
      <ChatPanel
        log={{ entries: [entry("one", { key: 0 }), entry("two", { key: 1 })], isCropped: false }}
        you="aaaa"
        onSend={vi.fn()}
        now={NOW}
      />,
    );

    expect(scroll.top).toBe(600);
  });

  it("a reader who scrolled up is never yanked down — until they come back", () => {
    const one = { entries: [entry("one", { key: 0 })], isCropped: false };
    const two = { entries: [entry("one", { key: 0 }), entry("two", { key: 1 })], isCropped: false };
    const three = { entries: [...two.entries, entry("three", { key: 2 })], isCropped: false };
    const { rerender } = renderPanel(one);
    const scroll = mockScroll(screen.getByRole("log"));

    scroll.scrollTo(100); // 300 px from the bottom: reading back
    rerender(<ChatPanel log={two} you="aaaa" onSend={vi.fn()} now={NOW} />);
    expect(scroll.top).toBe(100);

    scroll.scrollTo(580); // within 40 px of the bottom: following again
    rerender(<ChatPanel log={three} you="aaaa" onSend={vi.fn()} now={NOW} />);
    expect(scroll.top).toBe(600);
  });
});

describe("the composer rides along", () => {
  it("hands the draft to onSend", () => {
    const onSend = vi.fn();

    render(<ChatPanel log={emptyChatLog()} you="aaaa" onSend={onSend} />);

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "hello" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(onSend).toHaveBeenCalledWith("hello");
  });
});
