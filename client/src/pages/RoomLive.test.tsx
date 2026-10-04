// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { RoomStatus } from "./RoomLive";
import "../i18n"; // initializes i18next for useTranslation
import type { RoomConnection } from "../useRoomSocket";

const CONNECTIONS: Record<string, RoomConnection> = {
  connecting: { phase: "connecting" },
  alone: { phase: "joined", you: "aaaa", peers: [] },
  crowded: {
    phase: "joined",
    you: "aaaa",
    peers: [{ id: "bbbb" }, { id: "cccc" }],
  },
  full: { phase: "ended", reason: "room-full" },
  stale: { phase: "ended", reason: "protocol-mismatch" },
  lost: { phase: "ended", reason: "connection-lost" },
};

function renderStatus(connection: RoomConnection): string {
  const { container } = render(<RoomStatus connection={connection} />);

  return container.textContent ?? "";
}

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

describe("RoomStatus", () => {
  it("shows a pulse while connecting", () => {
    expect(renderStatus(CONNECTIONS.connecting)).toContain(
      "Connecting to the room",
    );
  });

  it("counts everyone in the room, including you", () => {
    expect(renderStatus(CONNECTIONS.alone)).toContain("In the room: 1");
    expect(renderStatus(CONNECTIONS.crowded)).toContain("In the room: 3");
  });

  it("keeps the waiting copy while joined (no sharers yet in 2d)", () => {
    expect(renderStatus(CONNECTIONS.crowded)).toContain("Nobody is sharing yet");
  });

  it("announces each ended reason with its own copy", () => {
    expect(renderStatus(CONNECTIONS.full)).toContain("room is full");
    expect(renderStatus(CONNECTIONS.stale)).toContain("older than the server");
    expect(renderStatus(CONNECTIONS.lost)).toContain("Connection lost");
  });

  it("marks ended states as alerts", () => {
    render(<RoomStatus connection={CONNECTIONS.full} />);

    expect(screen.getByRole("alert")).toBeTruthy();
  });
});
