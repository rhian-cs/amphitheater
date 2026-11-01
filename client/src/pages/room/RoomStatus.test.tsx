// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ScreenShareState } from "../../media/useScreenShare";
import type { WatchedShare } from "../../media/watchClient";
import { RoomStatus } from "./RoomStatus";
import type { ShareAudioPickerProps } from "./ShareAudioPicker";
import "../../i18n"; // initializes i18next for useTranslation
import type { RoomConnection } from "../../roomState";
import { stubJsdomDialog } from "../../testing/jsdomDialog";

// jsdom implements neither showModal nor close on <dialog>.
stubJsdomDialog();

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

const ROOM_ID = "0123456789abcdef";

function renderStatus(
  connection: RoomConnection,
  share: ScreenShareState = { phase: "idle" },
  watched: readonly WatchedShare[] = [],
  audio?: ShareAudioPickerProps,
  extra: {
    reconnect?: { secondsLeft: number } | null;
    onRetry?: () => void;
    onStartShare?: () => void;
  } = {},
): HTMLElement {
  const { container } = render(
    <RoomStatus
      roomId={ROOM_ID}
      connection={connection}
      reconnect={extra.reconnect ?? null}
      onRetry={extra.onRetry ?? vi.fn()}
      share={share}
      shareProfileId="1080p30"
      onShareProfileChange={vi.fn()}
      watched={watched}
      onStartShare={extra.onStartShare ?? vi.fn()}
      onStopShare={vi.fn()}
      onCancelShare={vi.fn()}
      audio={audio}
    />,
  );

  return container;
}

const JOINED: Extract<RoomConnection, { phase: "joined" }> = {
  phase: "joined",
  you: "aaaa",
  yourName: "amber-otter",
  isSelfVisitor: true,
  peers: [
    { id: "bbbb", displayName: "bold-lynx", isVisitor: true, connected: true },
    {
      id: "cccc",
      displayName: "swift-heron",
      isVisitor: false,
      connected: true,
    },
  ],
};

function openRoster(): HTMLElement {
  fireEvent.click(screen.getByRole("button", { name: "In the room" }));
  return screen.getByRole("dialog", { name: "In the room" });
}

