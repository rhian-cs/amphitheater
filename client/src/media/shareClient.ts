import { Device } from "mediasoup-client";
import type {
  MediaKind,
  RoomErrorCode,
  ServerMessage,
} from "@amphi/shared/protocol";
import type { MediaClientMessage, MediaRequestMessage } from "../roomSocket";
import type {
  AppAudioBridge,
  DesktopAudioSelection,
} from "@amphi/shared/appaudio";
import { createAppAudioTrack } from "./appAudio";
import {
  DEFAULT_SHARE_PROFILE_ID,
  SHARE_PROFILES,
  type ShareProfile,
} from "./shareProfile";

/**
 * Sharer-side media orchestration (task 4b): getDisplayMedia in,
 * mediasoup-client send transport + producers out, frames via the
 * room socket's media request plumbing. The only audio this module
 * ever carries is screen/tab audio from the capture — getUserMedia
 * for a microphone does not appear here and never will. Since WC2 a
 * camera stream may arrive through `deps.capture` — the pre-share
 * dialog's preview, already held (`useCameraPreview.take()`); it is
 * video-only by construction (`cameraCapture` asks `audio: false`),
 * so the rule holds for it too, and nothing else changes: the same
 * publish, the same stop owning the tracks.
 */

/**
 * Why a share failed: a request-scoped media code, the socket dying
 * mid-handshake, or the capture itself failing. `capture-cancelled` is
 * the odd one out — it means the user backed out of the picker, so
 * callers treat it as "never happened", not as an error.
 */
export type ShareErrorCode =
  RoomErrorCode | "connection-lost" | "capture-failed" | "capture-cancelled";

export class ShareError extends Error {
  readonly code: ShareErrorCode;

  constructor(code: ShareErrorCode) {
    super(`screen share failed: ${code}`);
    this.code = code;
  }
}

/** The mediasoup-client surface this module touches — fakes implement it in tests. */
export type SendTransportLike = {
  on(
    event: "connect",
    listener: (
      args: { dtlsParameters: object },
      callback: () => void,
      errback: (error: Error) => void,
    ) => void,
  ): void;
  on(
    event: "produce",
    listener: (
      args: { kind: string; rtpParameters: object },
      callback: (args: { id: string }) => void,
      errback: (error: Error) => void,
    ) => void,
  ): void;
  produce(options: {
    track: MediaStreamTrack;
    /** Send-side cap (video only) — see ShareProfile.maxBitrate. */
    encodings?: { maxBitrate: number }[];
    /** Always false from here: producer close must not end the
     * capture (see publishTracks). */
    stopTracks?: boolean;
  }): Promise<{ id: string; close(): void }>;
  close(): void;
};

export type DeviceLike = {
  load(options: { routerRtpCapabilities: object }): Promise<void>;
  createSendTransport(options: {
    id: string;
    iceParameters: object;
    iceCandidates: object[];
    dtlsParameters: object;
  }): SendTransportLike;
};

/** How the share flow talks to the room socket. */
export type ShareTransport = {
  request: (message: MediaRequestMessage) => Promise<ServerMessage>;
  send: (message: MediaClientMessage) => void;
};

/** v7: a fresh share id — opaque on the wire; `isShareId` (shared)
 * is the pattern both parsers pin. A secure-context API, like the
 * capture that precedes it. */
function mintShareId(): string {
  return crypto.randomUUID();
}

export type ScreenShare = {
  /** This stream's id on the wire (v7): minted at start, kept across a
   * republish — viewers' tiles key on it, so a restart re-publishes
   * under the SAME id and nothing blinks. */
  shareId: string;
  /** The captured stream — the sharer previews it locally (no self-consume). */
  stream: MediaStream;
  /** Full stop: tracks, producers, transport. Idempotent. */
  stop: () => void;
  /** Fires once when the share ends — stop() or the browser's stop bar. */
  onEnded: (listener: () => void) => void;
  /** ROOM6: re-publish the SAME (still-live) capture under a fresh
   * server identity. A restart is a fresh join — new peer id, new
   * transports — and the streamer's capture track outlives the
   * process that died. The old producers tear down best-effort
   * (their stop-produce frames may land on the new server, where
   * unknown ids are an idempotent no-op); failure stops the share
   * and rejects with a ShareError for the caller to land. */
  republish: (transport: ShareTransport) => Promise<void>;
};

export function toShareError(err: unknown): ShareError {
  if (err instanceof ShareError) return err;
  if (typeof err === "string") return new ShareError(err as ShareErrorCode);

  // A mediasoup-client rejection or a bug — same honest generic copy.
  console.error("unexpected share failure", err);

  return new ShareError("media-failed");
}

export type StartScreenShare = typeof startScreenShare;

/**
 * The default capture: screen video at the profile plus whatever
 * tab/system audio the picker offers. Per-app audio never rides
 * this path — it arrives via the AppAudioBridge feeder — but the
 * browser's screen audio does, so audio is requested always.
 */
