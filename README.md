<p align="center">
  <img src="brand/Amphitheater_Rounded_Gradient.png" width="160" alt="Amphitheater logo" />
</p>

# Amphitheater

A very small, self-hosted screen sharing app. Share your screen — and
its sound — to a room; everyone with the link watches in their
browser. Screen audio only: microphone capture does not exist in this
app, anywhere.

- **SFU fan-out** — each sharer uploads once, the server relays a copy
  per viewer
- **Rooms by link** — no account needed to watch or share
- **Share profiles** — six quality presets from 720p30 to 1440p60
- **Sound-on tiles** with per-tile volume, fullscreen, and
  picture-in-picture; pin any number of shares to the spotlight
- **Accounts with closed registration** — the first login creates the
  admin; every later account is admin-created
- **Admin pane** — live rooms and accounts, a server card with
  uptime, memory, and CPU, plus per-room network history with a graph
  ("did my provider's traffic alert come from a watch party?"), at a
  glance
- **Linux desktop app** — the same client in a native shell with
  per-application audio and the Wayland system picker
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
TLS, a real domain, remote viewers — the [docs](#documentation)
pick up exactly here. Working on the source instead? That's
[below](#development).

## Documentation

Full documentation lives in [`docs/`](docs/). Read it in the repo, or
render it locally:

```sh
pnpm install
pnpm docs:dev
```

A hosted copy arrives with public availability.

## Development

Node ≥ 24 and [pnpm](https://pnpm.io) 12 (the version is pinned via
`packageManager` — corepack handles it).

```sh
pnpm install

pnpm dev:server   # API on loopback
pnpm dev:client   # Vite dev server + HMR (proxies /api to it)
pnpm dev:desktop  # Electron shell on the Vite dev server (dev:client first)

pnpm test         # workspace tests
pnpm typecheck
pnpm lint
```

Desktop app, e2e suite, and the docs site live in the same workspace —
`pnpm --filter @amphi/desktop`, `@amphi/e2e`, and `docs:dev`
respectively.
