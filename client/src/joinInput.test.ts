import { describe, expect, it } from "vitest";
import { parseJoinInput } from "./joinInput";

const OWN = "https://my-instance.duckdns.org:5555";

describe("parseJoinInput (D2 join row)", () => {
  it("takes a bare 16-hex room id", () => {
    expect(parseJoinInput("10e6a10755beb5a3", OWN)).toEqual({
      kind: "room",
      roomId: "10e6a10755beb5a3",
    });
  });

  it("trims surrounding whitespace", () => {
    expect(parseJoinInput("  10e6a10755beb5a3\n", OWN)).toEqual({
      kind: "room",
      roomId: "10e6a10755beb5a3",
    });
  });

  it("takes a full same-origin room link (query, hash, trailing slash and all)", () => {
    expect(
      parseJoinInput(
        "https://my-instance.duckdns.org:5555/r/10e6a10755beb5a3/?from=chat#join",
        OWN,
      ),
    ).toEqual({ kind: "room", roomId: "10e6a10755beb5a3" });
  });

  it("normalizes default ports away on the link side", () => {
    // URL drops an explicit :443 — a friend's canonical no-port link and
    // an explicitly-ported one are the same origin.
    expect(
      parseJoinInput("https://amphi.example:443/r/10e6a10755beb5a3", "https://amphi.example"),
    ).toEqual({
      kind: "room",
      roomId: "10e6a10755beb5a3",
    });
  });

  it("flags foreign-origin links — even room-shaped ones", () => {
    expect(
      parseJoinInput("http://elsewhere.example:3000/r/10e6a10755beb5a3", OWN),
    ).toEqual({ kind: "foreign", origin: "http://elsewhere.example:3000" });
  });

  it("flags any foreign http(s) link, not just room paths", () => {
    expect(parseJoinInput("https://elsewhere.example/", OWN)).toEqual({
      kind: "foreign",
      origin: "https://elsewhere.example",
    });
  });

  it("rejects same-origin links that are not room pages", () => {
    expect(parseJoinInput(`${OWN}/settings`, OWN)).toEqual({ kind: "invalid" });
  });

  it("rejects garbage, partial ids and uppercase hex", () => {
    expect(parseJoinInput("", OWN)).toEqual({ kind: "invalid" });
    expect(parseJoinInput("hello world", OWN)).toEqual({ kind: "invalid" });
    expect(parseJoinInput("10E6A10755BEB5A3", OWN)).toEqual({ kind: "invalid" });
    expect(parseJoinInput("10e6a10755beb5a", OWN)).toEqual({ kind: "invalid" }); // 15 chars
  });

  it("rejects non-http(s) schemes and scheme-less hosts", () => {
    expect(parseJoinInput("ftp://elsewhere.example/r/10e6a10755beb5a3", OWN)).toEqual({
      kind: "invalid",
    });
    expect(parseJoinInput("elsewhere.example/r/10e6a10755beb5a3", OWN)).toEqual({
      kind: "invalid",
    });
  });
});