export function defaultCapture(
  profile: ShareProfile,
): () => Promise<MediaStream> {
  return () =>
    navigator.mediaDevices?.getDisplayMedia
      ? navigator.mediaDevices.getDisplayMedia({
          video: profile.capture,
          audio: true,
        })
      : Promise.reject(
          new DOMException("getDisplayMedia unavailable", "NotFoundError"),
        );
}

/**
 * Captures the screen and produces every track (screen video, plus
 * tab/system audio if the picker included it — or a per-app audio
 * track from the 5c feeder when a choice is active) on one send
 * transport. On any failure everything captured is torn back down and
 * a ShareError with a copy-ready code is thrown.
 */
export async function startScreenShare(
  transport: ShareTransport,
  profile: ShareProfile = SHARE_PROFILES[DEFAULT_SHARE_PROFILE_ID],
  deps: {
    /** Screen + screen-audio capture — injectable so tests never touch real capture. */
    capture?: () => Promise<MediaStream>;
    createDevice?: () => DeviceLike;
    /** The per-app audio choice (5c; a connected Audio Layer). */
    audio?: DesktopAudioSelection;
    /** The bridge the choice came from. The feeder needs it to
     * tap; a selection without a bridge (the layer dropped between
     * picking and Share) is a wiring bug — warn and go video-only,
     * never a dead share. */
    bridge?: AppAudioBridge;
    /** Builds the feeder track — injectable so tests never touch the bridge. */
    attachAudio?: () => Promise<{
      track: MediaStreamTrack;
      dispose(): void;
    } | null>;
  } = {},
): Promise<ScreenShare> {
  // Screen share with audio: video at the chosen profile + whatever
  // screen/tab audio the user picks. NEVER a microphone. A missing
  // mediaDevices (headless Chromium, insecure context) is a real
  // failure — the user clicked Share and deserves feedback, not
  // silence.
  const capture = deps.capture ?? defaultCapture(profile);
  // Annotated so the default's real Device narrows to the structural
  // subset this module relies on.
  const createDevice: () => DeviceLike =
    deps.createDevice ?? (() => new Device());
  // The per-app feeder (5c): default builds from the audio choice
  // plus the bridge it came from — a feeder failure is its own null
  // (logged there), never a dead share. A choice with no bridge
  // behind it (the layer dropped mid-dialog) is loud and video-only.
  // `audio: {mode: "none"}` attaches nothing.
  const attachAudio =
    deps.attachAudio ??
    (deps.audio && deps.bridge
      ? () => createAppAudioTrack(deps.audio!, { bridge: deps.bridge! })
      : deps.audio
        ? () => {
            console.warn(
              "[app-audio] selection without a bridge — sharing video-only",
            );
            return null;
          }
        : null);

  let stream: MediaStream;

  try {
    stream = await capture();
  } catch (err) {
    // NotAllowedError is what browsers throw when the user dismisses
    // the picker (Cancel/Escape) — a change of mind, not a failure.
    // Everything else (no source available, unsupported context)
    // stays a real capture failure.
    if (err instanceof DOMException && err.name === "NotAllowedError") {
      throw new ShareError("capture-cancelled");
    }

    throw new ShareError("capture-failed");
  }

  let audioDispose: (() => void) | undefined;

  // Attached after capture so a dismissed portal picker never starts
  // a feeder; the track joins the stream, so produce/stop carry it.
  const audio = attachAudio ? await attachAudio() : null;
  if (audio) {
    audioDispose = audio.dispose;
    stream.addTrack(audio.track);
  }

  const shareId = mintShareId();

  try {
    return finishShare(
      transport,
      stream,
      shareId,
      await publishTracks(transport, stream, profile, createDevice, shareId),
      {
        profile,
        createDevice,
        disposeAudio: audioDispose,
      },
    );
  } catch (err) {
    audioDispose?.();
    for (const track of stream.getTracks()) {
      track.stop();
    }

    throw toShareError(err);
  }
}

/** The mediasoup plumbing a live share currently holds — swapped
 * whole by republish (one server identity at a time). */
type LivePublish = {
  sendTransport: SendTransportLike;
  producers: { id: string; close(): void }[];
};

/** The whole publish pipeline minus the capture: caps → device →
 * send transport → one producer per track. Shared by the initial
 * publish and ROOM6's post-restart republish (same stream, new
 * server identity). Transport/producers that fail mid-flight close
 * before the error escapes, exactly like the original inline flow.
 * The send transport is created FOR the share (v7): its id rides the
 * request, and the server ties the producers to it. */
async function publishTracks(
  transport: ShareTransport,
  stream: MediaStream,
  profile: ShareProfile,
  createDevice: () => DeviceLike,
  shareId: string,
): Promise<LivePublish> {
  const capsReply = await transport.request({
    type: "get-router-capabilities",
  });
  if (capsReply.type !== "router-capabilities")
    throw new Error("unexpected reply");

  const device = createDevice();
  await device.load({ routerRtpCapabilities: capsReply.rtpCapabilities });

  const created = await transport.request({
    type: "create-transport",
    direction: "send",
    shareId,
  });
  if (created.type !== "transport-created") throw new Error("unexpected reply");

  const sendTransport = device.createSendTransport({
    id: created.transportId,
    iceParameters: created.iceParameters,
    iceCandidates: created.iceCandidates,
    dtlsParameters: created.dtlsParameters,
  });

  // A failure past this point owns the transport it built — close
  // it before the error escapes (the caller stops the tracks).
  try {
    return await produceOver(
      sendTransport,
      transport,
      stream,
      profile,
      created.transportId,
    );
  } catch (err) {
    sendTransport.close();

    throw err;
  }
}

