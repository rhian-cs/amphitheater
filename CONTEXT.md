# CONTEXT.md — everything this app is and does

This is the repo's single source of truth: what Amphitheater is, how it's
built, how it's deployed, and every decision worth remembering. Read it at
the start of every session (AGENTS.md rule 1 sends you here). When code
and this file disagree, stop and ask which one is wrong. When a decision
is made or a slice ships, update this file in the same change — including
the Decisions table at the bottom.

**Status: skeleton (Tasks 0–1 done).** The pnpm workspace, root tooling,
and the Fastify server skeleton (`GET /api/health`) exist; everything
else is planned. Full design rationale lives in the predecessor
project's notes (outside this repo); the slice-by-slice build plan and
architecture diagrams live in local, uncommitted scratch (`.scratch/` —
if missing, ask the maintainer). This file is deliberately small and
grows with each shipped slice.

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
| `client/` | React 19 + Vite SPA — live: landing (`/`) + room page (`/r/:id`, Task 2b) with react-router, Tailwind v4, friendly bad-id / room-gone / server-error states, all copy via i18next (EN-only, typed keys); planned: ws client + video tiles (2c/2d), admin auth |
| `server/` | Fastify + `@fastify/helmet` + pino logging — live: `GET /api/health`, `POST /api/rooms` (mint + register, 503 at cap), `GET /api/rooms/:id` (slim view, 404 malformed-or-unknown); planned: ws room signaling (2c), `@fastify/static` + SPA fallback (2e), auth (Task 3) |
| `shared/` | `@amphi/shared` — protocol types + constants; the only thing crossing package lines (live: `PROTOCOL_VERSION`, room-id format + `isRoomId`, caps `MAX_ROOMS`/`MAX_PEERS_PER_ROOM`/`ROOM_TTL_MS`, `RoomView`) |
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
pnpm typecheck        # builds @amphi/shared, then tsc per package
pnpm lint             # oxlint at the root
pnpm build            # all packages (client → vite dist, server → tsc dist)
```

Local dev = two processes: `dev:server` + `dev:client`; Vite proxies
`/api` (and later ws) to the server so the browser sees one origin. The
proxy target honors `AMPHI_DEV_SERVER` (default `http://127.0.0.1:3000`)
when something else occupies 3000. Note Vite's dev server binds
`localhost` as IPv6-only (`[::1]`) by default.

**Editor TypeScript must be the workspace one** (`typescript` is a root
devDependency for exactly this reason). i18next v26's typed-key `t`
types are TS-version-sensitive: on TS 5.9 every `t()` call errors with
`translation:`-prefixed key unions even though TS 6 passes — reproduced
with `npx -p typescript@5.9.3 tsc -b`. If the editor shows key errors
that `pnpm typecheck` doesn't, restart its TS server so it picks up the
workspace TypeScript. A root `tsconfig.json` (solution file referencing
all three packages) exists so language servers starting at the repo
root associate every file with its real project — without it, editors
can check `client/src/*.tsx` outside `tsconfig.app.json` and lose the
`jsx` setting (symptom: `Cannot find name 'h1'`).

Server env knobs: `PORT` (default 3000), `HOST` (default `127.0.0.1` —
loopback-behind-proxy is the reference deployment; override for
containers), `LOG_LEVEL` (default `info`; logs are pino JSON on stdout).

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

## Decisions

