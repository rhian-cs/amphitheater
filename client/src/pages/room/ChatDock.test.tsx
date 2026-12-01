// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyChatLog } from "../../roomState";
import { ChatDock } from "./ChatDock";
import type { RoomChat } from "./useRoomChat";
import "../../i18n"; // initializes i18next for useTranslation

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

const RESIZE = vi.fn();
const CLOSE = vi.fn();

beforeEach(() => {
  RESIZE.mockReset();
  CLOSE.mockReset();
});

function chat(overrides: Partial<RoomChat> = {}): RoomChat {
  return {
    log: emptyChatLog(),
    you: "aaaa",
    isOpen: true,
    unseenCount: 0,
    dockWidth: 320,
    dockMaxWidth: 461,
    toggle: vi.fn(),
    close: CLOSE,
    send: vi.fn(),
    resizeDock: RESIZE,
    ...overrides,
  };
}

function renderDock(overrides: Partial<RoomChat> = {}) {
  render(<ChatDock chat={chat(overrides)} />);

  return screen.getByRole<HTMLDivElement>("separator", { name: "Resize chat" });
}

describe("ChatDock (CHAT6: the splitter)", () => {
  it("is the aside at the owner's width, with a vertical splitter on its edge that announces it", () => {
    const splitter = renderDock();
    const aside = screen.getByRole("complementary", { name: "Room chat" });

    expect(aside.style.width).toBe("320px");
    expect(splitter.getAttribute("aria-orientation")).toBe("vertical");
    expect(splitter.getAttribute("aria-valuenow")).toBe("320");
    expect(splitter.getAttribute("aria-valuemin")).toBe("240");
    expect(splitter.getAttribute("aria-valuemax")).toBe("461");
    expect(splitter.tabIndex).toBe(0);
  });

  it("follows the owner's width", () => {
    renderDock({ dockWidth: 461, dockMaxWidth: 461 });

    expect(screen.getByRole("complementary", { name: "Room chat" }).style.width).toBe(
      "461px",
    );
    expect(
      screen.getByRole("separator", { name: "Resize chat" }).getAttribute("aria-valuenow"),
    ).toBe("461");
  });

  it("a drag reports the edge's movement: left widens, right narrows", () => {
    const splitter = renderDock();

    fireEvent.pointerDown(splitter, { pointerId: 7, clientX: 1000 });
    fireEvent.pointerMove(splitter, { pointerId: 7, clientX: 900 });
    expect(RESIZE).toHaveBeenLastCalledWith(420);

    fireEvent.pointerMove(splitter, { pointerId: 7, clientX: 1050 });
    expect(RESIZE).toHaveBeenLastCalledWith(270);

    // Mid-drag the page wears the resize cursor and selects nothing.
    expect(document.body.style.cursor).toBe("col-resize");
    expect(document.body.style.userSelect).toBe("none");

    fireEvent.pointerUp(splitter, { pointerId: 7, clientX: 1050 });
    expect(document.body.style.cursor).toBe("");
    expect(document.body.style.userSelect).toBe("");

    // Released: a stray move is not a drag.
    fireEvent.pointerMove(splitter, { pointerId: 7, clientX: 500 });
    expect(RESIZE).toHaveBeenCalledTimes(2);
  });

  it("a cancelled pointer ends the drag too", () => {
    const splitter = renderDock();

    fireEvent.pointerDown(splitter, { pointerId: 1, clientX: 1000 });
    fireEvent.pointerCancel(splitter, { pointerId: 1, clientX: 1000 });

    expect(document.body.style.cursor).toBe("");
    fireEvent.pointerMove(splitter, { pointerId: 1, clientX: 100 });
    expect(RESIZE).not.toHaveBeenCalled();
  });

  it("a move without a press is nothing", () => {
    const splitter = renderDock();

    fireEvent.pointerMove(splitter, { pointerId: 1, clientX: 0 });

    expect(RESIZE).not.toHaveBeenCalled();
  });

  it("ArrowLeft widens by the step and ArrowRight narrows; other keys are left alone", () => {
    const splitter = renderDock();

    fireEvent.keyDown(splitter, { key: "ArrowLeft" });
    expect(RESIZE).toHaveBeenLastCalledWith(336);

    fireEvent.keyDown(splitter, { key: "ArrowRight" });
    expect(RESIZE).toHaveBeenLastCalledWith(304);

    fireEvent.keyDown(splitter, { key: "a" });
    fireEvent.keyDown(splitter, { key: "Enter" });
    expect(RESIZE).toHaveBeenCalledTimes(2);
  });

  it("Escape still closes the dock", () => {
    renderDock();

    fireEvent.keyDown(document, { key: "Escape" });

    expect(CLOSE).toHaveBeenCalledTimes(1);
  });
});
