---
layout: home

hero:
  name: Amphitheater
  text: Self-hosted screen sharing for your friends
  tagline: Share your screen — and its sound — to a room. Everyone with the link watches in their browser.
  actions:
    - theme: brand
      text: Get started
      link: /getting-started/docker

features:
  - icon: 🖥️
    title: The screen, with its sound
    details: >
      What viewers hear is what the screen is playing. Amphitheater
      captures screen audio — a microphone is never recorded, never
      sent, anywhere in the app.
  - icon: 🔗
    title: Watching is just a link
    details: >
      Viewers open the room link in a browser. No account, no install,
      no browser extension.
  - icon: 🎭
    title: Built for watch parties
    details: >
      Several people can share at once; tiles start muted and every
      tile has its own volume, fullscreen, and picture-in-picture.
  - icon: 📦
    title: One small server
    details: >
      A single Docker image. SQLite on a volume, no external database,
      no message broker, no third-party accounts — yours stays yours.
  - icon: 🔐
    title: Your door, your keys
    details: >
      The first login creates the administrator; every later account
      is created by an admin. Anyone with a room link joins as a guest.
  - icon: 🧹
    title: Rooms are ephemeral
    details: >
      A room exists while someone is in it. The last viewer out turns
      the lights off — nothing to clean up, nothing left running.
---

## How it works

One person shares. The server fans the stream out to everyone else —
each viewer gets their own copy of the screen and its audio, and late
joiners catch up the moment they arrive.

```mermaid
flowchart LR
    S["Sharer<br/>screen + its audio"] --> SRV["Amphitheater<br/>fans it out"]
    SRV --> V1["Viewer"]
    SRV --> V2["Viewer"]
    SRV --> V3["Viewer"]
```

It runs as one Docker image behind a TLS-terminating proxy (the guides
use [Caddy](https://caddyserver.com)). Real-time media travels
directly between each viewer and the server over UDP — it never passes
through the proxy. The [architecture pages](/architecture/overview)
take that apart piece by piece.

::: info
These docs are growing: the desktop-app page is on the way.
:::

Ready to run one? Start with [Docker](/getting-started/docker) — and if
you don't have a domain yet, [DuckDNS](/getting-started/duckdns) is a
free five-minute fix. Already running one? [Using rooms](/usage) is
the everyday guide, and [administration](/administration) is the
operator's.
