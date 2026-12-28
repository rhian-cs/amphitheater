// @vitest-environment jsdom
import { useState, type ComponentProps } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WatchedShare } from "../../media/watchClient";
import { ShareTile as RawShareTile } from "./ShareTile";
import {
  DEFAULT_TILE_PREFS,
  gainFromVolume,
  muteTile,
  setTileVolume,
  toggleTileMuted,
  toggleTileStats,
  type TilePrefs,
} from "./tilePrefs";
import "../../i18n"; // initializes i18next for useTranslation

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

/** jsdom has no MediaStream, playback, or fullscreen — stub the element surface. */
beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "requestFullscreen", {
    configurable: true,
    value: vi.fn().mockResolvedValue(undefined),
  });
  Object.defineProperty(HTMLMediaElement.prototype, "play", {
    configurable: true,
    value: vi.fn().mockResolvedValue(undefined),
  });
});

function fakeTrack(kind: MediaStreamTrack["kind"] = "video"): MediaStreamTrack {
  return { kind } as MediaStreamTrack;
}

/** A minimal RTCStatsReport the stats path can parse (see streamStats.test). */
function fakeStatsReport(overrides: object = {}): RTCStatsReport {
  const entries = new Map(
    [
      {
        id: "V",
        type: "inbound-rtp",
        codecId: "CV",
        frameWidth: 1920,
        frameHeight: 1080,
        framesPerSecond: 29.82,
        jitter: 0.0031,
        packetsLost: 12,
        packetsReceived: 9888,
        bytesReceived: 1_000_000,
        timestamp: 5_000,
        ...overrides,
      },
      { id: "CV", type: "codec", mimeType: "video/VP8" },
    ].map((entry) => [(entry as { id: string }).id, entry]),
  );

  return {
    get: (id: string) => entries.get(id),
    values: () => entries.values(),
  } as unknown as RTCStatsReport;
}

/** Drives ShareTile with real tilePrefs transitions for standalone tile tests. */
function ShareTile({
  initialPrefs,
  ...props
}: Omit<
  ComponentProps<typeof RawShareTile>,
  | "prefs"
  | "onToggleMuted"
  | "onVolumeChange"
  | "onAutoplayBlocked"
  | "onToggleStats"
> & { initialPrefs?: TilePrefs }) {
  const [prefs, setPrefs] = useState<TilePrefs>(
    initialPrefs ?? DEFAULT_TILE_PREFS,
  );

  return (
    <RawShareTile
      {...props}
      prefs={prefs}
      onToggleMuted={() => setPrefs(toggleTileMuted)}
      onVolumeChange={(volume) =>
        setPrefs((current) => setTileVolume(current, volume))
      }
      onAutoplayBlocked={() => setPrefs(muteTile)}
      onToggleStats={() => setPrefs(toggleTileStats)}
    />
  );
}

/** <video> gets no ARIA role in jsdom — reach for the element itself. */
function videoOf(container: HTMLElement): HTMLVideoElement {
  const video = container.querySelector("video");

  if (!video) throw new Error("no video element rendered");

  return video;
}

