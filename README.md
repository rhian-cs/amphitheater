<p align="center">
  <img src="brand/Amphitheater_Rounded_Gradient.png" width="160" alt="Amphitheater logo" />
</p>

# Amphitheater

A very small, self-hosted screen sharing app. Share your screen — and
its sound — or your webcam, to a room; everyone with the link watches
in their browser. Screen audio only: microphone capture does not exist
in this app, anywhere — a webcam is video, nothing more.

- **SFU fan-out** — each sharer uploads once, the server relays a copy
  per viewer
- **Rooms by link** — no account needed to watch or share
- **Room chat** — an ephemeral text channel beside the stage: Enter
  to send, a badge for what you missed, nothing stored anywhere
- **Share profiles** — six quality presets from 720p30 to 1440p60
- **Webcam, video only** — a mirrored preview, 720p30, never a
  microphone; the camera is on only while you're looking at its tab
- **Sound-on tiles** with per-tile volume, fullscreen, and
  picture-in-picture; pin any number of shares to the spotlight
- **Accounts with closed registration** — the first login creates the
  admin; every later account is admin-created
- **Admin pane** — live rooms and accounts, a server card with
  uptime, memory, and CPU, plus per-room network history with a graph
  ("did my provider's traffic alert come from a watch party?"), at a
  glance
- **Per-app audio (Windows and Linux)** — with the optional Audio
  Layer tray daemon (on Windows, from the Microsoft Store), a share
  can carry one app's sound instead of the whole desktop's
- **One Docker image** (published at
  `rhianmoraes/amphitheater`) behind any TLS proxy; SQLite, no
  external services

## Quickstart

The image is public on Docker Hub — a taste takes one command:

```sh
docker run -d --rm --name amphitheater --network host \
  -e BETTER_AUTH_SECRET="$(openssl rand -base64 32)" \
  rhianmoraes/amphitheater:latest
```

Open `http://127.0.0.1:3000` — the first login creates the
administrator account. For the persistent setup — compose file,
TLS, a real domain, remote viewers — the
[docs](https://rhian-cs.github.io/amphitheater/getting-started/docker.html)
pick up exactly here. Working on the source instead? That's
[below](#development).

## Documentation

The docs are at **<https://rhian-cs.github.io/amphitheater/>** — the
same Markdown lives in [`docs/`](docs/), and renders locally:

```sh
pnpm install
pnpm docs:dev
```

## Development

Node ≥ 24 and [pnpm](https://pnpm.io) 12 (the version is pinned via
`packageManager` — corepack handles it).

```sh
pnpm install
git submodule update --init   # the Audio Layer's capture engines

pnpm dev:server   # API on loopback
pnpm dev:client   # Vite dev server + HMR (proxies /api to it)

pnpm test         # workspace tests
pnpm typecheck
pnpm lint
```

The e2e suite and the docs site live in the same workspace —
`pnpm test:e2e` and `pnpm docs:dev` respectively. The Audio Layer's
capture engines are a git submodule: a fresh clone starts without
them, and only the layer's real-engine build needs them
(`layer/README.md`). Releases — tag, GitHub Release, Microsoft Store —
follow [`RELEASING.md`](RELEASING.md).

## License

[MIT](LICENSE). The Audio Layer's capture engines are
[@ventsin/audio-capture](https://github.com/ventsin/bnuuy-audio-capture),
also MIT.
