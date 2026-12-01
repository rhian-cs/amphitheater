// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { emptyChatLog, type ChatLog } from "../../roomState";
import { RoomHeader } from "./RoomHeader";
import type { RoomChat } from "./useRoomChat";
import type { ShareSessionView } from "../../media/useScreenShares";
import "../../i18n"; // initializes i18next for useTranslation

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

function chatWith(overrides: Partial<RoomChat> = {}): RoomChat {
  return {
    log: emptyChatLog(),
    you: "aaaa",
    isOpen: false,
    unseenCount: 0,
    dockWidth: 320,
    dockMaxWidth: 461,
    resizeDock: vi.fn(),
    toggle: vi.fn(),
    close: vi.fn(),
    send: vi.fn(),
    ...overrides,
  };
}

const IDLE: ShareSessionView = { attempting: false, failure: null, shares: [] };

function renderHeader(chat: RoomChat) {
  render(
    <RoomHeader
      roomId="0123456789abcdef"
      you="amber-otter"
      isSelfVisitor
      peers={[]}
      chat={chat}
      sharing={IDLE}
      profileId="1080p30"
      onProfileChange={vi.fn()}
      onStart={vi.fn()}
      onCancel={vi.fn()}
    />,
  );
}

/** The badge: the one decorative span inside the toggle. */
function badge(): HTMLElement | null {
  return screen.getByRole("button", { name: /Chat/u }).querySelector("span[aria-hidden]");
}

describe("RoomHeader chat toggle (task 13)", () => {
  it("sits beside the roster, closed and unbadged, and toggles on click", () => {
    const chat = chatWith();

    renderHeader(chat);

    const button = screen.getByRole("button", { name: "Chat" });

    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(badge()).toBeNull();

    fireEvent.click(button);

    expect(chat.toggle).toHaveBeenCalledTimes(1);
  });

  it("open: expanded, still unbadged", () => {
    renderHeader(chatWith({ isOpen: true }));

    const button = screen.getByRole("button", { name: "Chat" });

    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(badge()).toBeNull();
  });

  it("badges the unseen while closed and names the count", () => {
    renderHeader(chatWith({ unseenCount: 3 }));

    expect(screen.getByRole("button", { name: "Chat — 3 unread" })).toBeTruthy();
    expect(badge()?.textContent).toBe("3");
  });

  it("caps the badge at 99+ — the accessible name still tells the truth", () => {
    renderHeader(chatWith({ unseenCount: 150 }));

    expect(screen.getByRole("button", { name: "Chat — 150 unread" })).toBeTruthy();
    expect(badge()?.textContent).toBe("99+");
  });

  it("99 is the last number the badge spells out", () => {
    renderHeader(chatWith({ unseenCount: 99 }));

    expect(badge()?.textContent).toBe("99");
  });

  it("never renders the log itself — that is the shells' job", () => {
    const log: ChatLog = {
      entries: [
        {
          type: "chat-sent",
          peerId: "bbbb",
          displayName: "bold-lynx",
          isVisitor: true,
          text: "hello",
          sentAt: 1,
          key: 1,
        },
      ],
      isCropped: false,
    };

    renderHeader(chatWith({ log }));

    expect(screen.queryByText("hello")).toBeNull();
  });
});
