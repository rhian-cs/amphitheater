import type { FastifyBaseLogger } from "fastify";
import { accountWireName } from "@amphi/shared/names";
import {
  parseClientMessage,
  PROTOCOL_VERSION,
  type JoinMessage,
  type PeerView,
} from "@amphi/shared/protocol";
import { WebSocket } from "ws";
import type { Media } from "../media/index.js";
import type { AddPeerResult, RoomPeer, RoomRegistry } from "../rooms.js";
import { broadcastFrame, rejectConnection, sendFrame } from "../wire.js";

/**
 * The join handshake (audit L3 included), split out of roomWs: the
 * first frame must be a valid, current-version join; credentials on
 * it (or on the upgrade) upgrade the join to an account join with a
 * SERVER-STAMPED name; the arrival is announced. Each step is one
 * small function so the flow reads top to bottom.
 */

/** Membership granted by a completed join; null until then. The
 * connection owns one, the frame handlers consume it. `isVisitor`
 * decides whether this peer may rename — accounts wear their
 * server-stamped name, full stop. */
export type Session = { peerId: string; isVisitor: boolean };

/** The account side of a resolved join: whatever the session says
 * the user is. Structural on purpose — session.ts builds the real
 * one from better-auth, tests inject fakes. */
export type JoinIdentity = { name: string; username: string };

/** Resolves join credentials to the account they belong to, or null. */
export type ResolveJoinIdentity = (headers: {
  authorization?: string;
  cookie?: string;
}) => Promise<JoinIdentity | null>;

export type JoinDeps = {
  socket: WebSocket;
  rooms: RoomRegistry;
  media: Media;
  roomId: string;
  /** The upgrade request's Cookie header: browsers ride their
   * session cookie up the ws handshake — the desktop has no cookies
   * and carries the bearer token in the join frame instead. */
  cookie: string | undefined;
  resolveJoinIdentity: ResolveJoinIdentity;
  log: FastifyBaseLogger;
  /** The first frame off the socket. */
  data: Buffer;
};

/** What the new peer will be called, and whether it wears the badge. */
type JoinName = { displayName: string; isVisitor: boolean };

/**
 * The first frame must be a valid, current-version join. A resolved
 * credential upgrades it to an account join: the name is stamped from
 * the session — whatever the client asked to be called — and the peer
 * renders unbadged. No credential, or one that no longer resolves
 * (stale sign-in), joins as a visitor: the room id is the capability,
 * the credential is only an upgrade offer.
 */
export async function completeJoinHandshake(
  deps: JoinDeps,
): Promise<Session | null> {
  const message = parseClientMessage(deps.data.toString());

  // Null or not-a-join: both just "no handshake for you".
  if (message?.type !== "join") {
    rejectConnection(deps.socket, "invalid-message");

    return null;
  }

  if (message.protocolVersion !== PROTOCOL_VERSION) {
    rejectConnection(deps.socket, "protocol-mismatch");

    return null;
  }

  // The resume road first (task 11): a join carrying a token that
  // matches a DETACHED peer of this room re-attaches it. Unknown or
  // stale → fresh join below, exactly like no token at all.
  if (message.resumeToken !== undefined) {
    const resumed = tryResume(deps, message.resumeToken);

    if (resumed !== null) return resumed;
  }

  const name = await resolveJoinName(message, deps);

  // The socket may have closed while credentials resolved; a
  // registered-but-silent peer would leak until the reaper notices.
  if (deps.socket.readyState !== WebSocket.OPEN) return null;

  const joined = deps.rooms.addPeer(
    deps.roomId,
    deps.socket,
    name.displayName,
    name.isVisitor,
  );

  if (!joined.ok) {
    rejectConnection(deps.socket, "room-full");

    return null;
  }

  announceJoin(deps, joined);

  return { peerId: joined.peer.id, isVisitor: joined.peer.isVisitor };
}

/**
 * The resume road (task 11): a join carrying a token that matches a
 * DETACHED peer of this room re-attaches it — same peerId, name,
 * badge, and media; the client rebuilds its watch state from the
 * welcome snapshots. Credentials and display name on the frame are
 * ignored on purpose: a resume is a re-attach of the seat the token
 * owns, not a new identity negotiation. Unknown token (or the seat
 * already re-attached) → null, and the caller joins fresh.
 */
