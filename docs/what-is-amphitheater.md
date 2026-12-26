# What is Amphitheater?

Self-hosted screen sharing for your friends. You run one small server;
the people you like paste a link into a browser and watch your screen —
with its sound. That's the whole idea.

Amphitheater is deliberately small: one Docker image behind any TLS
proxy, one SQLite file, no external services. It exists so an evening
of "come watch this" doesn't cost you a conferencing account, a
browser extension, or your friends' patience.

## The shape of it

One person shares; the server fans the stream out; everyone with the
link watches:

```mermaid
flowchart LR
    S["Sharer<br/>(screen + audio)"] -->|"one stream in"| SRV["Your server<br/>fans it out"]
    SRV -->|"a stream each"| V1["Viewer"]
    SRV --> V2["Viewer"]
    SRV --> V3["Viewer"]
```

The sharer uploads their screen **once**, no matter how many people
watch — the server relays a copy per viewer (that's an SFU, a
selective forwarding unit). Several people can share at once; everyone
arranges their own stage. [How screen sharing works](/architecture/screensharing)
takes the mechanism apart properly.

## An evening, start to finish

1. **Someone creates a room** — an account holder presses the button
   and pastes the room link into the group chat.
2. **Everyone opens it** — browser, link, done. No account, no
   install; visitors carry a friendly two-word name and can rename
   themselves on the spot.
3. **Whoever has the thing worth watching hits Start sharing** — a
   screen or window with a quality picked, or their webcam — and,
   for a screen, crucially *the sound it's playing*. A microphone is
   never part of it.
4. **Everyone watches** — tiles come with the sound on (muted only
   where the browser insists before you've interacted with the page),
   per-share volume, pin the good ones to the spotlight.
5. **The room ends when they leave** — nothing is stored, nothing
   plays back later, and a while after the last person goes, the room
   is cleaned up entirely.

## What it is

- **Small** — one image, one file of state, no Redis, no TURN, no
  broker, no metrics pipeline to babysit.
- **Screen audio only** — the sound of what's shared, never a
  microphone (a webcam share is video, nothing else). This isn't a
  config option; mic capture doesn't exist in the app.
- **Rooms are links** — being an audience is one paste away. Rooms are
  still ephemeral by design (empty ones get cleaned up), but the links
  are sturdy: a restart or redeploy doesn't kill one.
- **Yours** — your server, your accounts (admin-created, registration
  closed), your logs: everything the server does is visible in its log
  stream.

## What it isn't, on purpose

- **Not a meeting tool** — no hand-raise, no grids of faces, no
  scheduled anything. It shows screens; the chat it carries is a side
  channel for "look at the top-left", gone when the room is.
- **Not a recorder** — nothing is stored, transcoded, or replayable.
- **Not peer-to-peer** — viewers never connect to each other, and
  nobody's upload carries more than their own share.
- **Not a platform** — one server, one administrator's friends; no
  federation, no multi-server anything.

## Where to go next

- [Run one with Docker](/getting-started/docker) — from one
  `docker pull` to a working server in minutes.
- [Using rooms](/usage) — the everyday guide: sharing, watching,
  identities.
- [The architecture](/architecture/overview) — how the pieces fit, for
  the curious or the skeptical.