describe("RoomStatus", () => {
  it("shows a pulse while connecting", () => {
    expect(renderStatus({ phase: "connecting" }).textContent).toContain(
      "Connecting to the room",
    );
  });

  it("banners a reconnecting outage over the frozen room (ROOM4)", () => {
    renderStatus(
      { phase: "reconnecting", joined: { ...JOINED } },
      { phase: "idle" },
      [],
      undefined,
      { reconnect: { secondsLeft: 47 } },
    );

    const banner = screen.getByRole("status");

    expect(banner.textContent).toContain("47");
    expect(banner.textContent).toContain("Lost the connection");

    // The frozen room stays honest beneath: roster (with its count)
    // and header still render, dimmed and inert.
    expect(screen.getByRole("button", { name: "In the room" })).toBeTruthy();
  });

  it("banners reconnecting over the pulse when dropped mid-handshake", () => {
    const { textContent } = renderStatus(
      { phase: "reconnecting", joined: null },
      { phase: "idle" },
      [],
      undefined,
      { reconnect: { secondsLeft: 60 } },
    );

    expect(textContent).toContain("Lost the connection");
    expect(textContent).toContain("Connecting to the room");
    expect(screen.queryByRole("button", { name: "In the room" })).toBeNull();
  });

  it("give-up copy carries a manual retry (ROOM4)", () => {
    const onRetry = vi.fn();

    renderStatus(
      { phase: "ended", reason: "reconnect-timeout" },
      { phase: "idle" },
      [],
      undefined,
      { onRetry },
    );

    expect(screen.getByRole("alert").textContent).toContain(
      "Couldn't get back into the room",
    );

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("verdict ends stay final — no retry button for server verdicts", () => {
    renderStatus({ phase: "ended", reason: "room-full" });

    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("heads the room with the id and a copy-the-link button", () => {
    renderStatus(JOINED);

    expect(screen.getByText(ROOM_ID)).toBeTruthy();
    expect(screen.getByText("Room ID")).toBeTruthy();

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    fireEvent.click(screen.getByRole("button", { name: "Copy room link" }));

    expect(writeText).toHaveBeenCalledWith(
      `http://localhost:3000/r/${ROOM_ID}`,
    );
  });

  it("marks grace-window peers in the roster, never the self row (ROOM5)", () => {
    renderStatus({
      ...JOINED,
      peers: JOINED.peers.map((peer) =>
        peer.id === "bbbb" ? { ...peer, connected: false } : peer,
      ),
    });

    openRoster();

    expect(screen.getByLabelText("Connection lost")).toBeTruthy();
    // Exactly one icon: bold-lynx wobbled; the self row never carries
    // its own outage — that is the banner's story (ROOM4).
    expect(screen.getAllByLabelText("Connection lost")).toHaveLength(1);
  });

  it("carries the roster behind its button: you first, then peers", () => {
    renderStatus(JOINED);

    // Closed, the button still carries the live count.
    expect(
      screen.getByRole("button", { name: "In the room" }).textContent,
    ).toContain("3");

    const panel = openRoster();

    expect(panel.textContent).toContain("amber-otter (visitor) (you)");
    expect(panel.textContent).toContain("bold-lynx (visitor)");
    expect(panel.textContent).toContain("swift-heron");

    // Exactly two tags: the self visitor + bold-lynx. swift-heron's
    // account name is badge-less — that absence IS the guarantee (L3).
    expect(panel.textContent?.match(/\(visitor\)/g)).toHaveLength(2);
  });

  it("shows the share button and waiting copy while joined", () => {
    renderStatus(JOINED);

    expect(
      screen.getByRole("button", { name: "Share your screen" }),
    ).toBeTruthy();
    expect(screen.getByText("Nobody is sharing yet")).toBeTruthy();

    // Quality is picked in the pre-share dialog — one click away.
    fireEvent.click(screen.getByRole("button", { name: "Share your screen" }));

    expect(screen.getByRole("combobox", { name: "Quality" })).toBeTruthy();
  });

  it("shows watched tiles instead of waiting copy while others share", () => {
    const container = renderStatus(JOINED, { phase: "idle" }, [
      { peerId: "bbbb", video: {} as MediaStreamTrack },
    ]);

    expect(
      screen.getByRole("list", { name: "Live screen shares" }).tagName,
    ).toBe("DIV");
    expect(container.querySelectorAll("video")).toHaveLength(1);
    // The sharer's name is on the roster (opened) AND the tile — both.
    openRoster();
    expect(screen.getAllByText("bold-lynx")).toHaveLength(2);
    // The waiting pitch yields to the real thing.
    expect(screen.queryByText("Nobody is sharing yet")).toBeNull();
  });

  it("swaps to Stop sharing with a preview while this peer shares — no picker path mid-share", () => {
    const stream = { getTracks: () => [] } as unknown as MediaStream;

    renderStatus(JOINED, { phase: "sharing", stream }, [], {
      apps: [{ pid: 1, name: "firefox", sourceIds: ["1"] }],
      mode: "none",
      picked: [],
      onModeChange: vi.fn(),
      onToggleApp: vi.fn(),
      onRefresh: vi.fn(),
    });

    expect(screen.getByRole("button", { name: "Stop sharing" })).toBeTruthy();
    expect(screen.getByLabelText("Preview of your screen share")).toBeTruthy();
    expect(screen.queryByText("Nobody is sharing yet")).toBeNull();

    // Sharing alone: the preview is a REAL tile filling the stage
    // (no special-case widget), veiled and labelled as yours.
    expect(screen.getByText("Your Stream")).toBeTruthy();
    expect(
      screen.getByRole("list", { name: "Live screen shares" }),
    ).toBeTruthy();

    // Set-once by construction now: the pickers live in the pre-share
    // dialog, and mid-share there is no path back in (the button IS
    // Stop sharing) — nothing to disable, nothing that could lie.
    expect(screen.queryByRole("button", { name: "Quality" })).toBeNull();
    expect(screen.queryByRole("button", { name: "App audio" })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("rides the self tile alongside watched shares — veiled, unlabelled peers stay clean", () => {
    const stream = { getTracks: () => [] } as unknown as MediaStream;

    const container = renderStatus(JOINED, { phase: "sharing", stream }, [
      { peerId: "bbbb", video: {} as MediaStreamTrack },
    ]);

    // One watched tile + the veiled self tile, all in the one stage.
    expect(container.querySelectorAll("video")).toHaveLength(2);
    expect(screen.getByLabelText("Preview of your screen share")).toBeTruthy();
    expect(screen.getByText("Your Stream")).toBeTruthy();
    expect(screen.getByText("bold-lynx")).toBeTruthy();
  });

  it("opens the pre-share dialog from the share button and starts on confirm", () => {
    const onStartShare = vi.fn();

    renderStatus(JOINED, { phase: "idle" }, [], undefined, { onStartShare });

    fireEvent.click(screen.getByRole("button", { name: "Share your screen" }));

    const dialog = screen.getByRole("dialog", { name: "Share your screen" });

    expect(
      within(dialog).getByRole("combobox", { name: "Quality" }),
    ).toBeTruthy();

    fireEvent.click(
      within(dialog).getByRole("button", { name: "Start sharing" }),
    );

    expect(onStartShare).toHaveBeenCalledTimes(1);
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

  it("puts the failed share's prose under the header, retry attached", () => {
    renderStatus(JOINED, { phase: "failed", code: "capture-failed" });

    expect(screen.getByRole("alert").textContent).toContain(
      "Screen capture didn't start",
    );
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();

    // Lowering quality before the retry stays possible — in the dialog.
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(screen.getByRole("combobox", { name: "Quality" })).toBeTruthy();
  });

  it("carries the app-audio section in the dialog when the shell reports apps", () => {
    renderStatus(JOINED, { phase: "idle" }, [], {
      apps: [{ pid: 1, name: "firefox", sourceIds: ["1"] }],
      mode: "pick",
      picked: [],
      onModeChange: vi.fn(),
      onToggleApp: vi.fn(),
      onRefresh: vi.fn(),
    });

    fireEvent.click(screen.getByRole("button", { name: "Share your screen" }));

    expect(screen.getByText("App audio")).toBeTruthy();
    expect(screen.getByLabelText("firefox")).toBeTruthy();
  });

  it("hides the app-audio section for browsers", () => {
    renderStatus(JOINED);

    fireEvent.click(screen.getByRole("button", { name: "Share your screen" }));

    expect(screen.queryByText("App audio")).toBeNull();
  });
});
