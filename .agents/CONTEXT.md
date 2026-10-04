# CONTEXT.md — everything this app is and does

This is the repo's single source of truth for the **present**: what
Amphitheater is, how it's built, how to run it. Read it at the start of
every session (AGENTS.md rule 1 sends you here). When code and this file
disagree, stop and ask which one is wrong.

**History lives elsewhere:** every dated decision and shipped-slice note
is in [HISTORY.md](HISTORY.md) — an append-only log you consult on
demand (grep a keyword/task/date, read only the matching section), never
load wholesale. When a decision is made or a slice ships, append one
entry there in the same change; if it changes current reality, also
update the relevant section here.

**Status: Task 2 complete (through 2e: static serving + web e2e);
Task 3 (users + admin) next.** pnpm workspace, root tooling, Fastify
server (health, room minting/slim view, ws room core: join/leave with
`welcome` handshake, live `peerCount`, origin gate, join timeout,
payload cap, empty-room TTL reaping, per-connection rename with fan-out
and a sliding-window rate limit, plus static SPA serving + fallback),
landing + room page UI with i18n and **live room presence** (anonymous
adjective-noun identity persisted in localStorage, named roster with
rename), Playwright e2e against the served build. Full design rationale
lives in the predecessor project's notes (outside this repo); the
slice-by-slice build plan and architecture diagrams live in local,
uncommitted scratch (`.scratch/` — if missing, ask the maintainer).

## What this is

**Amphitheater** — a very small, self-hosted screen sharing app; the
production-grade, clean-room rewrite of `simple-central-screenshare`
(a private Screego replacement). Two inherited values:
**observability** (every join/leave/share/stop/state change logs to
stdout — an event that isn't logged didn't happen) and **simplicity**
("very very simple" is a requirement, not a mood).

The shape: a **sharer** publishes their screen (+ screen audio only) to
the server; a centralized **SFU** (mediasoup) fans it out to everyone on
the room page (`/r/<id>`). Rooms are ephemeral and in-memory. Accounts
gate room *creation*; joining needs only the link — the room id is the
capability. A React SPA serves both browsers and the Electron desktop
shell (Jellyfin model: the shell is the same client plus native powers —
portal capture and per-app audio on Linux).

## Hard limits and non-goals

- **Microphone audio: never.** The only audio this app ever carries is
  screen audio (tab/system) captured as part of a screen share. No mic
  capture anywhere, browser or desktop; mic paths in borrowed Relay code
  stay unwired.
- **No p2p mesh in v1** — centralized SFU only (may return post-v1 with
  its own room-id prefix).
- No chat, recording, reactions, mobile native apps, TURN.
- No multi-server scaling. Rooms/identities in-memory; only
  users/sessions persist (node:sqlite).
- Closed registration: the first user is admin; the only way in
  afterwards is admin-created accounts.
- Desktop has **no default instance** — it ships generic and asks where
  to connect.
- Anything derived from the upstream Relay project lives in its own
  module directory with attribution intact; core code talks to it
  through narrow, documented interfaces (AGENTS.md rule 5).

## Concepts

- **Room** — a page at `/r/<id>`, ephemeral, in-memory, deleted on TTL
  (default 1 h, carried over from the prototype) after the last peer
  leaves.
- **Room id** — prefix-less 16-hex (64 random bits), minted server-side
  via `POST /api/rooms`. Future modes (e.g. p2p) get their own prefix
  without ever breaking these ids.
- **Sharer / viewer** — any peer may share (multiple simultaneous
  sharers); everyone else watches tiles.
- **Guest identity** — adjective-noun anonymous display names, persisted
  per instance in localStorage, renameable.
- **Account** — username (synthetic email) + password via Better Auth;
  the username IS the display name. **First user to register on a fresh
  install becomes admin**; later users need admin-created accounts
  (one-time password hand-off).
- **Instance** — a server the desktop app knows about (URL + stored
  auth + per-instance identity). First-run asks; none is default.
- **Host mode** (backlog) — the desktop app running its own sidecar
  server + reverse proxy (Caddy + DuckDNS) to serve viewers on its
  network.

## Architecture (built slice by slice)

pnpm workspace at the root, tooling deduped to the root
(`tsconfig.base.json`, oxlint, prettier, `.editorconfig`):

