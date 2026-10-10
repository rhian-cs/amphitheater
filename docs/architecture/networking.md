# Architecture: Networking

Amphitheater's deployment shape falls out of one fact: **audio and
video do not travel over the web socket.** This page maps every packet
path and explains the two settings that matter most when something
"almost works".

## The two planes

```mermaid
flowchart LR
    subgraph client["Participant's browser"]
        APP["Web app"]
        RTC["WebRTC stack"]
    end

    subgraph host["Your server host"]
        C["Caddy<br/>TLS termination"]
        subgraph container["Amphitheater (host networking)"]
            SRV["HTTP + WebSocket<br/>binds 127.0.0.1:3000"]
            MS["Media engine<br/>binds your real interface"]
        end
    end

    APP -->|"HTTPS + WSS · TCP 443"| C
    C -->|"plain HTTP, loopback · ws upgrades pass through"| SRV
    RTC <-.->|"SRTP · UDP 40000–40100 (default), direct"| MS
```

- **The control plane** — pages, API calls, auth, the room socket —
  rides ordinary HTTPS/WSS through your reverse proxy. Caddy (or
  whatever you run) terminates TLS and forwards to the server's
  loopback listener. WebSocket upgrades pass through untouched.
- **The media plane** — the actual screen video and audio — is WebRTC:
  SRTP over UDP, sent **directly between each participant and the
  server**, in the RTC port range. It never crosses the proxy, and it
  can't: proxies don't speak this protocol, and you wouldn't want the
  latency if they did.

## The port table

| Port | Protocol | Path | Purpose |
| ---- | -------- | ---- | ------- |
| 80 | TCP | internet → proxy | ACME challenges, HTTP→HTTPS redirects |
| 443 | TCP | internet → proxy | the site, the API, the room socket |
| 3000 | TCP | proxy → server (loopback only) | the app behind the proxy — never exposed |
| 40000–40100 | UDP | internet → server, **direct** | WebRTC media (default range — configurable) |

The UDP range defaults to the firewall-friendly **40000–40100**
(~2 ports per peer, ~100 ports ≈ 50 peers) and is configurable
(`AMPHI_RTC_MIN_PORT` / `AMPHI_RTC_MAX_PORT`, see the [Docker guide's
environment
table](/getting-started/docker#configure)) — widen it when your
firewall allows more, and open what you chose.

## Why the container uses host networking

The default Docker bridge would need every one of those UDP ports
mapped through the bridge's NAT. NAT also forces the media engine to
know its external address, and WebRTC's ICE negotiation is exactly the
kind of thing NAT makes flaky. `compose.yaml` therefore runs with
`network_mode: host`: the container shares the host's real interfaces,
the HTTP listener still binds **loopback only** (so the proxy stays
the only way in), and the media plane binds real interfaces natively.
One container, no port algebra.

## The two addresses that make or break remote viewing

WebRTC tells each browser where to send media, and where to expect it
from. That's these two settings:

- **`AMPHI_MEDIA_ANNOUNCED_IPS`** — the address(es) browsers are
  *told* to reach. This must be your host's public address: the IPv4
  your domain resolves to, or — on an IPv6-only host, which
  Amphitheater fully supports — the public IPv6 address your AAAA
  record points at. On a dual-stack host, a comma pair
  `"<ipv4>, <ipv6>"` gives every viewer a candidate for their
  family. Leave it unset and shares work only from the machine
  itself.
- **`AMPHI_MEDIA_LISTEN_IPS`** — the interface(s) the media engine
  *binds*. The default `127.0.0.1` is a dev-safe loopback; for real
  visitors set `0.0.0.0` (all interfaces) so the announced address is
  actually answerable — `"0.0.0.0, ::"` pairs with a dual-stack
  announced pair.

When a share "works on my machine but not for my friends," it is one
of these two, every time. Both live in `.env` and are documented in
the [environment table](/getting-started/docker#configure).

## IPv6-only hosts

A first-class case, not an afterthought: point a AAAA record at the
host, set `AMPHI_MEDIA_ANNOUNCED_IPS` to the public IPv6 address, and
open the UDP range over IPv6. The proxy and the media plane are
address-family agnostic; the reference deployment itself runs this way.
