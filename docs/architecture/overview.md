# Architecture: Overview

One server process, one Docker image, one database file. Amphitheater
is deliberately a small system — this page is the whole picture, and
[how a share works](/architecture/screensharing) and
[the network paths](/architecture/networking) each get their own page.

## The system

```mermaid
flowchart TB
    subgraph participants["Participants"]
        direction LR
        B["Browser<br/>(any OS)"]
        D["Desktop app (Linux)<br/>the same UI + native powers"]
    end

    P["TLS reverse proxy (Caddy)<br/>HTTPS + WSS"]

    subgraph server["The server — one Node process, one Docker image"]
        direction TB
        API["REST API<br/>rooms · accounts · admin · health"]
        WS["Room signaling (WebSocket)<br/>join · roster · produce / consume"]
        UI["Serves the web app itself<br/>(static files)"]
        AUTH["Authentication<br/>cookie sessions · admin-created accounts"]
        SFU["Media engine (SFU)<br/>one router · fan-out"]
        DB[("SQLite<br/>users · sessions")]
        API --- AUTH
        AUTH --- DB
        WS --- SFU
    end

    B -->|"HTTPS / WSS"| P
    D -->|"HTTPS / WSS"| P
    P --- server
    SFU -.->|"audio + video — UDP, direct"| B
    SFU -.->|"audio + video — UDP, direct"| D
```

## Reading the picture

**One process owns everything.** The REST API, the signaling socket,
user authentication, the static web app, and the real-time media
engine all live in a single Node process. The Docker image carries the
built client too, so the UI and the server it talks to are always
version-matched — and the room socket's `welcome` message carries a
protocol version as a second line of defense against skew.

**Two kinds of traffic, two paths.** Control and signaling ride
HTTPS/WSS through your reverse proxy. The actual audio and video ride
UDP **directly between each participant and the server** — they never
pass through the proxy. That split is the one networking decision that
shapes deployment; [the networking page](/architecture/networking)
covers it properly.

**The browser is a first-class citizen.** Everything works in a plain
browser: sharing a screen (including its audio), watching, rooms,
identity. The desktop app wraps the same UI in a native shell and adds
capture superpowers the browser can't offer on Linux — per-application
audio and a cleaner screen picker — through a deliberately narrow
bridge. Nothing is browser-only; the desktop extras arrive on top, and
their page is on the way.

**Almost nothing persists.** The database holds users, sessions, and
one small rooms table: room identity and lifetime only, so a deploy
can't kill a room link (since 0.2.0). Everything else about a room
rebuilds on its own — rosters from rejoins, media from the still-live
captures — and empty rooms are still reaped when their time is up.
There's no Redis, no message broker, no TURN server, no third-party
service to keep alive.

## Where to go next

- [How screen sharing works](/architecture/screensharing) — the SFU
  model, a share session message by message, codecs and quality
  presets.
- [Networking](/architecture/networking) — exactly which packet goes
  where, and why the media plane bypasses your proxy.
