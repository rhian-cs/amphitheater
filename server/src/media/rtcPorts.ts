/**
 * The RTC UDP port range from the environment.
 *
 * Defaults to 40000–40100: a ~100-port window is what cloud firewall
 * rules commonly allow for WebRTC, and at ~2 ports per peer (one send
 * + one recv transport) it budgets ~50 concurrent peers — homelab
 * scale. Widen freely when the firewall allows more. Incoherent
 * values crash HERE, at boot, with the fix named — never at
 * first-share worker spawn.
 *
 * Pure so every rule is unit-testable without a worker. The exported
 * defaults are the single truth: routerResource falls back to them so
 * every code path (with or without explicit options) lands on the
 * same range.
 */
const DEFAULT_MIN_PORT = 40000;
const DEFAULT_MAX_PORT = 40100;
const MIN_ALLOWED_PORT = 1024;
const MAX_ALLOWED_PORT = 65535;

export const DEFAULT_RTC_MIN_PORT = DEFAULT_MIN_PORT;
export const DEFAULT_RTC_MAX_PORT = DEFAULT_MAX_PORT;

export type RtcPortRange = {
  rtcMinPort: number;
  rtcMaxPort: number;
};

export function resolveRtcPortRange(
  minRaw: string | undefined,
  maxRaw: string | undefined,
): RtcPortRange {
  const rtcMinPort =
    portFromEnv("AMPHI_RTC_MIN_PORT", minRaw) ?? DEFAULT_MIN_PORT;
  const rtcMaxPort =
    portFromEnv("AMPHI_RTC_MAX_PORT", maxRaw) ?? DEFAULT_MAX_PORT;

  if (rtcMinPort > rtcMaxPort) {
    throw new Error(
      `AMPHI_RTC_MIN_PORT (${rtcMinPort}) is above AMPHI_RTC_MAX_PORT (${rtcMaxPort})`,
    );
  }

  return { rtcMinPort, rtcMaxPort };
}

function portFromEnv(name: string, raw: string | undefined): number | undefined {
  if (raw === undefined || raw.trim() === "") return undefined;

  const port = Number(raw);
  if (!Number.isInteger(port) || port < MIN_ALLOWED_PORT || port > MAX_ALLOWED_PORT) {
    throw new Error(
      `${name} is "${raw}", expected an integer port between ${MIN_ALLOWED_PORT} and ${MAX_ALLOWED_PORT}`,
    );
  }

  return port;
}