| Package | What |
|---|---|
| `client/` | React 19 + Vite SPA — live: landing (`/`) + room page (`/r/:id`) with react-router, Tailwind v4, friendly bad-id / room-gone / server-error states, all copy via i18next (EN-only, typed keys), ws room client (`roomSocket` handshake + `useRoomSocket` state machine + `RoomLive`/`RoomStatus`: named roster with rename form, per-reason ended copy, no auto-reconnect — explicit reload prompt), guest identity (`ensureDisplayName`: adjective-noun name persisted in `localStorage`); planned: video tiles + share controls (Task 4) |
| `server/` | Fastify + `@fastify/helmet` + pino logging — live: `GET /api/health`, `POST /api/rooms` (mint + register, 503 at cap), `GET /api/rooms/:id` (slim view, 404 malformed-or-unknown), `GET /api/rooms/:id/ws` (2c: strict join handshake with `PROTOCOL_VERSION` check, `welcome` snapshot, `peer-joined`/`peer-left` fan-out, 64 KiB frame cap, origin gate — same-host plus the Vite dev origin plus `AMPHI_ALLOWED_ORIGINS` —, 10 s join timeout; 2d: `rename` handling with `peer-renamed` fan-out including the renamer, per-connection sliding-window rate limit — 20 msgs/10 s → `rate-limited` + close), room TTL reaping (2c-3: `expiresAt` re-armed on last leave, occupied rooms never reaped, 30 s unref'd sweep, `room reaped` log), static SPA serving (2e: `@fastify/static` on `client/dist` when present — SPA fallback serves the uncached shell for non-api GET/HEAD, JSON 404s otherwise; `clientDist` option injects a fixture dir for tests); planned: auth (Task 3) |
| `shared/` | `@amphi/shared` — protocol types + constants; the only thing crossing package lines (live: `PROTOCOL_VERSION` = 2, room-id format + `isRoomId`, caps `MAX_ROOMS`/`MAX_PEERS_PER_ROOM`/`ROOM_TTL_MS`/`MAX_MESSAGE_BYTES`/rate-limit pair, `RoomView`, display-name rules `isValidDisplayName`/`MAX_DISPLAY_NAME_LENGTH` + `generateDisplayName` (old-app word lists), ws message unions incl. `rename`/`peer-renamed` + `parseClientMessage`/`parseServerMessage`) |
| `e2e/` | `@amphi/e2e` — Playwright web e2e (2e): real Chromium against the **served build** (root `test:e2e` builds shared → server → client, then boots the built server on :4318 with static serving); guest flow (create → deep-link join → rosters → rename → part) + bad-link page |
| `desktop/` | (Task 5) Electron shell, Jellyfin model, preload bridge `window.amphiDesktop`, vendored Relay modules |

Data & realtime: Better Auth (username plugin, closed registration) on
Drizzle + `node:sqlite` (users, sessions — the only persistence);
mediasoup v3 SFU with plain `ws` JSON signaling (protocol version in
`welcome` — skew gets a clean "upgrade your client" error).
`GET /api/health` carries instance identity (name + version) for the
desktop's instance/version handshake.

Testing: vitest (unit + integration incl. `app.inject()`) per package,
Playwright web e2e against the served build; Playwright-Electron for the
desktop. `getDisplayMedia` stays out of CI (manual capture checklist).

Diagrams: `.scratch/ARCHITECTURE.md`.

## Running & developing

Prerequisites: Node.js ≥ 24 and pnpm (e.g. `corepack enable`).

```bash
pnpm install          # workspace install; only esbuild runs a build script
pnpm dev:server       # tsx watch → http://127.0.0.1:3000
pnpm dev:client       # vite dev → http://localhost:5173 (proxies /api to the server)
pnpm test             # pnpm -r test (server: vitest + app.inject; client: vitest)
pnpm test:e2e         # builds shared+server+client, then Playwright Chromium
                      # against the built server on :4318 (needs playwright
                      # install chromium once)
pnpm typecheck        # builds @amphi/shared, then tsc per package
pnpm lint             # oxlint at the root
pnpm build            # all packages (client → vite dist, server → tsc dist)
```

Local dev = two processes: `dev:server` + `dev:client`; Vite proxies
`/api` **and room ws** to the server so the browser sees one origin. The
proxy target honors `AMPHI_DEV_SERVER` (default `http://127.0.0.1:3000`)
when something else occupies 3000. Note Vite's dev server binds
`localhost` as IPv6-only (`[::1]`) by default.

**Editor TypeScript must be the workspace one** (`typescript` is a root
devDependency for exactly this reason). i18next v26's typed-key `t`
types are TS-version-sensitive: on TS 5.9 every `t()` call errors with
`translation:`-prefixed key unions even though TS 6 passes. If the
editor shows key errors that `pnpm typecheck` doesn't, restart its TS
server so it picks up the workspace TypeScript. A root `tsconfig.json`
(solution file referencing all three packages) exists so language
servers starting at the repo root associate every file with its real
project — without it, editors can check `client/src/*.tsx` outside
`tsconfig.app.json` and lose the `jsx` setting (symptom: `Cannot find
name 'h1'`).

Server env knobs: `PORT` (default 3000), `HOST` (default `127.0.0.1` —
loopback-behind-proxy is the reference deployment; override for
containers), `LOG_LEVEL` (default `info`; logs are pino JSON on stdout),
`AMPHI_ALLOWED_ORIGINS` (comma-separated extra origins allowed to open
room sockets — same-host and the Vite dev origin `http://localhost:5173`
are always allowed).

## Dependency philosophy & working agreement

- Battle-tested libraries over hand-rolled code; fewer maintained lines
  beats fewer dependencies; **never hand-roll auth/security/crypto**.
  Hand-written code is for product logic only. Every new dependency
  needs a one-line justification.
- pnpm pinned via `packageManager`; strict `node_modules` (no phantom
  deps — the shared/-boundary is enforced mechanically); pnpm 10
  default-deny build scripts with an explicit `onlyBuiltDependencies`
  allowlist.
- Every slice: review-sized, one topic, tests ship with the code,
  typecheck + lint + tests green before review, the maintainer reviews
  everything before it counts as landed.

## Attribution & licensing situation

- Repo license: **deferred** (decided; revisit before any public
  release).
- The vendored Relay-derived code is upstream-**UNLICENSED** at copy
  time — used with the upstream author's knowledge for private
  deployments. This **gates public release** of the desktop builds
  (Tasks 5c/6/7), not development. Resolving upstream licensing is on
  the maintainer's queue.
- Attribution design (BRAINSTORM §4.11): build-time generated license
  files (rollup-plugin-license / generate-license-file + CI
  regenerate-and-fail-on-diff), hand-curated `credits.json` (Relay
  modules, pinned ffmpeg BtbN build + SHA + license, Space Grotesk
  OFL.txt), and an in-app Settings → "About & open-source licenses"
  page. Ship target: Task 6.
