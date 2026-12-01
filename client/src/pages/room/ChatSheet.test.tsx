// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stubJsdomDialog } from "../../testing/jsdomDialog";
import type { RoomChat } from "./useRoomChat";
import { ChatSheet } from "./ChatSheet";
import "../../i18n"; // initializes i18next for useTranslation

// jsdom implements neither showModal nor close on <dialog>.
stubJsdomDialog();

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

const ON_CLOSE = vi.fn();

function openChat(): RoomChat {
  return {
    log: {
      entries: [
        {
          type: "chat-sent",
          peerId: "bbbb",
          displayName: "bold-lynx",
          isVisitor: true,
          text: "hello from the sheet",
          sentAt: 1,
          key: 1,
        },
      ],
      isCropped: false,
    },
    you: "aaaa",
    isOpen: true,
    unseenCount: 0,
    dockWidth: 320,
    dockMaxWidth: 461,
    resizeDock: vi.fn(),
    toggle: vi.fn(),
    close: ON_CLOSE,
    send: vi.fn(),
  };
}

function renderSheet(): HTMLDialogElement {
  render(<ChatSheet chat={openChat()} />);

  return screen.getByRole("dialog", { name: "Room chat" }) as HTMLDialogElement;
}

describe("ChatSheet (task 13)", () => {
  it("opens itself as a modal on mount, titled, with the shared panel body", () => {
    const dialog = renderSheet();

    expect(dialog.open).toBe(true);
    expect(within(dialog).getByRole("heading", { name: "Room chat" })).toBeTruthy();
    expect(within(dialog).getByRole("log", { name: "Room chat" })).toBeTruthy();
    expect(within(dialog).getByText("hello from the sheet")).toBeTruthy();
    expect(
      within(dialog).getByRole("textbox", { name: "Write a message…" }),
    ).toBeTruthy();
  });

  it("the X closes it", () => {
    renderSheet();

    fireEvent.click(screen.getByRole("button", { name: "Close chat" }));

    expect(ON_CLOSE).toHaveBeenCalledTimes(1);
  });

  it("Escape (the native cancel event) closes it", () => {
    const dialog = renderSheet();

    // RTL has no fireEvent.cancel; dispatch the raw native event —
    // React's onCancel hears it the way it hears Escape.
    fireEvent(dialog, new Event("cancel", { cancelable: true }));

    expect(ON_CLOSE).toHaveBeenCalledTimes(1);
  });

  it("a backdrop click closes — a content click does not", () => {
    const dialog = renderSheet();

    // The backdrop click's target IS the dialog element.
    fireEvent.click(dialog);

    expect(ON_CLOSE).toHaveBeenCalledTimes(1);

    fireEvent.click(within(dialog).getByRole("textbox", { name: "Write a message…" }));

    expect(ON_CLOSE).toHaveBeenCalledTimes(1);
  });
});
