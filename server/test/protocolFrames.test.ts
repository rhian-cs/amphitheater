import { describe, expect, it } from "vitest";
import {
  isValidChatText,
  MAX_CHAT_LENGTH,
  isMediaErrorCode,
  MAX_SHARES_PER_PEER,
  parseClientMessage,
  parseLeaveReceipt,
  parseServerMessage,
  PROTOCOL_VERSION,
} from "@amphi/shared/protocol";

/**
 * ROOM2 (task 11): unit pins for the v5 client-frame parser additions.
 * The behavioral lives in ws.test.ts through real sockets; these pin
 * the parser edge cases that a socket flow would need contortions to
 * reach — chiefly that `ping` needs no fields and `resumeToken`
 * follows the same presence rule as `token`.
 */
describe("parseClientMessage: produce fps target", () => {
  it("round-trips the optional declaration", () => {
    expect(
      parseClientMessage(
        '{"type":"produce","transportId":"t1","kind":"video","rtpParameters":{},"targetFps":60}',
      ),
    ).toEqual({
      type: "produce",
      transportId: "t1",
      kind: "video",
      rtpParameters: {},
      targetFps: 60,
    });

    // Absent target is still a good frame: audio declares none.
    expect(
      parseClientMessage(
        '{"type":"produce","transportId":"t1","kind":"audio","rtpParameters":{}}',
      ),
    ).toEqual({
      type: "produce",
      transportId: "t1",
      kind: "audio",
      rtpParameters: {},
    });
  });

  it("rejects a target that is not a positive number", () => {
    expect(
      parseClientMessage(
        '{"type":"produce","transportId":"t1","kind":"video","rtpParameters":{},"targetFps":"60"}',
      ),
    ).toBeNull();
    expect(
      parseClientMessage(
        '{"type":"produce","transportId":"t1","kind":"video","rtpParameters":{},"targetFps":-30}',
      ),
    ).toBeNull();
  });
});

describe("parseClientMessage: v5 additions", () => {
  it("parses a bare ping", () => {
    expect(parseClientMessage('{"type":"ping"}')).toEqual({ type: "ping" });
  });

  it("ignores unknown fields on a ping (parsers check what they know)", () => {
    // Same tolerance every frame gets: extra keys are not malformed,
    // they are forward compatibility.
    expect(parseClientMessage('{"type":"ping","extra":1}')).toEqual({
      type: "ping",
    });
  });

  it("round-trips a join with a resume token", () => {
    const frame = JSON.stringify({
      type: "join",
      protocolVersion: PROTOCOL_VERSION,
      displayName: "amber-otter",
      resumeToken: "opaque-1",
    });

    expect(parseClientMessage(frame)).toEqual({
      type: "join",
      protocolVersion: PROTOCOL_VERSION,
      displayName: "amber-otter",
      resumeToken: "opaque-1",
    });
  });

  it("omits an absent resume token instead of materializing undefined", () => {
    const frame = JSON.stringify({
      type: "join",
      protocolVersion: PROTOCOL_VERSION,
      displayName: "amber-otter",
    });

    const parsed = parseClientMessage(frame);

    expect(parsed).toEqual({
      type: "join",
      protocolVersion: PROTOCOL_VERSION,
      displayName: "amber-otter",
    });
    expect(parsed).not.toHaveProperty("resumeToken");
  });

  it("rejects a non-string resume token", () => {
    const frame = JSON.stringify({
      type: "join",
      protocolVersion: PROTOCOL_VERSION,
      displayName: "amber-otter",
      resumeToken: 7,
    });

    expect(parseClientMessage(frame)).toBeNull();
  });
});

describe("parseLeaveReceipt (ROOM4b)", () => {
  it("parses the beacon's one-field body", () => {
    expect(parseLeaveReceipt({ resumeToken: "opaque-1" })).toEqual({
      resumeToken: "opaque-1",
    });
  });

  it("misses on absence, wrong shape, and wrong type — never throws", () => {
    expect(parseLeaveReceipt(undefined)).toBeNull();
    expect(parseLeaveReceipt(null)).toBeNull();
    expect(parseLeaveReceipt({})).toBeNull();
    expect(parseLeaveReceipt({ resumeToken: 7 })).toBeNull();
    expect(parseLeaveReceipt("opaque-1")).toBeNull();
  });

  it("ignores unknown fields like every other wire shape", () => {
    expect(parseLeaveReceipt({ resumeToken: "opaque-1", extra: true })).toEqual(
      { resumeToken: "opaque-1" },
    );
  });
});

/**
 * CHAT1 (task 13): pins for the v6 chat frames. The relay's behavior
 * lives in ws.test.ts through real sockets; these pin the text rule at
 * its edges — length, padding, control characters — and the
 * `chat-sent` shape the client parser accepts.
 */
