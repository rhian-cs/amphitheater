# Architecture: Screen sharing

Amphitheater is an SFU — a *selective forwarding unit*. Each sharer
sends **one** stream to the server; the server forwards **one copy per
viewer** back out. Nobody uploads to their friends directly (that
would be a mesh, and home upload links die on the second viewer), and
nobody's media is remixed server-side — the server is a well-organized
post office, not a producer.

What that buys:

- **Sharing scales with viewers, not the other way around.** A sharer
  uploads their screen once, no matter how many people watch.
- **Several people can share at once.** Each share is an independent
  producer; every viewer gets a tile per sharer.
- **Late joiners miss nothing.** The join handshake's `welcome` message
  carries a snapshot of every live share, so someone arriving five
  minutes late sees the same room as everyone else.
- **Sharers preview locally.** Your own tile is your local capture,
  muted and dimmed — the server never loops your stream back to you.

## A share session, message by message

Signaling is JSON over the room's WebSocket — the same socket that
carries the roster. Media itself never touches it.

```mermaid
sequenceDiagram
    participant S as Sharer
    participant V as Viewer
    participant SRV as Server

    S->>SRV: create-transport send
    SRV-->>S: transport-created
    S->>SRV: connect-transport then produce
    SRV-->>S: produced
    SRV-->>V: new-producer fan-out
    V->>SRV: get-router-capabilities
    SRV-->>V: router-capabilities
    V->>SRV: create-transport recv then consume
    SRV-->>V: consumed
    Note over V,SRV: media itself is direct UDP to the server — never crosses the socket
    S->>SRV: stop-produce or sharer leaves
    SRV-->>V: producer-closed then consumer-closed
```

## The wire, and what you can rely on

- **A versioned handshake.** The first message a server sends is
  `welcome`, carrying the protocol version and the room snapshot. A
  mismatch ends the connection immediately instead of failing
  mysteriously mid-share.
- **Request/reply over one socket.** Every media request frame has a
  matching reply; sharing and watching are independent conversations
  multiplexed on the same connection.
- **Media errors never kill the room.** The four media error codes are
  request-scoped — a failed consume closes that one tile, never the
  socket. Connection-level failures are a separate class, reported
  honestly.
- **Sane caps.** 64 KiB frames, a rate limit on the socket, and fixed
  room sizes — a hostile client can't wedge the server with a fat
  frame or a flood.

## Codecs and quality

Audio is Opus; video is VP8 — universally supported by browsers,
cheap to decode, and well within a home upload link's budget.

Sharers pick a quality preset before starting; it sets the capture
ideals (resolution, frame rate) and the upload cap (the server never
enforces it — it's the sharer's promise to the room, and the encoder
adapts down if the link can't keep it):

| Preset | Capture ideal | Upload cap |
| ------ | ------------- | ---------- |
| 1440p60 | 2560×1440 @ 60 | 8 Mbps |
| 1440p30 | 2560×1440 @ 30 | 5 Mbps |
| 1080p60 | 1920×1080 @ 60 | 4 Mbps |
| **1080p30 (default)** | 1920×1080 @ 30 | 2.5 Mbps |
| 720p60 | 1280×720 @ 60 | 2 Mbps |
| 720p30 | 1280×720 @ 30 | 1.2 Mbps |

All values are ideals — the browser and the source may have other
ideas, and the encoder adapts.

## On the viewer's side

Tiles start **unmuted**; where the browser refuses unmuted autoplay
(a cold deep-link before any interaction with the site), the tile
falls back to muted playback instead of freezing, and the unmute tap
— a real gesture — always works. Each tile has its own
volume, fullscreen, and picture-in-picture where the browser ships the
API. Pinning a share to the spotlight is viewer-local too — everyone
arranges their own stage. Audio arrives as **screen audio**: what the
sharer's screen is playing, never a microphone feed.

## In the desktop app

On Linux, the desktop app adds what the browser can't: a share can
carry **per-application audio** (the game, but not your notification
chimes) and the screen picker integrates with the system portal on
Wayland. Under the hood it's still the same SFU — the desktop app is
the same client with a better microphone-free microphone. Its full
guide has its own page.