describe("ShareTile", () => {
  it("labels the tile and its video with the sharer's name", () => {
    const share: WatchedShare = { peerId: "bbbb", shareId: "s1", video: fakeTrack() };

    const { container } = render(
      <ShareTile share={share} name="bold-lynx" isVisitor={false} />,
    );

    // getBy* throws when absent, so presence is asserted by resolving.
    expect(screen.getByText("bold-lynx").tagName).toBe("SPAN");
    expect(videoOf(container).getAttribute("aria-label")).toBe(
      "bold-lynx's stream",
    );

    // No stats source on this hand-built share — no stats button.
    expect(screen.queryByRole("button", { name: "Stream stats" })).toBeNull();
  });

  it("shows live stream stats while the stats toggle is on", async () => {
    vi.useFakeTimers();

    try {
      // The fake report's clock and byte counter move together, one
      // poll's worth at a time — that diff is where bitrate comes from.
      let timestamp = 5_000;
      let bytes = 1_000_000;
      const share: WatchedShare = {
        peerId: "bbbb",
        shareId: "s1",
        video: fakeTrack(),
        targetFps: 30,
        readStats: () =>
          Promise.resolve({
            video: fakeStatsReport({ bytesReceived: bytes, timestamp }),
          }),
      };

      render(<ShareTile share={share} name="bold-lynx" isVisitor={false} />);

      const toggle = screen.getByRole("button", { name: "Stream stats" });
      expect(toggle.getAttribute("aria-pressed")).toBe("false");

      fireEvent.click(toggle);

      // The first poll resolves on a microtask — flush it.
      await act(async () => {});

      expect(toggle.getAttribute("aria-pressed")).toBe("true");
      expect(screen.getByText("1920 × 1080")).toBeTruthy();
      // The share's declared target rides beside the current fps.
      expect(screen.getByText("/ 30").closest("dd")?.textContent).toBe(
        "29.8 / 30",
      );
      expect(screen.getByText("VP8")).toBeTruthy();
      // Bitrate has no previous poll to diff against yet.
      expect(screen.getByText("—")).toBeTruthy();

      // +750 000 bytes over one second → 6 Mb/s on the next poll.
      timestamp = 6_000;
      bytes = 1_750_000;
      await act(async () => {
        vi.advanceTimersByTime(1_000);
      });

      expect(screen.getByText("6.0 Mb/s")).toBeTruthy();

      // The toggle closes the panel again.
      fireEvent.click(toggle);
      expect(screen.queryByText("1920 × 1080")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("flags a grace-window sharer on the chip (ROOM5)", () => {
    const share: WatchedShare = { peerId: "bbbb", shareId: "s1", video: fakeTrack() };

    render(
      <ShareTile
        share={share}
        name="bold-lynx"
        isVisitor={false}
        connected={false}
      />,
    );

    expect(screen.getByLabelText("Sharer's connection lost")).toBeTruthy();
  });

  it("starts unmuted at full volume — audio on by default", () => {
    const share: WatchedShare = { peerId: "bbbb", shareId: "s1", video: fakeTrack(), audio: fakeTrack("audio") };

    const { container } = render(
      <ShareTile share={share} name="bold-lynx" isVisitor={false} />,
    );

    expect(videoOf(container).muted).toBe(false);
    expect(videoOf(container).volume).toBe(1);
    expect(screen.getByRole("button", { name: "Mute" }).tagName).toBe("BUTTON");

    fireEvent.click(screen.getByRole("button", { name: "Mute" }));

    expect(videoOf(container).muted).toBe(true);
    expect(videoOf(container).volume).toBe(0);
  });

  it("falls back to muted when the browser refuses unmuted autoplay", async () => {
    const share: WatchedShare = { peerId: "bbbb", shareId: "s1", video: fakeTrack(), audio: fakeTrack("audio") };
    const play = vi
      .fn()
      .mockRejectedValueOnce(
        new DOMException(
          "play() can only be initiated by a user gesture.",
          "NotAllowedError",
        ),
      )
      .mockResolvedValue(undefined);

    Object.defineProperty(HTMLMediaElement.prototype, "play", {
      configurable: true,
      value: play,
    });

    const { container } = render(
      <ShareTile share={share} name="bold-lynx" isVisitor={false} />,
    );

    // The unmuted attempt's rejection lands on a microtask — flush it.
    await act(async () => {});

    // Refused unmuted → retried muted → plays; the UI stays truthful.
    expect(play).toHaveBeenCalledTimes(2);
    expect(videoOf(container).muted).toBe(true);
    expect(videoOf(container).volume).toBe(0);
    expect(screen.getByRole("button", { name: "Unmute" }).tagName).toBe(
      "BUTTON",
    );

    // The button is a real gesture: unmuting takes (and plays).
    fireEvent.click(screen.getByRole("button", { name: "Unmute" }));

    expect(videoOf(container).muted).toBe(false);
    expect(videoOf(container).volume).toBe(1);
  });

  it("unmutes when the slider is dragged above zero — the pair is linked", () => {
    const share: WatchedShare = { peerId: "bbbb", shareId: "s1", video: fakeTrack(), audio: fakeTrack("audio") };

    const { container } = render(
      <ShareTile share={share} name="bold-lynx" isVisitor={false} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Mute" }));
    fireEvent.change(screen.getByRole("slider"), { target: { value: "0.5" } });

    expect(videoOf(container).volume).toBeCloseTo(gainFromVolume(0.5));
    expect(videoOf(container).muted).toBe(false);
    expect(screen.getByRole("button", { name: "Mute" }).tagName).toBe("BUTTON");
  });

  it("mutes when the slider hits zero — the button state follows", () => {
    const share: WatchedShare = { peerId: "bbbb", shareId: "s1", video: fakeTrack(), audio: fakeTrack("audio") };

    const { container } = render(
      <ShareTile share={share} name="bold-lynx" isVisitor={false} />,
    );

    fireEvent.change(screen.getByRole("slider"), { target: { value: "0.5" } });
    fireEvent.change(screen.getByRole("slider"), { target: { value: "0" } });

    expect(videoOf(container).muted).toBe(true);
    expect(screen.getByRole("button", { name: "Unmute" }).tagName).toBe(
      "BUTTON",
    );
  });

  it("unmute restores the last audible volume, not the default", () => {
    const share: WatchedShare = { peerId: "bbbb", shareId: "s1", video: fakeTrack(), audio: fakeTrack("audio") };

    const { container } = render(
      <ShareTile share={share} name="bold-lynx" isVisitor={false} />,
    );

    fireEvent.change(screen.getByRole("slider"), { target: { value: "0.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Mute" }));

    expect(videoOf(container).muted).toBe(true);
    expect((screen.getByRole("slider") as HTMLInputElement).value).toBe("0");

    fireEvent.click(screen.getByRole("button", { name: "Unmute" }));

    expect(videoOf(container).volume).toBeCloseTo(gainFromVolume(0.5));
    expect(videoOf(container).muted).toBe(false);
  });

  it("shows no pin control unless the parent passes one", () => {
    const share: WatchedShare = { peerId: "bbbb", shareId: "s1", video: fakeTrack() };

    render(<ShareTile share={share} name="bold-lynx" isVisitor={false} />);

    expect(screen.queryByRole("button", { name: "Pin" })).toBeNull();
  });

  it("pins via the parent callback and reflects the pinned state", () => {
    const share: WatchedShare = { peerId: "bbbb", shareId: "s1", video: fakeTrack() };
    const onTogglePin = vi.fn();

    const { rerender } = render(
      <ShareTile
        share={share}
        name="bold-lynx"
        isVisitor
        onTogglePin={onTogglePin}
      />,
    );

    const pin = screen.getByRole("button", { name: "Pin" });
    expect(pin.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(pin);
    expect(onTogglePin).toHaveBeenCalledOnce();

    rerender(
      <ShareTile
        share={share}
        name="bold-lynx"
        isVisitor={false}
        pinned
        onTogglePin={onTogglePin}
      />,
    );

    const unpin = screen.getByRole("button", { name: "Unpin" });
    expect(unpin.getAttribute("aria-pressed")).toBe("true");
  });

  it("hides picture-in-picture where the JS API is absent (jsdom, Firefox)", () => {
    const share: WatchedShare = { peerId: "bbbb", shareId: "s1", video: fakeTrack() };

    render(<ShareTile share={share} name="bold-lynx" isVisitor={false} />);

    expect(
      screen.queryByRole("button", { name: "Picture in picture" }),
    ).toBeNull();
  });

  it("enters and leaves picture-in-picture where the API exists", () => {
    const share: WatchedShare = { peerId: "bbbb", shareId: "s1", video: fakeTrack() };
    const requestPip = vi.fn().mockResolvedValue(undefined);
    const exitPip = vi.fn().mockResolvedValue(undefined);

    Object.defineProperty(document, "pictureInPictureEnabled", {
      configurable: true,
      value: true,
    });
    Object.defineProperty(document, "exitPictureInPicture", {
      configurable: true,
      value: exitPip,
    });
    HTMLVideoElement.prototype.requestPictureInPicture =
      requestPip as unknown as () => Promise<PictureInPictureWindow>;

    try {
      const { container } = render(
        <ShareTile share={share} name="bold-lynx" isVisitor={false} />,
      );
      const video = videoOf(container);

      fireEvent.click(
        screen.getByRole("button", { name: "Picture in picture" }),
      );
      expect(requestPip).toHaveBeenCalledOnce();

      // The browser flips pictureInPictureElement and fires the event;
      // mirror that before asking to leave.
      Object.defineProperty(document, "pictureInPictureElement", {
        configurable: true,
        get: () => video,
      });
      act(() => {
        video.dispatchEvent(new Event("enterpictureinpicture"));
      });

      fireEvent.click(
        screen.getByRole("button", { name: "Exit picture in picture" }),
      );
      expect(exitPip).toHaveBeenCalledOnce();
    } finally {
      delete (
        HTMLVideoElement.prototype as {
          requestPictureInPicture?: () => Promise<PictureInPictureWindow>;
        }
      ).requestPictureInPicture;
      delete (document as { pictureInPictureEnabled?: boolean })
        .pictureInPictureEnabled;
      delete (document as { exitPictureInPicture?: () => Promise<void> })
        .exitPictureInPicture;
      delete (document as { pictureInPictureElement?: Element | null })
        .pictureInPictureElement;
    }
  });

  it("double-clicks the video surface to fullscreen — and only the video", () => {
    const share: WatchedShare = { peerId: "bbbb", shareId: "s1", video: fakeTrack() };

    const { container } = render(
      <ShareTile share={share} name="bold-lynx" isVisitor={false} />,
    );
    const box = container.firstElementChild as HTMLElement;

    fireEvent.doubleClick(videoOf(container));
    expect(box.requestFullscreen).toHaveBeenCalledOnce();

    // The name chip rides the video but is its own element — its
    // clicks stay single-purpose (no accidental fullscreen).
    fireEvent.doubleClick(screen.getByText("bold-lynx"));
    expect(box.requestFullscreen).toHaveBeenCalledOnce();
  });

  it("fades the name chip on tile hover and keeps it on chip hover", () => {
    const share: WatchedShare = { peerId: "bbbb", shareId: "s1", video: fakeTrack() };

    render(<ShareTile share={share} name="bold-lynx" isVisitor={false} />);

    // The fade contract is the classes: tile-hover dims hard, the
    // chip's own hover wins back full opacity (the ! matters). The
    // name sits in an inner span (the tag rides the same chip).
    const chip = screen.getByText("bold-lynx").parentElement as HTMLElement;

    expect(chip.className).toContain("group-hover:opacity-15");
    expect(chip.className).toContain("hover:opacity-100!");
  });

  it("parks the name chip top-left below sm, bottom-left from sm up", () => {
    const share: WatchedShare = { peerId: "bbbb", shareId: "s1", video: fakeTrack() };

    render(<ShareTile share={share} name="bold-lynx" isVisitor={false} />);

    // Below sm the always-visible controls own the bottom corner,
    // so the chip moves aside (top-left; the stats panel holds
    // top-right). Token-level asserts again — "sm:bottom-2" must
    // never pass for "bottom-2". From sm up it returns to its
    // desktop corner.
    const chip = screen.getByText("bold-lynx").parentElement as HTMLElement;
    const classes = chip.className.split(/\s+/);

    expect(classes).toContain("top-2");
    expect(classes).toContain("left-2");
    expect(classes).not.toContain("bottom-2");
    expect(classes).toContain("sm:top-auto");
    expect(classes).toContain("sm:bottom-2");
  });

  it("tags an anonymous sharer in the name chip, not an account (L3)", () => {
    const share: WatchedShare = { peerId: "bbbb", shareId: "s1", video: fakeTrack() };

    const { unmount } = render(
      <ShareTile share={share} name="bold-lynx" isVisitor />,
    );

    expect(screen.getByText("(visitor)")).toBeTruthy();

    unmount();
    render(<ShareTile share={share} name="bold-lynx" isVisitor={false} />);

    expect(screen.queryByText("(visitor)")).toBeNull();
  });

  it("keeps the controls visible below sm and hover-revealed from sm up", () => {
    const share: WatchedShare = { peerId: "bbbb", shareId: "s1", video: fakeTrack() };
    const onTogglePin = vi.fn();

    render(
      <ShareTile
        share={share}
        name="bold-lynx"
        isVisitor
        onTogglePin={onTogglePin}
      />,
    );

    // jsdom cannot apply CSS pseudo-classes (group-hover,
    // focus-within are resolved at paint), so the contract is
    // asserted as the class TOKENS that implement it — substring
    // matching would let "sm:opacity-0" stand in for "opacity-0".
    // Below sm: always visible and tappable (touch has no hover,
    // and a tap can't focus a button it can't hit — a hover-reveal
    // overlay is unreachable there), and the row wraps rather than
    // clips on narrow tiles. From sm up: invisible and click-through
    // at rest, revealed by tile-hover OR focus-within — the keyboard
    // path needs no pointer.
    const overlay = screen.getByRole("button", { name: "Fullscreen" })
      .parentElement as HTMLElement;
    const classes = overlay.className.split(/\s+/);

    expect(classes).toContain("opacity-100");
    expect(classes).toContain("pointer-events-auto");
    expect(classes).toContain("flex-wrap");
    expect(classes).not.toContain("opacity-0");
    expect(classes).not.toContain("pointer-events-none");

    expect(classes).toContain("sm:opacity-0");
    expect(classes).toContain("sm:pointer-events-none");
    expect(classes).toContain("sm:flex-nowrap");
    expect(classes).toContain("group-hover:opacity-100");
    expect(classes).toContain("group-hover:pointer-events-auto");
    expect(classes).toContain("focus-within:opacity-100");
    expect(classes).toContain("focus-within:pointer-events-auto");
  });

  it("keeps the volume slider always visible at a fixed width", () => {
    const share: WatchedShare = { peerId: "bbbb", shareId: "s1", video: fakeTrack(), audio: fakeTrack("audio") };

    render(<ShareTile share={share} name="bold-lynx" isVisitor={false} />);

    // Always-on at a fixed width: the control row never reflows, so
    // nothing shifts when the overlay reveals on hover.
    const slider = screen.getByRole("slider");
    expect(slider.className).toContain("w-24");
    expect(slider.className).not.toContain("w-0");
    expect(slider.className).not.toContain("opacity-0");
  });

  it("lays the controls out mute → slider → pin → fullscreen", () => {
    const share: WatchedShare = { peerId: "bbbb", shareId: "s1", video: fakeTrack(), audio: fakeTrack("audio") };

    render(
      <ShareTile
        share={share}
        name="bold-lynx"
        isVisitor={false}
        onTogglePin={() => {}}
      />,
    );

    // Pin sits between the volume slider and fullscreen (maintainer
    // layout); flat siblings of the overlay, no wrapper groups. PiP
    // is absent in jsdom, hence the exact four labels.
    const overlay = screen.getByRole("button", { name: "Fullscreen" })
      .parentElement as HTMLElement;
    const labels = Array.from(overlay.children).map(
      (child) => child.getAttribute("aria-label") ?? "",
    );

    expect(labels).toEqual(["Mute", "Volume", "Pin", "Fullscreen"]);
  });

  it("carries the compact control set as a strip tile", () => {
    const share: WatchedShare = {
      peerId: "bbbb",
      shareId: "s1",
      video: fakeTrack(),
      audio: fakeTrack("audio"),
      readStats: () => Promise.resolve({ video: fakeStatsReport() }),
    };

    Object.defineProperty(document, "pictureInPictureEnabled", {
      configurable: true,
      value: true,
    });
    HTMLVideoElement.prototype.requestPictureInPicture =
      vi.fn().mockResolvedValue(
        undefined,
      ) as unknown as () => Promise<PictureInPictureWindow>;

    try {
      render(
        <ShareTile
          share={share}
          name="bold-lynx"
          isVisitor={false}
          variant="strip"
          pinned
          onTogglePin={() => {}}
        />,
      );

      // The essentials only: mute, pin, PiP. No slider (mute covers
      // the rail's audio), no fullscreen button (double-click keeps
      // the pointer path), no stats (pin it first).
      expect(screen.getByRole("button", { name: "Mute" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Unpin" })).toBeTruthy();
      expect(
        screen.getByRole("button", { name: "Picture in picture" }),
      ).toBeTruthy();
      expect(screen.queryByRole("slider", { name: "Volume" })).toBeNull();
      expect(
        screen.queryByRole("button", { name: "Fullscreen" }),
      ).toBeNull();
      expect(
        screen.queryByRole("button", { name: "Stream stats" }),
      ).toBeNull();

      // Overlay order, exact: mute, pin, PiP.
      const overlay = screen.getByRole("button", {
        name: "Picture in picture",
      }).parentElement as HTMLElement;
      const labels = Array.from(overlay.children).map(
        (child) => child.getAttribute("aria-label") ?? "",
      );

      expect(labels).toEqual(["Mute", "Unpin", "Picture in picture"]);
    } finally {
      delete (
        HTMLVideoElement.prototype as {
          requestPictureInPicture?: () => Promise<PictureInPictureWindow>;
        }
      ).requestPictureInPicture;
      delete (document as { pictureInPictureEnabled?: boolean })
        .pictureInPictureEnabled;
    }
  });

  it("shows no mute button or slider on a stream without audio — a webcam", () => {
    // A camera is video only (rule 9), so there is nothing to control.
    const share: WatchedShare = {
      peerId: "bbbb",
      shareId: "s1",
      video: fakeTrack(),
    };

    render(
      <ShareTile
        share={share}
        name="bold-lynx"
        isVisitor={false}
        onTogglePin={() => {}}
      />,
    );

    expect(screen.queryByRole("button", { name: "Mute" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Unmute" })).toBeNull();
    expect(screen.queryByRole("slider", { name: "Volume" })).toBeNull();

    // The rest of the row is about the picture and stays.
    expect(screen.getByRole("button", { name: "Pin" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Fullscreen" })).toBeTruthy();
  });

  it("shows the audio pair once an audio track lands, and hides it again when the track goes", () => {
    const silent: WatchedShare = {
      peerId: "bbbb",
      shareId: "s1",
      video: fakeTrack(),
    };
    const withSound: WatchedShare = { ...silent, audio: fakeTrack("audio") };

    const { rerender } = render(
      <ShareTile share={silent} name="bold-lynx" isVisitor={false} />,
    );

    expect(screen.queryByRole("button", { name: "Mute" })).toBeNull();

    // The sound arrives after the picture (the audio consumer lands
    // second) — the pair arrives with it.
    rerender(
      <ShareTile share={withSound} name="bold-lynx" isVisitor={false} />,
    );

    expect(screen.getByRole("button", { name: "Mute" })).toBeTruthy();
    expect(screen.getByRole("slider", { name: "Volume" })).toBeTruthy();

    rerender(
      <ShareTile share={silent} name="bold-lynx" isVisitor={false} />,
    );

    expect(screen.queryByRole("button", { name: "Mute" })).toBeNull();
    expect(screen.queryByRole("slider", { name: "Volume" })).toBeNull();
  });

  it("shows the audio pair while the sound is still landing — it never pops in after the tile", () => {
    // The video consumer lands first; the audio producer is announced
    // but its track hasn't arrived (TA2's `isAudioPending`).
    const landing: WatchedShare = {
      peerId: "bbbb",
      shareId: "s1",
      video: fakeTrack(),
      isAudioPending: true,
    };

    const { container, rerender } = render(
      <ShareTile share={landing} name="bold-lynx" isVisitor={false} />,
    );

    expect(screen.getByRole("button", { name: "Mute" })).toBeTruthy();
    expect(screen.getByRole("slider", { name: "Volume" })).toBeTruthy();

    // Muting while the sound is still landing holds when it arrives —
    // the track is born silent, no blip.
    fireEvent.click(screen.getByRole("button", { name: "Mute" }));

    const arrived: WatchedShare = {
      peerId: "bbbb",
      shareId: "s1",
      video: fakeTrack(),
      audio: fakeTrack("audio"),
    };

    rerender(<ShareTile share={arrived} name="bold-lynx" isVisitor={false} />);

    expect(videoOf(container).muted).toBe(true);
    expect(screen.getByRole("button", { name: "Unmute" })).toBeTruthy();
  });

  it("carries no audio pair on a silent strip tile — pin is the row", () => {
    const share: WatchedShare = {
      peerId: "bbbb",
      shareId: "s1",
      video: fakeTrack(),
    };

    render(
      <ShareTile
        share={share}
        name="bold-lynx"
        isVisitor={false}
        variant="strip"
        onTogglePin={() => {}}
      />,
    );

    const overlay = screen.getByRole("button", { name: "Pin" })
      .parentElement as HTMLElement;
    const labels = Array.from(overlay.children).map(
      (child) => child.getAttribute("aria-label") ?? "",
    );

    // PiP is absent in jsdom, so the exact row is pin alone.
    expect(labels).toEqual(["Pin"]);
  });

  it("fullscreens the tile container", () => {
    const share: WatchedShare = { peerId: "bbbb", shareId: "s1", video: fakeTrack() };

    const { container } = render(
      <ShareTile share={share} name="bold-lynx" isVisitor={false} />,
    );
    const box = container.firstElementChild as HTMLElement;

    fireEvent.click(screen.getByRole("button", { name: "Fullscreen" }));

    expect(box.requestFullscreen).toHaveBeenCalled();
  });

  it("honors pre-muted lifted prefs on mount and restores the remembered volume on unmute", () => {
    const share: WatchedShare = { peerId: "bbbb", shareId: "s1", video: fakeTrack(), audio: fakeTrack("audio") };

    const { container } = render(
      <ShareTile
        share={share}
        name="bold-lynx"
        isVisitor={false}
        initialPrefs={{ isMuted: true, volume: 0.4, isStatsOpen: false }}
      />,
    );

    expect(videoOf(container).muted).toBe(true);
    expect(videoOf(container).volume).toBe(0);
    expect((screen.getByRole("slider") as HTMLInputElement).value).toBe("0");
    expect(screen.getByRole("button", { name: "Unmute" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Unmute" }));

    expect(videoOf(container).muted).toBe(false);
    expect(videoOf(container).volume).toBeCloseTo(gainFromVolume(0.4));
    expect((screen.getByRole("slider") as HTMLInputElement).value).toBe("0.4");
  });

  it("suppresses the stats panel and polling in strip variant while keeping isStatsOpen intact", async () => {
    const readStats = vi.fn().mockResolvedValue({ video: fakeStatsReport() });
    const share: WatchedShare = {
      peerId: "bbbb",
      shareId: "s1",
      video: fakeTrack(),
      readStats,
    };

    const { rerender } = render(
      <ShareTile
        share={share}
        name="bold-lynx"
        isVisitor={false}
        variant="strip"
        initialPrefs={{ isMuted: false, volume: 1, isStatsOpen: true }}
      />,
    );

    await act(async () => {});

    expect(readStats).not.toHaveBeenCalled();
    expect(screen.queryByText("1920 × 1080")).toBeNull();

    // Returning to the stage resumes polling and restores the panel.
    rerender(
      <ShareTile
        share={share}
        name="bold-lynx"
        isVisitor={false}
        variant="stage"
        initialPrefs={{ isMuted: false, volume: 1, isStatsOpen: true }}
      />,
    );

    await act(async () => {});

    expect(readStats).toHaveBeenCalledTimes(1);
    expect(screen.getByText("1920 × 1080")).toBeTruthy();
  });
});
