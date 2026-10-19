import { describe, expect, it } from "vitest";
import {
  parseClientMessage,
  parseLeaveReceipt,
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
