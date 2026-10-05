// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ScreenShareState } from "../../media/useScreenShare";
import { RoomStatus } from "./RoomStatus";
import "../../i18n"; // initializes i18next for useTranslation
import type { RoomConnection } from "../../useRoomSocket";

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

function renderStatus(
  connection: RoomConnection,
  rename = vi.fn(),
  share: ScreenShareState = { phase: "idle" },
): HTMLElement {
  const { container } = render(
    <RoomStatus
      connection={connection}
      rename={rename}
      share={share}
      onStartShare={vi.fn()}
      onStopShare={vi.fn()}
    />,
  );

  return container;
}

const JOINED: Extract<RoomConnection, { phase: "joined" }> = {
  phase: "joined",
  you: "aaaa",
  yourName: "amber-otter",
  peers: [
    { id: "bbbb", displayName: "bold-lynx" },
    { id: "cccc", displayName: "swift-heron" },
  ],
};

describe("RoomStatus", () => {
  it("shows a pulse while connecting", () => {
    expect(renderStatus({ phase: "connecting" }).textContent).toContain(
      "Connecting to the room",
    );
  });

  it("renders the roster: you first, then peers by name", () => {
    const text = renderStatus(JOINED).textContent ?? "";

    expect(text).toContain("amber-otter (you)");
    expect(text).toContain("bold-lynx");
    expect(text).toContain("swift-heron");
    expect(text).toContain("In the room (3)");
  });

  it("shows the share affordance and waiting copy while joined", () => {
    const text = renderStatus(JOINED).textContent ?? "";

    expect(text).toContain("Share your screen");
    expect(text).toContain("Nobody is sharing yet");
  });

  it("hides the waiting copy while this peer is sharing", () => {
    const stream = { getTracks: () => [] } as unknown as MediaStream;
    const text =
      renderStatus(JOINED, vi.fn(), {
        phase: "sharing",
        stream,
      }).textContent ?? "";

    expect(text).toContain("You are sharing");
    expect(text).not.toContain("Nobody is sharing yet");
  });

  it("submits a trimmed rename through the form", () => {
    const rename = vi.fn();

    renderStatus(JOINED, rename);

    const input = screen.getByLabelText("Display name");

    fireEvent.change(input, { target: { value: "  bold-lynx  " } });
    fireEvent.click(screen.getByRole("button", { name: "Rename" }));

    expect(rename).toHaveBeenCalledWith("bold-lynx");
  });

  it("disables the rename button for empty or overlong drafts", () => {
    renderStatus(JOINED);

    const input = screen.getByLabelText("Display name");
    const button = screen.getByRole("button", {
      name: "Rename",
    }) as HTMLButtonElement;

    fireEvent.change(input, { target: { value: "   " } });
    expect(button.disabled).toBe(true);

    fireEvent.change(input, { target: { value: "x".repeat(33) } });
    expect(button.disabled).toBe(true);

    fireEvent.change(input, { target: { value: "fine-name" } });
    expect(button.disabled).toBe(false);
  });

  it("announces each ended reason with its own copy", () => {
    const cases: [string, RoomConnection][] = [
      ["room is full", { phase: "ended", reason: "room-full" }],
      ["out of sync", { phase: "ended", reason: "protocol-mismatch" }],
      ["Connection lost", { phase: "ended", reason: "connection-lost" }],
      ["Too many messages", { phase: "ended", reason: "rate-limited" }],
    ];

    for (const [expected, connection] of cases) {
      cleanup();

      expect(renderStatus(connection).textContent).toContain(expected);
    }
  });

  it("marks ended states as alerts", () => {
    renderStatus({ phase: "ended", reason: "room-full" });

    expect(screen.getByRole("alert")).toBeTruthy();
  });
});
