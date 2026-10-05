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

**Status: Tasks 3 (users + admin), 3f (bearer token auth), 4
(mediasoup SFU, both client sides), and 5a (desktop shell) complete;
next.** pnpm workspace, root tooling, Fastify server (health, room
minting/slim view, ws room core: join/leave with `welcome` handshake,
live `peerCount`, origin gate, join timeout, payload cap, empty-room TTL
reaping, per-connection rename with fan-out and a sliding-window rate
limit, static SPA serving + fallback, Better Auth login + sessions +
closed registration + first-user-is-admin + last-admin guard + admin
API on `node:sqlite` via Drizzle with boot-time migrations), landing +
room page UI with i18n and **live room presence** (anonymous
adjective-noun identity persisted in localStorage, named roster with
rename), login/setup + admin pane pages, Playwright e2e against the
served build. Full design rationale lives in the predecessor project's
notes (outside this repo); the slice-by-slice build plan and
architecture diagrams live in local, uncommitted scratch (`.scratch/`
— if missing, ask the maintainer).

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
gate room _creation_; joining needs only the link — the room id is the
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

| Package    | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `client/`  | React 19 + Vite SPA — live: landing (`/`: session flip — signed-in create / anonymous join-only with sign-in link) + room page (`/r/:id`: friendly bad-id / room-gone / server-error states, ws room client (media frames ride the same socket: request/reply correlation via `roomSocket.mediaRequest` — one outstanding, matching reply type answers it; the four media error codes are REQUEST-SCOPED and never end a connection, which `EndedReason` now excludes by type), named roster with rename, per-reason ended copy, no auto-reconnect), login page (`/login`: first-run administrator setup vs sign-in, error codes → typed copy), admin pane (`/admin`: 5 s-polled rooms + accounts tables — writes (create/role/delete) trigger an immediate refetch and the write's busy state spans write+repaint, so tables update the moment a write lands, poll is catch-up, account creation with once-only one-time-password hand-off card, role change/delete tucked into a per-row three-dots menu (Radix dropdown-menu — the one client UI dependency: accessible menus mean outside-click/Escape/focus/ARIA semantics we'd otherwise hand-roll; reused by Task 4 tile controls) behind an in-app confirmation (native `<dialog>` in `components/ConfirmDialog.tsx`: modal focus trap, Escape-as-cancel, backdrop for free) that names the account before firing; last-admin copy), guest identity (`localStorage` adjective-noun names, on the versioned storage layer `src/storage.ts` — per-key {v,value} envelopes + ordered migration chain, v0 = pre-envelope value as it sits incl. unparseable raw strings; reads never throw/never trust, fallback on corrupt/future-version/failed-migration; `useStoredValue.ts` is the React write-through binding; keys declare their schema in their domain module: `amphi.displayName` wraps isValidDisplayName, `amphi.shareProfile` wraps isShareProfileId — NEW keys go through this layer, never direct localStorage), all copy via i18next (typed keys); screen share (4b: `src/media/` — `shareClient.ts` orchestrates getDisplayMedia (video + screen/tab audio — a microphone never appears and never will) through a mediasoup-client Device + send transport with its connect/produce events mapped onto protocol v3 request/reply frames, DI-friendly so tests fake the mediasoup surface; `useScreenShare.ts` walks idle→starting→sharing→failed with the browser stop bar handled via track `ended`, and a dismissed picker (NotAllowedError) is swallowed — logged, back to idle, never an error; a capture that can't start at all (no mediaDevices — headless, insecure context) stays an honest failure) ; UI in `pages/room/ShareControls.tsx` + `SelfPreview.tsx` — muted local preview because self-consume doesn't exist server-side; 4d slice 2: SHARE PROFILES — `media/shareProfile.ts` is the one preset table (Balanced 1080p30 ~2.5 Mbps default / Sharp 1440p30 ~5 Mbps / Motion 720p60 ~2 Mbps, user-approved): profile.capture ideals go into getDisplayMedia, profile.maxBitrate into mediasoup encodings on the VIDEO producer only (Opus rides at codec rate); startScreenShare(transport, profile, deps); UI `ProfileSelect` beside Share in idle AND failed (lower quality before retry), hidden mid-share, persisted via the storage layer under `amphi.shareProfile` (v0 bare/v1 legacy-id → v2 resolution-id migrations: balanced→1080p30, sharp→1440p30, motion→720p60); screen facts via `screenCapability()` (physical pixels: CSS × devicePixelRatio; heuristic on the window's current display) drive ONLY the "best quality" annotation on 1080p60 for exactly-1080p screens — every preset is always pickable, NO disabling (user call, round 3); second client dep: mediasoup-client, the browser half of the SFU — hand-rolling ICE/DTLS/ORTC negotiation is exactly the wheel this project refuses to reinvent; watching (4c: `media/watchClient.ts` — one lazy Device + one recv transport shared by all consumers, one consumer per OTHER peer producer, tracks grouped BY SHARER into `WatchedShare`s, a failed/raced watch just never becomes a tile, `close()` tears down and resets for reuse; `media/useWatchedShares.ts` bridges room producers state (welcome snapshot + events, maintained in `useRoomSocket`) to the watcher via `useSyncExternalStore`, skips own producers, closes on session end and unmount; `mediaRequest` is now a FIFO QUEUE in roomSocket — sharing and watching are independent callers on one socket, so the one-outstanding contract is enforced at the socket, not by UI discipline; UI `pages/room/ShareTiles.tsx` + `ShareTile.tsx` — one tile per sharer on the squarest grid (`tileGrid()`, pure + unit-tested), per-tile mute (MUTED BY DEFAULT: browsers block unmuted autoplay without a gesture, and surprise screen audio is rude anyway) + volume + fullscreen on the tile container so the caption bar rides along; 4d slice 1: viewer-local PIN — ShareTiles swaps the grid for a stage+strip layout (pinning a lone share allowed on purpose, it stays big when a second sharer joins; a pinned share stopping falls back to the grid, no stale pin) — and a feature-detected PiP button (requestPictureInPicture, hidden where the JS API is absent: Firefox ships PiP as a browser overlay not an API, so its users use the browser's own button); ShareTile itself is layout+wiring only — element behaviors live in one hook per concern beside it: useShareVideo/useTileAudio/useTileFullscreen/useTilePip) |
| `server/`  | Fastify + `@fastify/helmet` + pino logging — `src/app.ts` is the composition root (one app shape: `auth` + `db` are required options — never conditionally wired; tests use `test/helpers.ts` `buildTestApp()` = fresh `:memory:` db per call + `bootstrapAdmin()` first-user sign-in, so production and tests run the identical app); routes live in `src/routes/` (`health`/`setup`/`auth`/`rooms`/`admin`/`roomWs`/`static`, one file per route family, business logic in `src/rooms.ts` registry + `src/session.ts` session lookup shared by both gates) — live: `GET /api/health`, `POST /api/rooms` (3d: session required; mint + register, 503 at cap), `GET /api/rooms/:id` (slim view, 404 malformed-or-unknown), `GET /api/rooms/:id/ws` (strict join handshake with `PROTOCOL_VERSION` check, `welcome` snapshot, `peer-joined`/`peer-left` fan-out, 64 KiB frame cap, origin gate, 10 s join timeout, per-connection rename + `peer-renamed` fan-out, sliding-window rate limit — media messages ride the same limiter), media SFU (4a: `src/media/` package, one file per concern — `routerResource.ts` owns the lazy one-worker-one-router lifecycle (spawns on first share so idle servers and non-media tests pay nothing), `roomState.ts` the bookkeeping maps, `transport.ts`/`produce.ts`/`consume.ts`/`teardown.ts` the mediasoup call sequences, `types.ts` shared shapes, `index.ts` composition; per-peer 1 send + 1 recv transport, 1 producer per kind; teardown ops RETURN what closed so the `src/mediaSignaling/` package (dispatch in `index.ts`, frame handlers `transport.ts`/`share.ts`/`watch.ts`/`teardown.ts`, shared `context.ts`) + `src/wire.ts` (OPEN-guarded sends) do the fan-out; `welcome` carries the live-producers snapshot, produce fans `new-producer` out, stop/leave close producers + their consumers room-wide; self-consume reads as unknown-producer — sharers preview locally; Opus + VP8 codecs, consumers created unpaused), room TTL reaping (re-armed on last leave), static SPA serving (`@fastify/static` on `client/dist` when present; SPA fallback for non-api GET/HEAD; JSON 404s otherwise), Better Auth (3b: `/api/auth/*` mounted the documented Fastify way — username plugin + synthetic emails, closed registration, sessions; 3c: first-user-is-admin via databaseHooks, last-admin guard; 3f: **bearer plugin** — the session token works in the `Authorization: Bearer` header and sign-in returns it in a `set-auth-token` response header, so cross-origin clients (the desktop app) authenticate without cookies; no new dependency, no route changes — `readSession` already forwards headers to `getSession`), `GET /api/setup`, admin API (3e: `GET /api/admin/rooms                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | users`, `POST /api/admin/users`with 12-char one-time password, role change + delete with last-admin guard), database:`node:sqlite` via Drizzle (`src/db/`: schema mirroring Better Auth's contract + `connection.ts`— open, FK pragma, boot-time`migrate()`from committed`drizzle/`); env: `PORT`/`HOST`/`LOG_LEVEL`/`AMPHI_ALLOWED_ORIGINS`/`AMPHI_MEDIA_LISTEN_IP`(ICE bind; default`127.0.0.1`— Docker wants`0.0.0.0`+`AMPHI_MEDIA_ANNOUNCED_IP`, and the UDP RTC range 40000-49999 published)/`AMPHI_RTC_MIN_PORT`/`AMPHI_RTC_MAX_PORT`/`AMPHI_DB_PATH`(default`data/amphi.db`, gitignored)/`BETTER_AUTH_SECRET` (required in production) |
| `shared/`  | `@amphi/shared` — protocol types + constants; the only thing crossing package lines (live: `PROTOCOL_VERSION` = 3 (4a: media signaling), room-id format + `isRoomId`, caps `MAX_ROOMS`/`MAX_PEERS_PER_ROOM`/`ROOM_TTL_MS`/`MAX_MESSAGE_BYTES`/rate-limit pair, `RoomView`, admin API shapes (`/admin` subpath: `AdminRoomView`/`AdminUserView`/`CreateAccountResponse`), display-name rules `isValidDisplayName`/`MAX_DISPLAY_NAME_LENGTH` + `generateDisplayName` (old-app word lists), ws message unions incl. `rename`/`peer-renamed` and, since 4a, the seven media pairs (`create-transport`/`transport-created`, `connect-transport`/`transport-connected`, `produce`/`produced`, `stop-produce`→`producer-closed`, `consume`/`consumed`, `stop-consume`→`consumer-closed`, `get-router-capabilities`/`router-capabilities`), `new-producer` fan-out, welcome's `producers` late-join snapshot, four media error codes (`MEDIA_ERROR_CODES`/`isMediaErrorCode` — the request-scoped/fatal split both ends of the wire enforce) ; RTP/DTLS structs are opaque `object`s on the wire — mediasoup owns and validates their shape + `parseClientMessage`/`parseServerMessage`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `e2e/`     | `@amphi/e2e` — Playwright web e2e: real Chromium against the **served build** (root `test:e2e` builds shared → server → client, then boots the built server on :4318 with static serving and a **throwaway database** — the wipe lives in the webServer command, NOT config top level, because Playwright loads the config module in every worker); setup project bootstraps the administrator via the real setup screen and saves `storageState`; tests: admin+guest room flow (create → deep-link join → rosters → rename → part), admin pane end-to-end (create account → one-time password signs in → not-admin → last-admin guard), bad-link page, denied/cancelled capture paths, and the full media pipeline (synthetic canvas share → real mediasoup handshake → second page watches a live tile, late-join snapshot path)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `desktop/` | (5a done; 5b next) Electron shell, Jellyfin model: `main.ts` — single-instance lock, `app://shell` custom protocol (standard+secure → stable origin for 5b instance CORS; `file://`'s null origin rejected) serving `client/dist` with SPA fallback + traversal guard (`appProtocol.ts`, pure, tested; `/api/*` deliberately 404s — never the SPA index — so desktop API misses fail loud) + strict CSP header on every response (`csp.ts`: default-src 'none', script-src 'self', style-src +unsafe-inline for Radix inline styles, connect-src https:/wss:/blob: since instances are user-chosen at runtime; dev variant allows Vite's inline HMR preamble only); window 1280×800 dark `#0a0a0a`, autoHideMenuBar, sandbox + contextIsolation ON with the CJS preload (`preload.cts` — sandboxed preloads are CommonJS) as the only bridge; boot + page-load + renderer-gone all log (observability); dev mode via `AMPHI_DESKTOP_DEV_URL` loads the Vite dev server with the same CSP injected by webRequest. Preload exposes `window.amphiDesktop` = `{isDesktop, platform, appVersion}` (identity via one ipc sendSync) — the shape lives in `@amphi/shared/desktop` (DesktopBridge + Window augmentation) so both ends compile against it; client detects via `client/src/desktop.ts` (`isDesktopClient()`) and logs the shell boot in main.tsx. Dep: electron (the standard shell tool — VSCode/Discord/Jellyfin model), in allowBuilds for its binary download. `pnpm --filter @amphi/desktop start` (built client) / `... dev` + AMPHI_DESKTOP_DEV_URL (Vite). Vendored Relay modules arrive with 5c                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

Data & realtime: Better Auth (username plugin, closed registration) on
Drizzle + `node:sqlite` (users, sessions — the only persistence);
mediasoup v3 SFU with plain `ws` JSON signaling (protocol version in
`welcome` — skew gets a clean "upgrade your client" error).
`GET /api/health` carries instance identity (name + version) for the
desktop's instance/version handshake.

Testing: vitest (unit + integration incl. `app.inject()`) per package,
Playwright web e2e against the served build; Playwright-Electron for the
desktop. `getDisplayMedia` stays out of CI (manual capture checklist: `.scratch/CAPTURE-CHECKLIST.md`; e2e covers the denied-capture path headless — plus one full-pipeline test where a SYNTHETIC canvas capture (injected getDisplayMedia) flows through real ICE/DTLS/SRTP to a second page's live tile; the canvas must keep painting — captureStream captures on paint).

Diagrams: `.scratch/ARCHITECTURE.md` (whole system); media plane below.

### Media plane wiring (4a)

Module wiring — what was added and how frames flow:

```mermaid
flowchart TB
    subgraph browser["Browser peers"]
        SHARER["Sharer - getDisplayMedia"]
        VIEWER["Viewer - joins by link"]
    end

    subgraph server["Server process - one Node app"]
        WS["roomWs.ts - join, roster, rate limit"]
        SIG["mediaSignaling - media frames"]
        WIRE["wire.ts - OPEN-guarded sends"]
        MEDIA["media - SFU state machine"]
        MS["mediasoup worker - one router, lazy spawn"]
    end

    SHARER -- "wss JSON signaling" --> WS
    VIEWER -- "wss JSON signaling" --> WS
    WS --> SIG
    SIG --> MEDIA
    SIG --> WIRE
    WIRE --> VIEWER
    MEDIA --> MS
    MS -. "SRTP over UDP direct" .-> SHARER
    MS -. "SRTP over UDP direct" .-> VIEWER
```

A share session over the wire (protocol v3 message pairs):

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
    Note over V,SRV: media itself is direct UDP to the worker - never crosses ws
    S->>SRV: stop-produce or sharer leaves
    SRV-->>V: producer-closed then consumer-closed
```

Notes: `media/` is socket-blind (outcomes + teardown results, never
frames); late joiners get the live `producers` snapshot in `welcome`
instead of live `new-producer` frames; the worker spawns on first
`create-transport`; in production the UDP arrows bypass Caddy —
signaling rides WSS, media goes straight to the worker's RTC ports.

## Running & developing

Prerequisites: Node.js ≥ 24 and pnpm (e.g. `corepack enable`).

```bash
pnpm install          # workspace install; only esbuild runs a build script
pnpm dev:server       # tsx watch → http://127.0.0.1:3000 (loads .env if present)
pnpm dev:client       # vite dev → http://localhost:5173 (proxies /api to the server)
pnpm test             # pnpm -r test (server: vitest + app.inject; client: vitest)
pnpm test:e2e         # builds shared+server+client, then Playwright Chromium
                      # against the built server on :4318 (fresh throwaway DB;
                      # needs `playwright install chromium` once)
pnpm typecheck        # builds @amphi/shared, then tsc per package
pnpm lint             # oxlint at the root
pnpm build            # all packages (client → vite dist, server → tsc dist)
```

Local dev = two processes: `dev:server` + `dev:client`; Vite proxies
`/api` **and room ws** to the server so the browser sees one origin. The
proxy target honors `AMPHI_DEV_SERVER` (default `http://127.0.0.1:3000`)
when something else occupies 3000. Note Vite's dev server binds
`localhost` as IPv6-only (`[::1]`) by default.

**Database + secrets (Task 3):** users/sessions live in SQLite
(`data/amphi.db` by default, gitignored; `AMPHI_DB_PATH` to move it).
Migrations in `server/drizzle/` are generated with
`pnpm --filter @amphi/server db:generate` (edit `src/db/schema.ts`
first) and applied automatically on every boot. Copy `.env.example` to
`.env` and set `BETTER_AUTH_SECRET` (`openssl rand -base64 32`) — dev
boots without one (ephemeral sessions), production refuses to.
First-ever visit to `/login` offers creating the administrator
account; after that, accounts are admin-created only.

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
