import { describe, expect, it } from "vitest";
import { resolveRtcPortRange } from "../src/media/rtcPorts.js";

describe("resolveRtcPortRange", () => {
  it("unset/empty: the firewall-friendly default 40000–40100", () => {
    expect(resolveRtcPortRange(undefined, undefined)).toEqual({
      rtcMinPort: 40000,
      rtcMaxPort: 40100,
    });
    expect(resolveRtcPortRange("", "  ")).toEqual({
      rtcMinPort: 40000,
      rtcMaxPort: 40100,
    });
  });

  it("explicit values pass through (widening a permissive firewall)", () => {
    expect(resolveRtcPortRange("40000", "49999")).toEqual({
      rtcMinPort: 40000,
      rtcMaxPort: 49999,
    });
  });

  it("non-numeric garbage fails naming the variable and the value", () => {
    expect(() => resolveRtcPortRange("lots", undefined)).toThrowError(
      /AMPHI_RTC_MIN_PORT is "lots"/,
    );
  });

  it("decimals and out-of-range ports fail", () => {
    expect(() => resolveRtcPortRange("40000.5", undefined)).toThrowError(
      /AMPHI_RTC_MIN_PORT/,
    );
    expect(() => resolveRtcPortRange(undefined, "80")).toThrowError(
      /AMPHI_RTC_MAX_PORT is "80"/,
    );
  });

  it("min above max fails with both values in the message", () => {
    expect(() => resolveRtcPortRange("41000", "40500")).toThrowError(
      /41000.*above.*40500/,
    );
  });

  it("min equal to max is legal (one port, one transport — admin's choice)", () => {
    expect(resolveRtcPortRange("41000", "41000")).toEqual({
      rtcMinPort: 41000,
      rtcMaxPort: 41000,
    });
  });
});