/** Everything downstream of the send transport: the mediasoup-client
 * event bridges and one producer per track. */
async function produceOver(
  sendTransport: SendTransportLike,
  transport: ShareTransport,
  stream: MediaStream,
  profile: ShareProfile,
  transportId: string,
): Promise<LivePublish> {
  // mediasoup-client fires these during transport.produce(); the
  // awaits inside keep the one-outstanding-request contract intact.
  sendTransport.on("connect", ({ dtlsParameters }, callback, errback) => {
    transport
      .request({
        type: "connect-transport",
        transportId,
        dtlsParameters,
      })
      .then(() => callback())
      .catch((err: unknown) => errback(toShareError(err)));
  });

  sendTransport.on("produce", ({ kind, rtpParameters }, callback, errback) => {
    transport
      .request({
        type: "produce",
        transportId,
        kind: kind as MediaKind,
        rtpParameters,
        // The profile's fps ideal rides along as viewer-facing
        // metadata (the stats panel's "current / target") — nothing
        // on the wire enforces it.
        ...(kind === "video"
          ? { targetFps: profile.capture.frameRate.ideal }
          : {}),
      })
      .then((reply) => {
        if (reply.type !== "produced") throw new Error("unexpected reply");

        callback({ id: reply.producerId });
      })
      .catch((err: unknown) => errback(toShareError(err)));
  });

  const producers: { id: string; close(): void }[] = [];

  try {
    for (const track of stream.getTracks()) {
      // The bitrate cap is a video concern — audio (Opus) rides at
      // its codec's natural rate.
      producers.push(
        await sendTransport.produce({
          track,
          // The share owns its tracks, not the producers: closing a
          // producer (republish retirement, teardown) must never end
          // the capture itself — mediasoup-client stops tracks on
          // producer close unless told not to (found when ROOM6's
          // republish retired the old producers and then failed with
          // InvalidStateError: track ended).
          stopTracks: false,
          ...(track.kind === "video"
            ? { encodings: [{ maxBitrate: profile.maxBitrate }] }
            : {}),
        }),
      );
    }
  } catch (err) {
    // Half-published is not published: retire the producers that did
    // land so the server drops the share state (the last stop-produce
    // frees the send transport) — a failed start must not leave the
    // next one answering already-shared.
    for (const producer of producers) {
      transport.send({ type: "stop-produce", producerId: producer.id });
      producer.close();
    }

    throw err;
  }

  return { sendTransport, producers };
}

function finishShare(
  transport: ShareTransport,
  stream: MediaStream,
  shareId: string,
  initial: LivePublish,
  opts: {
    profile: ShareProfile;
    createDevice: () => DeviceLike;
    disposeAudio?: () => void;
  },
): ScreenShare {
  let stopped = false;
  const endedListeners: Array<() => void> = [];

  // The server identity this share is currently published under —
  // swapped whole by republish; stop() always tears down the
  // CURRENT one.
  let live: LivePublish = initial;

  function stop(): void {
    if (stopped) return;
    stopped = true;

    // The feeder goes first: stop tapping before the world notices.
    opts.disposeAudio?.();

    for (const track of stream.getTracks()) {
      track.removeEventListener("ended", onTrackEnded);
      track.stop();
    }

    // The server tears the consumers down room-wide on stop-produce.
    for (const producer of live.producers) {
      transport.send({ type: "stop-produce", producerId: producer.id });
      producer.close();
    }

    live.sendTransport.close();

    for (const listener of endedListeners) listener();
  }

  // The browser's own "Stop sharing" bar ends tracks without asking
  // us — any track ending ends the whole share (it is one capture).
  function onTrackEnded(): void {
    stop();
  }

  for (const track of stream.getTracks()) {
    track.addEventListener("ended", onTrackEnded);
  }

  return {
    shareId,
    stream,
    stop,
    onEnded: (listener) => {
      endedListeners.push(listener);
    },
    republish: async (nextTransport) => {
      if (stopped) return; // a dead share cannot be re-published

      // Tear the OLD identity down first (best-effort: its
      // stop-produce frames may reach the new server, where the
      // unknown ids are an idempotent no-op).
      for (const producer of live.producers) {
        nextTransport.send({
          type: "stop-produce",
          producerId: producer.id,
        });
        producer.close();
      }

      live.sendTransport.close();

      try {
        live = await publishTracks(
          nextTransport,
          stream,
          opts.profile,
          opts.createDevice,
          shareId,
        );
      } catch (err) {
        // Half-published is not published: stop the capture so no
        // ghost preview outlives the failure, then rethrow — the
        // caller lands the failed state.
        stop();

        throw toShareError(err);
      }
    },
  };
}
