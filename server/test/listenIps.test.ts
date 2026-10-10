import { describe, expect, it } from "vitest";
import { resolveListenIps } from "../src/media/listenIps.js";

describe("resolveListenIps", () => {
  it("neither set: dev-safe loopback default", () => {
    expect(resolveListenIps(undefined, undefined)).toEqual([{ ip: "127.0.0.1" }]);
    expect(resolveListenIps("", "")).toEqual([{ ip: "127.0.0.1" }]);
    // whitespace-only is empty too — .env files get padded
    expect(resolveListenIps(" , ", undefined)).toEqual([{ ip: "127.0.0.1" }]);
  });

  it("listen only: one entry per address, no announcement", () => {
    expect(resolveListenIps("0.0.0.0", undefined)).toEqual([{ ip: "0.0.0.0" }]);
    expect(resolveListenIps("0.0.0.0,::", undefined)).toEqual([
      { ip: "0.0.0.0" },
      { ip: "::" },
    ]);
  });

  it("announced only: bind wildcard derived per family", () => {
    expect(resolveListenIps(undefined, "203.0.113.10")).toEqual([
      { ip: "0.0.0.0", announcedIp: "203.0.113.10" },
    ]);
    expect(resolveListenIps(undefined, "203.0.113.10,2001:db8::1")).toEqual([
      { ip: "0.0.0.0", announcedIp: "203.0.113.10" },
      { ip: "::", announcedIp: "2001:db8::1" },
    ]);
  });

  it("both set, matching arity: one-to-one pairs (dual-stack)", () => {
    expect(
      resolveListenIps("0.0.0.0,::", "203.0.113.10,2001:db8::1"),
    ).toEqual([
      { ip: "0.0.0.0", announcedIp: "203.0.113.10" },
      { ip: "::", announcedIp: "2001:db8::1" },
    ]);
    // whitespace around segments is tolerated
    expect(resolveListenIps(" 0.0.0.0 , :: ", " 203.0.113.10 , 2001:db8::1 ")).toEqual([
      { ip: "0.0.0.0", announcedIp: "203.0.113.10" },
      { ip: "::", announcedIp: "2001:db8::1" },
    ]);
  });

  it("the v0.1.0 production footgun: single listen, dual announced fails at boot naming the fix", () => {
    expect(() =>
      resolveListenIps("0.0.0.0", "203.0.113.10,2001:db8::1"),
    ).toThrowError(/pair one-to-one.*0\.0\.0\.0, ::/);
  });

  it("length mismatch fails with the counts", () => {
    expect(() => resolveListenIps("0.0.0.0,::", "203.0.113.10")).toThrowError(
      /has 2 address\(es\).*has 1/,
    );
  });

  it("family mismatch within a pair fails naming both values", () => {
    expect(() =>
      resolveListenIps("0.0.0.0,::", "2001:db8::1,203.0.113.10"),
    ).toThrowError(/0\.0\.0\.0.*2001:db8::1.*families/s);
  });

  it("non-IP garbage fails naming the variable and the value", () => {
    expect(() => resolveListenIps(undefined, "not-an-ip")).toThrowError(
      /AMPHI_MEDIA_ANNOUNCED_IPS contains "not-an-ip"/,
    );
    expect(() => resolveListenIps("eth0", undefined)).toThrowError(
      /AMPHI_MEDIA_LISTEN_IPS contains "eth0"/,
    );
  });
});
