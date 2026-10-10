/**
 * ICE listen addresses from the environment.
 *
 * `AMPHI_MEDIA_LISTEN_IPS` and `AMPHI_MEDIA_ANNOUNCED_IPS` each take a
 * single address or a comma list. The lists pair one-to-one, which is
 * how a dual-stack host announces both families (the predecessor's
 * deployment model: listen `0.0.0.0,::`, announce `<ipv4>,<ipv6>` —
 * every peer gets one ICE candidate per family and connects over
 * whichever reaches the server).
 *
 * Incoherent configuration fails HERE, at boot, with the fix named in
 * the message — never inside mediasoup at first-share time, where the
 * same mistake used to die as a request-scoped media error with no
 * hint of which knob was wrong.
 *
 * Pure so every rule is unit-testable without a worker.
 */
import { isIP } from "node:net";
import type { TransportListenIp } from "mediasoup/types";

const V4_WILDCARD = "0.0.0.0";
const V6_WILDCARD = "::";
const DEV_DEFAULT: TransportListenIp[] = [{ ip: "127.0.0.1" }];

export function resolveListenIps(
  listenRaw: string | undefined,
  announcedRaw: string | undefined,
): TransportListenIp[] {
  const listen = splitList(listenRaw);
  const announced = splitList(announcedRaw);

  if (listen.length === 0 && announced.length === 0) return DEV_DEFAULT;

  validateAddresses("AMPHI_MEDIA_LISTEN_IPS", listen);
  validateAddresses("AMPHI_MEDIA_ANNOUNCED_IPS", announced);

  // Announced-only: derive each bind wildcard from the address's own
  // family, so "just set the announced IPs" stays a valid deployment.
  if (listen.length === 0) {
    return announced.map((ip) => ({
      ip: isIP(ip) === 6 ? V6_WILDCARD : V4_WILDCARD,
      announcedIp: ip,
    }));
  }

  if (announced.length > 0 && announced.length !== listen.length) {
    throw new Error(
      `AMPHI_MEDIA_LISTEN_IPS has ${listen.length} address(es) but AMPHI_MEDIA_ANNOUNCED_IPS has ${announced.length}; they pair one-to-one — dual-stack is listen "${V4_WILDCARD}, ${V6_WILDCARD}" with announced "<ipv4>, <ipv6>"`,
    );
  }

  return listen.map((ip, i) => {
    const announcedIp = announced[i];

    if (announcedIp !== undefined && addressFamily(ip) !== addressFamily(announcedIp)) {
      throw new Error(
        `AMPHI_MEDIA_LISTEN_IPS ${ip} pairs with AMPHI_MEDIA_ANNOUNCED_IPS ${announcedIp}, but they are different address families — pair v4 announcements with ${V4_WILDCARD} and v6 announcements with ${V6_WILDCARD}`,
      );
    }

    return announcedIp === undefined ? { ip } : { ip, announcedIp };
  });
}

function splitList(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part !== "");
}

function validateAddresses(name: string, addresses: string[]): void {
  for (const address of addresses) {
    if (isIP(address) === 0) {
      throw new Error(`${name} contains "${address}", which is not an IP address`);
    }
  }
}

function addressFamily(address: string): 4 | 6 {
  const family = isIP(address);
  if (family === 6) return 6;
  return 4;
}
