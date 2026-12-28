// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ShareSessionView } from "../../media/useScreenShares";
import type { WatchedShare } from "../../media/watchClient";
import { RoomStatus } from "./RoomStatus";
import type { ShareAudioPickerProps } from "./ShareAudioPicker";
import type { RoomChat } from "./useRoomChat";
import { gainFromVolume } from "./tilePrefs";
import { useRoomTilePrefs } from "./useRoomTilePrefs";
import "../../i18n"; // initializes i18next for useTranslation
import type { RoomConnection } from "../../roomState";
import { emptyChatLog } from "../../roomState";
import { stubJsdomDialog } from "../../testing/jsdomDialog";
import { installFakeMatchMedia } from "../../testing/fakeMatchMedia";

// jsdom implements neither showModal nor close on <dialog>.
stubJsdomDialog();

// Every joined render asks whether the viewport is `sm` and up (the
// chat's shell); jsdom has no matchMedia, so the fake says desktop
// until the shell tests say otherwise.
const media = installFakeMatchMedia({ "(min-width: 640px)": true });

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

// jsdom has no playback — stub play() so watched-tile tests stay quiet.
beforeEach(() => {
  Object.defineProperty(HTMLMediaElement.prototype, "play", {
    configurable: true,
    value: vi.fn().mockResolvedValue(undefined),
  });
});

const ROOM_ID = "0123456789abcdef";