function tryResume(
  deps: Pick<JoinDeps, "socket" | "rooms" | "media" | "roomId" | "log">,
  resumeToken: string,
): Session | null {
  const resumable = deps.rooms.findResumable(deps.roomId, resumeToken);

  if (!resumable) return null;

  if (deps.socket.readyState !== WebSocket.OPEN) return null;

  const peer = deps.rooms.reattach(deps.roomId, resumable.id, deps.socket);

  if (!peer) return null; // lost the seat to a race — join fresh

  sendFrame(deps.socket, {
    type: "welcome",
    protocolVersion: PROTOCOL_VERSION,
    you: peerView(peer, true),
    peers: deps.rooms
      .listPeers(deps.roomId)
      .filter((other) => other.id !== peer.id)
      .map((other) => peerView(other, other.socket !== null)),
    // The returning client rebuilds its watches from scratch — the
    // dead recv transport's consumers are gone client-side.
    producers: deps.media.listProducers(deps.roomId),
    resumeToken: peer.resumeToken,
  });

  broadcastFrame(
    deps.rooms,
    deps.roomId,
    { type: "peer-reconnected", peerId: peer.id },
    peer.id,
  );

  deps.log.info(
    { roomId: deps.roomId, peerId: peer.id, displayName: peer.displayName },
    "peer resumed",
  );

  return { peerId: peer.id, isVisitor: peer.isVisitor };
}

/**
 * Two roads to an account join (audit L3): the desktop's bearer token
 * in the join frame, or the browser's session cookie on the upgrade
 * itself. Null = no credential offered = visitor.
 */
export function identityHeadersFor(
  message: Pick<JoinMessage, "token">,
  cookie: string | undefined,
): { authorization: string } | { cookie: string } | null {
  if (message.token !== undefined) {
    return { authorization: `Bearer ${message.token}` };
  }

  if (cookie !== undefined) return { cookie };

  return null;
}

/**
 * Resolves what the joiner will be called. An identity resolves → the
 * account's wire name, badge-less (the client-sent name is ignored).
 * No credential, or one that no longer resolves → visitor under the
 * client-sent name (already wire-validated by the parser).
 */
export async function resolveJoinName(
  message: Pick<JoinMessage, "token" | "displayName">,
  deps: Pick<JoinDeps, "roomId" | "cookie" | "resolveJoinIdentity" | "log">,
): Promise<JoinName> {
  const headers = identityHeadersFor(message, deps.cookie);

  if (headers === null) return { displayName: message.displayName, isVisitor: true };

  const identity = await deps.resolveJoinIdentity(headers);

  if (identity === null) {
    deps.log.info(
      { roomId: deps.roomId },
      "ws join: credentials did not resolve — joining as visitor",
    );

    return { displayName: message.displayName, isVisitor: true };
  }

  // Neither name fits the wire rules (a >32-char username and an
  // email-shaped display name): the client-sent guest identity stands,
  // but the join is still an account join (verified person, unbadged).
  const stamped = accountWireName(identity.name, identity.username);

  return {
    displayName: stamped ?? message.displayName,
    isVisitor: false,
  };
}

/** Registers the arrival: the welcome (self + snapshot), the
 * room-wide announce, the log line. */
function announceJoin(
  deps: JoinDeps,
  joined: Extract<AddPeerResult, { ok: true }>,
): void {
  sendFrame(deps.socket, {
    type: "welcome",
    protocolVersion: PROTOCOL_VERSION,
    you: peerView(joined.peer, true),
    peers: deps.rooms
      .listPeers(deps.roomId)
      .filter((peer) => peer.id !== joined.peer.id)
      .map((peer) => peerView(peer, peer.socket !== null)),
    // Late-join catch-up: the shares already live in the room.
    producers: deps.media.listProducers(deps.roomId),
    resumeToken: joined.peer.resumeToken,
  });

  broadcastFrame(
    deps.rooms,
    deps.roomId,
    { type: "peer-joined", peer: peerView(joined.peer, true) },
    joined.peer.id,
  );

  deps.log.info(
    {
      roomId: deps.roomId,
      peerId: joined.peer.id,
      displayName: joined.peer.displayName,
      isVisitor: joined.peer.isVisitor,
      peerCount: joined.peerCount,
    },
    "peer joined",
  );
}

/** The wire shape of a room peer — one definition, three uses.
 * `connected` is the caller's fact to state: welcome snapshots say
 * what the roster currently holds (a detached grace-window peer is
 * `connected: false`), while peer-joined fan-out — a live arrival —
 * is always true. */
function peerView(
  peer: Pick<RoomPeer, "id" | "displayName" | "isVisitor">,
  connected: boolean,
): PeerView {
  return {
    id: peer.id,
    displayName: peer.displayName,
    isVisitor: peer.isVisitor,
    connected,
  };
}