| Date | Decision |
|---|---|
| 2026-10-02 | Name: **Amphitheater**. |
| 2026-10-02 | Clean-room rewrite in a fresh repo (this one); prototype stays as reference + behavior oracle (~146 tests). |
| 2026-10-02 | Client: React 19 + Vite SPA (no Next/meta-framework); scaffolded. |
| 2026-10-02 | Signaling: plain `ws`, JSON messages — no Socket.IO (re-examined twice, held). |
| 2026-10-02 | Desktop stays Electron (Jellyfin model: shell loads the same client; no default instance). |
| 2026-10-02 | Server stack: Fastify + helmet + rate-limit + TypeBox; libraries for security/plumbing, hand-written only product logic. |
| 2026-10-02 | Auth: Better Auth (username plugin, synthetic emails, closed registration) — never hand-roll. Storage: Drizzle ORM on `node:sqlite`. |
| 2026-10-02 | SFU: mediasoup v3 (centralized only). |
| 2026-10-02 | Testing: vitest + Playwright (four tiers; standard tools, semantic selectors). |
| 2026-10-02 | Admin: first-user-is-admin + admin-created accounts with one-time password hand-off (prototype's `/scs-admin` pattern, no env admin). |
| 2026-10-02 | Attribution design §4.11 (three layers); Relay upstream found UNLICENSED; repo license deferred. |
| 2026-10-03 | **pnpm workspaces** (`client`/`server`/`shared`, `desktop` later) — supersedes "plain shared/ dir"; tooling deduped to root; `@amphi/shared` as `workspace:*`. |
| 2026-10-03 | Styling: TailwindCSS v4 (`@tailwindcss/vite`) — functional classes now, visual polish is a later dedicated pass. |
| 2026-10-03 | **p2p mesh cut from v1** (biggest scope closure); centralized SFU only. |
| 2026-10-03 | Room ids: prefix-less 16-hex (64 random bits); future modes get their own prefixes. |
| 2026-10-03 | Windows v1 = shell + native Chromium capture (`getDisplayMedia` system/tab audio); **no relay-audio on Windows in v1**; export = portable `.exe`. Linux export = AppImage. |
| 2026-10-03 | Build plan frozen in `.scratch/TASKS.md` (review-sized slices). |
| 2026-10-03 | Per-app audio picker naming: stream names are app self-reports (Discord's voice = "WebRTC…" — Chromium's WebRTC module names it); resolve real app names via the addon's PID (`/proc/<pid>/comm`) and group per-process — in our wrapper layer, vendored addon untouched. |
| 2026-10-03 | Task 1 shipped: pnpm workspace (`client`/`server`/`shared`), tooling deduped to root, `@amphi/shared` = `workspace:*`; server skeleton = Fastify + helmet + pino + `GET /api/health` → `{ok, name, version, uptimeSec}` + first `app.inject()` tests. Notables: pnpm 12's allowlist field is `allowBuilds` (not `onlyBuiltDependencies`); server binds `127.0.0.1` by default; client keeps its scaffold tsconfigs (bundler mode) while server/shared extend `tsconfig.base.json`. |
| 2026-10-03 | Task 2a shipped: room ids minted server-side (prefix-less 16-hex, `randomBytes(8)`, collision-checked); registry is per-app-instance (`buildApp` opts → test isolation; env knobs later with 2c policy); `POST /api/rooms` open until 3d (permissions), returns 201 + `location: /r/<id>` + `RoomView`; caps carried from prototype (50 rooms / 20 peers / 1 h TTL — reaping starts 2c); TypeBox deferred until the first body-bearing endpoint. Fastify lesson: **never `await reply.header()`** — FastifyReply is a thenable that resolves on send; awaiting it deadlocks the handler. |
| 2026-10-03 | Review feedback (2a) folded in: `ROOM_TTL_MS = 60 * 60 * 1000` (tests compare against the imported constant); vertical-spacing style rule added to AGENTS.md (rule 10 — blank lines between guards/work/return); relative imports keep explicit `.js` extensions — required by Node ESM + `moduleResolution: nodenext` (the specifier names the *emitted* file; `rewriteRelativeImportExtensions` exists but the `.js` convention is the boring ecosystem standard). |
| 2026-10-03 | Task 2b shipped: react-router v7 (routes + deep links for `/` and `/r/:id` — the standard tool, one dep); Tailwind v4 via `@tailwindcss/vite` (no config file, `@import 'tailwindcss'`); client depends on `@amphi/shared` (first cross-package import in the browser — bundler resolves its built dist); Vite dev proxy `/api` → server, target overridable via `AMPHI_DEV_SERVER`; client tests = vitest on the api layer only (logic, no DOM — RTL/jsdom wait for real UI in 2d); scaffold cruft removed (App.css, react.svg/hero.png/vite.svg). Ops lessons: Vite binds localhost as `[::1]` only; smoke-test process hygiene — background a `setsid`ed binary directly (never `cd && setsid … &`) and never let one bad `kill` arg abort the rest. |
| 2026-10-03 | 2b review folded in: each `RoomPage` phase is its own component (`LoadingRoom`/`MissingRoom`/`FailedRoom`/`WaitingRoom` — parent is a dumb dispatcher); AGENTS.md rule 10 gained three generalized style rules (extract-per-case to keep functions flat; booleans are `isX`-`hasX`-`canX` predicates; constant tokens are SCREAMING_SNAKE_CASE, runtime references stay camelCase); placeholder copy corrected — no host/guest roles exist, any peer may share. Deps question settled: **keep `fetch`, no axios, no TanStack Query for v1** — platform-standard fetch covers our ~2 endpoints (no interceptors, no retry-critical REST); TanStack Query's server-cache problem mostly doesn't exist here because live state is ws-driven, not polled REST — revisit if Task 3's admin UI grows real list/refetch patterns. |
| 2026-10-03 | 2b follow-up: **i18n via i18next + react-i18next** (user-requested ahead of 2c — copy was about to multiply). All UI copy lives in `client/src/i18n/en.json` with typed keys (`CustomTypeOptions` augmentation — a bad key fails typecheck, not runtime); error states carry codes (`'full'`/`'unreachable'`), components translate at render; AGENTS rule 10 now forbids hardcoded user-facing copy. EN-only for now; a second language is one JSON file + one resources entry. Follow-up verification: cold-cache `pnpm typecheck` green and typo-probe round-trip confirms the key guard fires (TS2345); AGENTS rule 2 now says run typecheck after type-moving changes (not cosmetic ones) and always before review. |
| 2026-10-03 | Editor showed i18n key errors the CLI didn't. Root cause found by reproduction: **i18next 26's redesigned `t` types are TS-version-sensitive** — TS 6.0.2 strips the default-ns prefix correctly, TS 5.9 leaves `translation:`-prefixed unions so every `t()` call fails TS2345. The editor's language server was using bundled TS 5.9. Fix: `typescript@~6.0.2` added as a root devDependency (workspace-wide single copy, editors starting at the repo root resolve it); no i18next downgrade — we're on latest (26.4.2/17.0.15) with nothing newer to take. Follow-up editor issue (`Cannot find name 'h1'` in App.tsx): tsserver checking a .tsx outside its `tsconfig.app.json` project loses `jsx`; added a root solution `tsconfig.json` referencing all three packages so project association is unambiguous from any root. |
| 2026-10-03 | Root solution `tsconfig.json` added (files: [], references → client/server/shared configs). Editor-only fix — no script invokes it (`pnpm typecheck`/`build` stay per-package), `tsc -b` unaffected, verified all green after. |
