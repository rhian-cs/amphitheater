/**
 * The landing join row's whole brain (D2): one paste box that accepts
 * whatever a friend actually sends you — a bare room id, or a full
 * http(s) link. Same-origin links to /r/:id navigate; foreign links
 * are flagged (the notice + the desktop add-instance action consume
 * that); everything else is invalid. Pure on purpose: the origin is
 * injected, so tests need no DOM.
 */
import { isRoomId } from "@amphi/shared/rooms";

export type JoinInput =
  | { kind: "room"; roomId: string }
  | { kind: "foreign"; origin: string }
  | { kind: "invalid" };

/** `/r/<16-hex>` with an optional trailing slash — the share-link path. */
const ROOM_PATH = /^\/r\/([0-9a-f]{16})\/?$/;

export function parseJoinInput(input: string, ownOrigin: string): JoinInput {
  const text = input.trim();

  if (isRoomId(text)) return { kind: "room", roomId: text };

  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { kind: "invalid" };
  }

  // Room links travel as http(s); anything else isn't one.
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { kind: "invalid" };
  }

  if (url.origin === ownOrigin) {
    const roomPath = ROOM_PATH.exec(url.pathname);
    return roomPath
      ? { kind: "room", roomId: roomPath[1] }
      : { kind: "invalid" }; // a link to some OTHER page on this instance
  }

  return { kind: "foreign", origin: url.origin };
}