function closedChat(overrides: Partial<RoomChat> = {}): RoomChat {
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

const IDLE: ShareSessionView = {
  attempting: false,
  failure: null,
  shares: [],
};

function fakeStream(): MediaStream {
  return { getTracks: () => [] } as unknown as MediaStream;
}

/** `count` of this peer's own live streams, nothing else in flight. */
function live(count = 1): ShareSessionView {
  return {
    ...IDLE,
    shares: Array.from({ length: count }, (_, index) => ({
      shareId: `self-${index + 1}`,
      stream: fakeStream(),
      source: "screen" as const,
    })),
  };
}

/** Hosts RoomStatus with real RoomLive-level tilePrefs for rerender tests. */
function StatefulRoomStatus({
  connection,
  sharing = IDLE,
  watched = [],
  audio,
  extra = {},
}: {
  connection: RoomConnection;
  sharing?: ShareSessionView;
  watched?: readonly WatchedShare[];
  audio?: ShareAudioPickerProps;
  extra?: {
    reconnect?: { secondsLeft: number } | null;
    onRetry?: () => void;
    onStartShare?: () => void;
    chat?: Partial<RoomChat>;
    onStopShare?: (shareId: string) => void;
  };
}) {
  const tilePrefs = useRoomTilePrefs(ROOM_ID);

  return (
    <RoomStatus
      roomId={ROOM_ID}
      connection={connection}
      reconnect={extra.reconnect ?? null}
      onRetry={extra.onRetry ?? vi.fn()}
      chat={closedChat(extra.chat)}
      sharing={sharing}
      shareProfileId="1080p30"
      onShareProfileChange={vi.fn()}
      watched={watched}
      tilePrefs={tilePrefs}
      onStartShare={extra.onStartShare ?? vi.fn()}
      onStopShare={extra.onStopShare ?? vi.fn()}
      onCancelShare={vi.fn()}
      audio={audio}
    />
  );
}

function renderStatus(
  connection: RoomConnection,
  sharing: ShareSessionView = IDLE,
  watched: readonly WatchedShare[] = [],
  audio?: ShareAudioPickerProps,
  extra: {
    reconnect?: { secondsLeft: number } | null;
    onRetry?: () => void;
    onStartShare?: () => void;
    chat?: Partial<RoomChat>;
    onStopShare?: (shareId: string) => void;
  } = {},
): HTMLElement {
  const { container } = render(
    <StatefulRoomStatus
      connection={connection}
      sharing={sharing}
      watched={watched}
      audio={audio}
      extra={extra}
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
      IDLE,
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
      IDLE,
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
      IDLE,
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

    expect(screen.getByRole("button", { name: "Start sharing" })).toBeTruthy();
    expect(screen.getByText("Nobody is sharing yet")).toBeTruthy();

    // Quality is picked in the pre-share dialog — one click away.
    fireEvent.click(screen.getByRole("button", { name: "Start sharing" }));

    expect(screen.getByRole("combobox", { name: "Quality" })).toBeTruthy();
  });

  it("shows watched tiles instead of waiting copy while others share", () => {
    const container = renderStatus(JOINED, IDLE, [
      { peerId: "bbbb", shareId: "s1", video: {} as MediaStreamTrack },
    ]);

    expect(screen.getByRole("list", { name: "Live streams" }).tagName).toBe(
      "DIV",
    );
    expect(container.querySelectorAll("video")).toHaveLength(1);
    // The sharer's name is on the roster (opened) AND the tile — both.
    openRoster();
    expect(screen.getAllByText("bold-lynx")).toHaveLength(2);
    // The waiting pitch yields to the real thing.
    expect(screen.queryByText("Nobody is sharing yet")).toBeNull();
  });

  it("offers Start sharing with a preview while this peer shares — Stop is on the tile (v7, D2)", () => {
    const onStopShare = vi.fn();

    renderStatus(
      JOINED,
      live(),
      [],
      {
        apps: [{ pid: 1, name: "firefox", sourceIds: ["1"] }],
        picked: [],
        onToggleApp: vi.fn(),
        onRefresh: vi.fn(),
      },
      { onStopShare },
    );

    // The header never ends a stream: its button is the next start.
    expect(screen.getByRole("button", { name: "Start sharing" })).toBeTruthy();
    expect(screen.getByLabelText("Preview of your screen share")).toBeTruthy();
    expect(screen.queryByText("Nobody is sharing yet")).toBeNull();

    // Sharing alone: the preview is a REAL tile filling the stage
    // (no special-case widget), veiled and labelled as yours — with
    // its own Stop, which reports THIS stream's id.
    expect(screen.getByText("Your Stream")).toBeTruthy();
    expect(screen.getByRole("list", { name: "Live streams" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Stop sharing" }));

    expect(onStopShare).toHaveBeenCalledWith("self-1");

    // A stream live: the next start opens the pre-share dialog
    // afresh (the path back IN, by design — each stream picks its
    // own quality and app audio), and nothing is open until then.
    expect(screen.queryByRole("button", { name: "Quality" })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Start sharing" }));

    expect(screen.getByRole("dialog", { name: "Start sharing" })).toBeTruthy();
  });

  it("two own tiles stop apart — each Stop reports its own id (v7)", () => {
    const onStopShare = vi.fn();

    renderStatus(JOINED, live(2), [], undefined, { onStopShare });

    expect(screen.getByText("Your Stream · 1")).toBeTruthy();
    expect(screen.getByText("Your Stream · 2")).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: "Stop sharing stream 2" }),
    );

    expect(onStopShare).toHaveBeenCalledTimes(1);
    expect(onStopShare).toHaveBeenCalledWith("self-2");
  });

  it("rides the self tile alongside watched shares — veiled, unlabelled peers stay clean", () => {
    const container = renderStatus(JOINED, live(), [
      { peerId: "bbbb", shareId: "s1", video: {} as MediaStreamTrack },
    ]);

    // One watched tile + the veiled self tile, all in the one stage.
    expect(container.querySelectorAll("video")).toHaveLength(2);
    expect(screen.getByLabelText("Preview of your screen share")).toBeTruthy();
    expect(screen.getByText("Your Stream")).toBeTruthy();
    expect(screen.getByText("bold-lynx")).toBeTruthy();
  });

  it("opens the pre-share dialog from the share button and starts on confirm", () => {
    const onStartShare = vi.fn();

    renderStatus(JOINED, IDLE, [], undefined, { onStartShare });

    fireEvent.click(screen.getByRole("button", { name: "Start sharing" }));

    const dialog = screen.getByRole("dialog", { name: "Start sharing" });

    expect(
      within(dialog).getByRole("combobox", { name: "Quality" }),
    ).toBeTruthy();

    fireEvent.click(
      within(dialog).getByRole("button", { name: "Start sharing" }),
    );

    // The default tab is the screen: the intent carries no stream.
    expect(onStartShare).toHaveBeenCalledTimes(1);
    expect(onStartShare).toHaveBeenCalledWith({ source: "screen" });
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
    renderStatus(JOINED, { ...IDLE, failure: "capture-failed" });

    expect(screen.getByRole("alert").textContent).toContain(
      "Capture didn't start",
    );
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();

    // Lowering quality before the retry stays possible — in the dialog.
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(screen.getByRole("combobox", { name: "Quality" })).toBeTruthy();
  });

  it("shows a failed second attempt's prose beside the live stream (v7)", () => {
    renderStatus(JOINED, {
      ...live(),
      failure: "share-limit-reached",
    });

    // The red line rides under the header while the first stream's
    // veiled tile stays on the stage — Try again is the button, and
    // the tile's Stop is how the user frees a slot.
    expect(screen.getByRole("alert").textContent).toContain(
      "most streams you can share",
    );
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.getByLabelText("Preview of your screen share")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Stop sharing" })).toBeTruthy();
  });

  it("carries the app-audio section in the dialog when the shell reports apps", () => {
    renderStatus(JOINED, IDLE, [], {
      apps: [{ pid: 1, name: "firefox", sourceIds: ["1"] }],
      picked: [],
      onToggleApp: vi.fn(),
      onRefresh: vi.fn(),
    });

    fireEvent.click(screen.getByRole("button", { name: "Start sharing" }));

    expect(screen.getByText("App audio")).toBeTruthy();
    expect(screen.getByLabelText("firefox")).toBeTruthy();
  });

  it("hides the app-audio section for browsers", () => {
    renderStatus(JOINED);

    fireEvent.click(screen.getByRole("button", { name: "Start sharing" }));

    expect(screen.queryByText("App audio")).toBeNull();
  });
});