describe("parseClientMessage: chat (task 13)", () => {
  it("round-trips a plain message and ignores unknown fields", () => {
    expect(parseClientMessage('{"type":"chat","text":"hello"}')).toEqual({
      type: "chat",
      text: "hello",
    });

    expect(
      parseClientMessage('{"type":"chat","text":"hello","extra":1}'),
    ).toEqual({ type: "chat", text: "hello" });
  });

  it("keeps line breaks — Shift+Enter is part of the message", () => {
    const text = "first line\nsecond line";

    expect(parseClientMessage(JSON.stringify({ type: "chat", text }))).toEqual({
      type: "chat",
      text,
    });
  });

  it("accepts exactly MAX_CHAT_LENGTH and refuses one unit more", () => {
    const full = "a".repeat(MAX_CHAT_LENGTH);
    const frame = (text: string) => JSON.stringify({ type: "chat", text });

    expect(parseClientMessage(frame(full))).toEqual({
      type: "chat",
      text: full,
    });
    expect(parseClientMessage(frame(`${full}a`))).toBeNull();
  });

  it("refuses blank, padded, and control-character text", () => {
    const refused = [
      "",
      "   ",
      "\n",
      " padded",
      "padded ",
      "tab\there",
      "cr\rhere",
      "nul\u0000here",
      "del\u007fhere",
    ];

    for (const text of refused) {
      expect(
        parseClientMessage(JSON.stringify({ type: "chat", text })),
      ).toBeNull();
    }
  });

  it("refuses a missing or non-string text", () => {
    expect(parseClientMessage('{"type":"chat"}')).toBeNull();
    expect(parseClientMessage('{"type":"chat","text":7}')).toBeNull();
  });
});

describe("isValidChatText (task 13)", () => {
  it("counts UTF-16 units, the unit a textarea's maxLength counts", () => {
    // One emoji is two units: 250 of them fill the budget exactly.
    expect(isValidChatText("😀".repeat(250))).toBe(true);
    expect(isValidChatText("😀".repeat(251))).toBe(false);
  });

  it("allows a newline inside, never as padding", () => {
    expect(isValidChatText("a\nb")).toBe(true);
    expect(isValidChatText("a\n")).toBe(false);
    expect(isValidChatText("\na")).toBe(false);
  });
});

describe("parseServerMessage: chat-sent (task 13)", () => {
  const frame = {
    type: "chat-sent",
    peerId: "0123456789abcdef",
    displayName: "amber-otter",
    isVisitor: true,
    text: "hello",
    sentAt: 1_000,
  };

  it("round-trips the relayed shape", () => {
    expect(parseServerMessage(JSON.stringify(frame))).toEqual(frame);
  });

  it("refuses a bad name, bad text, a missing visitor flag, or a bad time", () => {
    const bad = [
      { ...frame, displayName: "" },
      { ...frame, text: "" },
      { ...frame, text: " padded" },
      { ...frame, isVisitor: undefined },
      { ...frame, sentAt: "1000" },
      { ...frame, sentAt: null },
    ];

    for (const variant of bad) {
      expect(parseServerMessage(JSON.stringify(variant))).toBeNull();
    }
  });
});

/**
 * v7 (multi-share): a send transport is created FOR a share, and the
 * share rides every producer view so viewers group tiles per stream.
 * The parser pins are the whole contract: a shareless send must never
 * arrive as a silently shareless transport, and the id is bounded
 * (client-chosen, fanned out to every peer).
 */
describe("v7: share ids on the wire", () => {
  const YOU = {
    id: "aaaa",
    displayName: "amber-otter",
    isVisitor: true,
    connected: true,
  };

  it("round-trips a send with its share id, and a bare recv", () => {
    const send = {
      type: "create-transport",
      direction: "send",
      shareId: "3f2a9c1e-uuid_like-1",
    };

    expect(parseClientMessage(JSON.stringify(send))).toEqual(send);
    expect(
      parseClientMessage('{"type":"create-transport","direction":"recv"}'),
    ).toEqual({ type: "create-transport", direction: "recv" });
  });

  it("rejects a shareless send, a share on a recv, and off-pattern ids", () => {
    const malformed = [
      { type: "create-transport", direction: "send" },
      { type: "create-transport", direction: "send", shareId: "" },
      { type: "create-transport", direction: "send", shareId: 7 },
      { type: "create-transport", direction: "send", shareId: "has spaces" },
      { type: "create-transport", direction: "send", shareId: "x".repeat(65) },
      { type: "create-transport", direction: "recv", shareId: "s1" },
    ];

    for (const frame of malformed) {
      expect(parseClientMessage(JSON.stringify(frame))).toBeNull();
    }
  });

  it("carries the share on new-producer and the welcome snapshot — and rejects without it", () => {
    const announced = {
      type: "new-producer",
      producerId: "p1",
      peerId: "bbbb",
      shareId: "s1",
      kind: "video",
      targetFps: 60,
    };

    expect(parseServerMessage(JSON.stringify(announced))).toEqual(announced);

    const { shareId: _dropped, ...shareless } = announced;

    expect(parseServerMessage(JSON.stringify(shareless))).toBeNull();

    const track = {
      peerId: "bbbb",
      shareId: "s1",
      producerId: "p1",
      kind: "video",
    };
    const welcome = {
      type: "welcome",
      protocolVersion: PROTOCOL_VERSION,
      you: YOU,
      peers: [],
      producers: [track],
    };

    expect(parseServerMessage(JSON.stringify(welcome))).toEqual(welcome);
    expect(
      parseServerMessage(
        JSON.stringify({
          ...welcome,
          producers: [{ peerId: "bbbb", producerId: "p1", kind: "video" }],
        }),
      ),
    ).toBeNull();
  });

  it("answers the share cap with its own request-scoped code", () => {
    const error = parseServerMessage(
      '{"type":"error","code":"share-limit-reached"}',
    );

    expect(error).toEqual({ type: "error", code: "share-limit-reached" });
    expect(isMediaErrorCode("share-limit-reached")).toBe(true);
    expect(MAX_SHARES_PER_PEER).toBe(5);
  });
});