describe("RoomStatus chat shells (task 13)", () => {
  const DESKTOP = "(min-width: 640px)";

  afterEach(() => media.setMatches(DESKTOP, true));

  it("closed: the toggle beside the roster, no dock and no sheet", () => {
    renderStatus(JOINED);

    expect(screen.getByRole("button", { name: "Chat" })).toBeTruthy();
    expect(screen.queryByRole("complementary", { name: "Room chat" })).toBeNull();
    expect(screen.queryByRole("dialog", { name: "Room chat" })).toBeNull();
  });

  it("open on desktop: a dock beside the stage, no dialog", () => {
    renderStatus(JOINED, IDLE, [], undefined, {
      chat: {
        isOpen: true,
        log: {
          entries: [
            {
              type: "chat-sent",
              peerId: "bbbb",
              displayName: "bold-lynx",
              isVisitor: true,
              text: "docked hello",
              sentAt: 1,
              key: 1,
            },
          ],
          isCropped: false,
        },
      },
    });

    const dock = screen.getByRole("complementary", { name: "Room chat" });

    expect(within(dock).getByText("docked hello")).toBeTruthy();
    expect(
      within(dock).getByRole("textbox", { name: "Write a message…" }),
    ).toBeTruthy();
    // The stage is still there beside it, and no X — the toggle closes.
    expect(screen.getByText("Nobody is sharing yet")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Close chat" })).toBeNull();
    expect(screen.queryByRole("dialog", { name: "Room chat" })).toBeNull();
  });

  it("open on a phone: a modal sheet with an X, no dock", () => {
    media.setMatches(DESKTOP, false);

    renderStatus(JOINED, IDLE, [], undefined, {
      chat: { isOpen: true },
    });

    const sheet = screen.getByRole("dialog", { name: "Room chat" });

    expect(within(sheet).getByRole("button", { name: "Close chat" })).toBeTruthy();
    expect(
      within(sheet).getByRole("textbox", { name: "Write a message…" }),
    ).toBeTruthy();
    expect(screen.queryByRole("complementary", { name: "Room chat" })).toBeNull();
  });

  it("crossing the breakpoint while open swaps shells — the state is the owner's", () => {
    renderStatus(JOINED, IDLE, [], undefined, {
      chat: {
        isOpen: true,
        log: {
          entries: [
            {
              type: "chat-sent",
              peerId: "bbbb",
              displayName: "bold-lynx",
              isVisitor: true,
              text: "still here",
              sentAt: 1,
              key: 1,
            },
          ],
          isCropped: false,
        },
      },
    });

    expect(screen.getByRole("complementary", { name: "Room chat" })).toBeTruthy();

    // A store change lands in a microtask; act flushes it.
    act(() => media.setMatches(DESKTOP, false));

    const sheet = screen.getByRole("dialog", { name: "Room chat" });

    expect(within(sheet).getByText("still here")).toBeTruthy();
    expect(screen.queryByRole("complementary")).toBeNull();

    act(() => media.setMatches(DESKTOP, true));

    const dock = screen.getByRole("complementary", { name: "Room chat" });

    expect(within(dock).getByText("still here")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("a draft sent from the dock reaches the session", () => {
    const chat = closedChat({ isOpen: true });

    renderStatus(JOINED, IDLE, [], undefined, { chat });

    fireEvent.change(screen.getByRole("textbox", { name: "Write a message…" }), {
      target: { value: "hello dock" },
    });
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Write a message…" }), {
      key: "Enter",
    });

    expect(chat.send).toHaveBeenCalledWith("hello dock");
  });

  it("the dock closes on Escape — the sheet's Escape is the dialog's own", () => {
    const chat = closedChat({ isOpen: true });

    renderStatus(JOINED, IDLE, [], undefined, { chat });

    fireEvent.keyDown(document, { key: "Escape" });

    expect(chat.close).toHaveBeenCalledTimes(1);
  });

  it("the frozen room under the banner keeps the toggle — inert, but honest", () => {
    renderStatus(
      { phase: "reconnecting", joined: { ...JOINED } },
      IDLE,
      [],
      undefined,
      { reconnect: { secondsLeft: 47 } },
    );

    expect(screen.getByRole("button", { name: "Chat" })).toBeTruthy();
  });

  it("keeps JoinedRoom mounted across a reconnect blip — videos, pins, audio, and stats survive", () => {
    const shares: WatchedShare[] = [
      { peerId: "bbbb", shareId: "s-bbbb", video: {} as MediaStreamTrack, audio: {} as MediaStreamTrack },
      { peerId: "cccc", shareId: "s-cccc", video: {} as MediaStreamTrack, audio: {} as MediaStreamTrack },
    ];

    const { rerender } = render(
      <StatefulRoomStatus connection={JOINED} watched={shares} />,
    );

    const tileOf = (name: string) => screen.getByText(name).closest("div")!;

    // Mute bold-lynx, lower swift-heron to 0.4, and pin swift-heron.
    fireEvent.click(
      within(tileOf("bold-lynx")).getByRole("button", { name: "Mute" }),
    );
    fireEvent.change(
      within(tileOf("swift-heron")).getByRole("slider", { name: "Volume" }),
      { target: { value: "0.4" } },
    );
    fireEvent.click(
      within(tileOf("swift-heron")).getByRole("button", { name: "Pin" }),
    );

    const lynxVideoBefore = tileOf("bold-lynx").querySelector("video")!;
    const heronVideoBefore = tileOf("swift-heron").querySelector("video")!;

    // Network blip: joined → reconnecting (frozen) → joined.
    rerender(
      <StatefulRoomStatus
        connection={{ phase: "reconnecting", joined: { ...JOINED } }}
        watched={shares}
        extra={{ reconnect: { secondsLeft: 55 } }}
      />,
    );

    expect(screen.getByRole("status").textContent).toContain("55");
    expect(tileOf("bold-lynx").querySelector("video")).toBe(lynxVideoBefore);
    expect(tileOf("swift-heron").querySelector("video")).toBe(heronVideoBefore);
    expect(lynxVideoBefore.muted).toBe(true);
    expect(heronVideoBefore.volume).toBeCloseTo(gainFromVolume(0.4));

    rerender(<StatefulRoomStatus connection={JOINED} watched={shares} />);

    expect(screen.queryByRole("status")).toBeNull();
    // Exact same DOM nodes: JoinedRoom never unmounted.
    expect(tileOf("bold-lynx").querySelector("video")).toBe(lynxVideoBefore);
    expect(tileOf("swift-heron").querySelector("video")).toBe(heronVideoBefore);
    // Pin, mute, and volume all survived intact.
    expect(
      within(tileOf("swift-heron")).getByRole("button", { name: "Unpin" }),
    ).toBeTruthy();
    expect(lynxVideoBefore.muted).toBe(true);
    expect(lynxVideoBefore.volume).toBe(0);
    expect(heronVideoBefore.volume).toBeCloseTo(gainFromVolume(0.4));
  });

  it("restores per-stream audio and stats after a server-restart watched gap (same shareId)", () => {
    const share: WatchedShare = {
      peerId: "bbbb",
      shareId: "s-survives-restart",
      video: {} as MediaStreamTrack,
      audio: {} as MediaStreamTrack,
      readStats: () => Promise.resolve({}),
    };

    const { rerender } = render(
      <StatefulRoomStatus connection={JOINED} watched={[share]} />,
    );

    fireEvent.change(screen.getByRole("slider", { name: "Volume" }), {
      target: { value: "0.3" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Mute" }));
    fireEvent.click(screen.getByRole("button", { name: "Stream stats" }));

    // Server restart: watcher resets briefly (ShareTiles unmounts to
    // the waiting screen), then the sharer republishes under the same
    // shareId (with a new peerId).
    rerender(<StatefulRoomStatus connection={JOINED} watched={[]} />);
    expect(screen.getByText("Nobody is sharing yet")).toBeTruthy();

    rerender(
      <StatefulRoomStatus
        connection={JOINED}
        watched={[{ ...share, peerId: "eeee" }]}
      />,
    );

    const video = screen.getByRole("list").querySelector("video")!;

    expect(video.muted).toBe(true);
    expect(video.volume).toBe(0);
    expect(
      screen
        .getByRole("button", { name: "Stream stats" })
        .getAttribute("aria-pressed"),
    ).toBe("true");

    // Unmuting restores the pre-restart 0.3 volume.
    fireEvent.click(screen.getByRole("button", { name: "Unmute" }));
    expect(video.muted).toBe(false);
    expect(video.volume).toBeCloseTo(gainFromVolume(0.3));
  });
});
