# HISTORY.md — append-only decision & change log

Every dated decision and shipped-slice note lives here, oldest first.
This file grows without bound by design; **do not read it wholesale into
a session**. Consult it on demand: grep for a keyword, task number, or
date (`grep -n "Task 2b" .agents/HISTORY.md`) and read only the matching
section. When a decision is made or a slice ships, append one entry here
in the same change — and if it changes _current reality_, also update
`.agents/CONTEXT.md`, which describes only the present.

---

## 2026-10-02 · Name: Amphitheater

Name: **Amphitheater**.

## 2026-10-02 · Clean-room rewrite in a fresh repo

Clean-room rewrite in a fresh repo (this one); prototype stays as
reference + behavior oracle (~146 tests).

## 2026-10-02 · Client: React 19 + Vite SPA

Client: React 19 + Vite SPA (no Next/meta-framework); scaffolded.

## 2026-10-02 · Signaling: plain `ws`, JSON messages

Signaling: plain `ws`, JSON messages — no Socket.IO (re-examined twice,
held).

## 2026-10-02 · Desktop stays Electron

Desktop stays Electron (Jellyfin model: shell loads the same client; no
default instance).

## 2026-10-02 · Server stack: Fastify + helmet + rate-limit + TypeBox

Server stack: Fastify + helmet + rate-limit + TypeBox; libraries for
security/plumbing, hand-written only product logic.

## 2026-10-02 · Auth: Better Auth · Storage: Drizzle on node:sqlite

Auth: Better Auth (username plugin, synthetic emails, closed
registration) — never hand-roll. Storage: Drizzle ORM on `node:sqlite`.

## 2026-10-02 · SFU: mediasoup v3

SFU: mediasoup v3 (centralized only).

## 2026-10-02 · Testing: vitest + Playwright

Testing: vitest + Playwright (four tiers; standard tools, semantic
selectors).

## 2026-10-02 · Admin: first-user-is-admin

Admin: first-user-is-admin + admin-created accounts with one-time
password hand-off (prototype's `/scs-admin` pattern, no env admin).

## 2026-10-02 · Attribution design §4.11 · Relay UNLICENSED · license deferred

Attribution design §4.11 (three layers); Relay upstream found UNLICENSED;
repo license deferred.

## 2026-10-03 · pnpm workspaces

**pnpm workspaces** (`client`/`server`/`shared`, `desktop` later) —
supersedes "plain shared/ dir"; tooling deduped to root; `@amphi/shared`
as `workspace:*`.

## 2026-10-03 · Styling: Tailwind v4

Styling: TailwindCSS v4 (`@tailwindcss/vite`) — functional classes now,
visual polish is a later dedicated pass.

## 2026-10-03 · p2p mesh cut from v1

**p2p mesh cut from v1** (biggest scope closure); centralized SFU only.

## 2026-10-03 · Room ids: prefix-less 16-hex

Room ids: prefix-less 16-hex (64 random bits); future modes get their
own prefixes.

## 2026-10-03 · Windows v1 scope

Windows v1 = shell + native Chromium capture (`getDisplayMedia`
system/tab audio); **no relay-audio on Windows in v1**; export = portable
`.exe`. Linux export = AppImage.

## 2026-10-03 · Build plan frozen

Build plan frozen in `.scratch/TASKS.md` (review-sized slices).

## 2026-10-03 · Per-app audio picker naming

Per-app audio picker naming: stream names are app self-reports
(Discord's voice = "WebRTC…" — Chromium's WebRTC module names it);
resolve real app names via the addon's PID (`/proc/<pid>/comm`) and
group per-process — in our wrapper layer, vendored addon untouched.

## 2026-10-03 · Task 1 shipped: pnpm workspace + Fastify skeleton

Task 1 shipped: pnpm workspace (`client`/`server`/`shared`), tooling
deduped to root, `@amphi/shared` = `workspace:*`; server skeleton =
Fastify + helmet + pino + `GET /api/health` → `{ok, name, version,
uptimeSec}` + first `app.inject()` tests. Notables: pnpm 12's allowlist
field is `allowBuilds` (not `onlyBuiltDependencies`); server binds
`127.0.0.1` by default; client keeps its scaffold tsconfigs (bundler
mode) while server/shared extend `tsconfig.base.json`.

## 2026-10-03 · Task 2a shipped: room minting + slim view

Task 2a shipped: room ids minted server-side (prefix-less 16-hex,
`randomBytes(8)`, collision-checked); registry is per-app-instance
(`buildApp` opts → test isolation; env knobs later with 2c policy);
`POST /api/rooms` open until 3d (permissions), returns 201 + `location:
/r/<id>` + `RoomView`; caps carried from prototype (50 rooms / 20 peers /
1 h TTL — reaping starts 2c); TypeBox deferred until the first
body-bearing endpoint. Fastify lesson: **never `await reply.header()`** —
FastifyReply is a thenable that resolves on send; awaiting it deadlocks
the handler.

## 2026-10-03 · 2a review folded in

Review feedback (2a) folded in: `ROOM_TTL_MS = 60 * 60 * 1000` (tests
compare against the imported constant); vertical-spacing style rule
added to AGENTS.md (rule 10 — blank lines between guards/work/return);
relative imports keep explicit `.js` extensions — required by Node ESM +
`moduleResolution: nodenext` (the specifier names the _emitted_ file;
`rewriteRelativeImportExtensions` exists but the `.js` convention is the
boring ecosystem standard).

## 2026-10-03 · Task 2b shipped: room page + landing

Task 2b shipped: react-router v7 (routes + deep links for `/` and
`/r/:id` — the standard tool, one dep); Tailwind v4 via
`@tailwindcss/vite` (no config file, `@import 'tailwindcss'`); client
depends on `@amphi/shared` (first cross-package import in the browser —
bundler resolves its built dist); Vite dev proxy `/api` → server, target
overridable via `AMPHI_DEV_SERVER`; client tests = vitest on the api
layer only (logic, no DOM — RTL/jsdom wait for real UI in 2d); scaffold
cruft removed (App.css, react.svg/hero.png/vite.svg). Ops lessons: Vite
binds localhost as `[::1]` only; smoke-test process hygiene — background
a `setsid`ed binary directly (never `cd && setsid … &`) and never let
one bad `kill` arg abort the rest.

## 2026-10-03 · 2b review folded in

2b review folded in: each `RoomPage` phase is its own component
(`LoadingRoom`/`MissingRoom`/`FailedRoom`/`WaitingRoom` — parent is a
dumb dispatcher); AGENTS.md rule 10 gained three generalized style rules
(extract-per-case to keep functions flat; booleans are
`isX`-`hasX`-`canX` predicates; constant tokens are SCREAMING_SNAKE_CASE,
runtime references stay camelCase); placeholder copy corrected — no
host/guest roles exist, any peer may share. Deps question settled:
**keep `fetch`, no axios, no TanStack Query for v1** — platform-standard
fetch covers our ~2 endpoints (no interceptors, no retry-critical REST);
TanStack Query's server-cache problem mostly doesn't exist here because
live state is ws-driven, not polled REST — revisit if Task 3's admin UI
grows real list/refetch patterns.

## 2026-10-03 · 2b follow-up: i18n (i18next, typed keys)

2b follow-up: **i18n via i18next + react-i18next** (user-requested ahead
of 2c — copy was about to multiply). All UI copy lives in
`client/src/i18n/en.json` with typed keys (`CustomTypeOptions`
augmentation — a bad key fails typecheck, not runtime); error states
carry codes (`'full'`/`'unreachable'`), components translate at render;
AGENTS rule 10 now forbids hardcoded user-facing copy. EN-only for now;
a second language is one JSON file + one resources entry. Follow-up
verification: cold-cache `pnpm typecheck` green and typo-probe
round-trip confirms the key guard fires (TS2345); AGENTS rule 2 now says
run typecheck after type-moving changes (not cosmetic ones) and always
before review.

## 2026-10-03 · Editor incidents: TS-5.9/i18next skew, then lost `jsx`

Editor showed i18n key errors the CLI didn't. Root cause found by
reproduction: **i18next 26's redesigned `t` types are
TS-version-sensitive** — TS 6.0.2 strips the default-ns prefix
correctly, TS 5.9 leaves `translation:`-prefixed unions so every `t()`
call fails TS2345. The editor's language server was using bundled TS
5.9. Fix: `typescript@~6.0.2` added as a root devDependency
(workspace-wide single copy, editors starting at the repo root resolve
it); no i18next downgrade — we're on latest (26.4.2/17.0.15) with
nothing newer to take. Follow-up editor issue (`Cannot find name 'h1'` in
App.tsx): tsserver checking a .tsx outside its `tsconfig.app.json`
project loses `jsx`; added a root solution `tsconfig.json` referencing
all three packages so project association is unambiguous from any root.
No script invokes it (`pnpm typecheck`/`build` stay per-package), `tsc
-b` unaffected, verified all green after.

## 2026-10-03 · Docs reorganized: `.agents/`, CONTEXT/HISTORY split

CONTEXT.md moved to `.agents/CONTEXT.md`; the ever-growing dated
decisions table moved out into this file (`.agents/HISTORY.md`, dated
sections instead of a table for partial reads). Discipline: CONTEXT
describes only the present and is read every session; HISTORY is
append-only, consulted on demand (grep + read the matching section),
never loaded wholesale. AGENTS.md rule 1 updated accordingly.

## 2026-10-03 · Task 2c-1 shipped: ws room core

Task 2c-1 shipped (first of three 2c sub-slices): `GET
/api/rooms/:id/ws` via **`@fastify/websocket`** (the standard Fastify
plugin wrapping battle-tested `ws` — rule 3's "use the standard tool");
strict join handshake (first frame must be a valid `join` carrying the
client's `PROTOCOL_VERSION`; mismatch → `error` frame with a code,
then close 1008); `welcome` replies with the server's version + the
joiner's `PeerId` + a snapshot of existing peers; `peer-joined` /
`peer-left` fan-out; v1 has **no client messages after join**, so
anything post-join is `invalid-message`. **Peers are their sockets**:
the room registry's `peers` map holds `{id, socket}`, making it the
single source of truth for both membership counts (REST `peerCount` is
now live) and fan-out — no parallel structure to drift. Inbound frame
cap `MAX_MESSAGE_BYTES` (64 KiB, shared) enforced by `ws`'s own
`maxPayload` — oversized frames close with 1009 before app code runs
(media never crosses ws, so signaling JSON is tiny). `RegistryOptions`
grew `maxPeers` for tests. Tests: **real sockets** on an ephemeral
listening port (light-my-request cannot upgrade, hence `ws` +
`@types/ws` as server devDeps) — 10 tests covering welcome/join/leave,
skew, unknown/malformed ids, full rooms, oversize frames, live
peerCount. Lesson learned: when the server pushes immediately after
the 101 upgrade (rejections), the client's open/message/close fire in
one same-tick burst — **subscribe before awaiting `open`** or the
message listener misses its event (a 5 s test hang, not a server bug;
reproduced clean outside vitest first). Deferred to 2c-2/2c-3:
origin check, per-peer message rate limit, join timeout, room TTL
reaping (registry's injectable `now` hook is waiting for it).

## 2026-10-03 · Task 2c-2 shipped: ws hardening — origin gate, join timeout

Task 2c-2 shipped: **origin gate** — the ws upgrade's `Origin` must be
same-host under either scheme (`https://host` behind Caddy, plain
`http://host` in dev/containers) or in the allowlist: the built-in Vite
dev origin (`http://localhost:5173`, harmless in prod — nothing else
can claim localhost) plus `AMPHI_ALLOWED_ORIGINS` (comma-separated env,
assembled in index.ts like PORT/HOST). Browsers always send Origin on
ws upgrades, so a missing header = non-browser client we didn't invite
→ close 1008 with no error frame (browsers can't read it cross-origin
anyway; the pino log carries the why). Rejection happens post-upgrade
but before any room state is touched — participation is what matters,
not handshake aesthetics. **Join timeout** (10 s default,
`joinTimeoutMs` app option for tests): a socket that never completes
the handshake is closed; the timer is `unref`ed so it never holds the
process open. **Rate limit deferred to 2d, deliberately**: with
close-on-first-invalid semantics a peer tops out at two frames in its
lifetime, so a per-peer limiter is unreachable and untestable today —
it ships when 2d introduces sustained post-join messages. Tests +6
(cross-origin, origin-less, dev-origin, allowlist option, join
timeout, joined-peer-outlives-timeout); ws test helper now defaults to
a same-origin header. Note: your own `tsx watch` dev server picks
these changes up on reload — nothing to restart.

## 2026-10-03 · Task 2c-3 shipped: room TTL reaping — Task 2c complete

Task 2c-3 shipped: rooms now die. Semantics (matches the Concepts
entry): a room's `expiresAt` is `createdAt + ttl` at mint, and **every
transition to empty re-arms it** — leaving restarts the countdown from
the last-peer-left moment, so an actively-used room can never be
reaped and a never-joined room lives exactly its TTL. The reaper is a
30 s `setInterval` inside the registry (`unref`'d so tests and shutdown
never hang), skipping occupied rooms even past expiry — the late-joiner
edge: peer joins a room whose expiry passed between sweeps → room
survives, and its eventual leave re-arms the clock. **Zero ws-layer
changes**: `removePeer` was already the single choke point for leaves,
which is the narrow-interface design paying off. The registry stays
logger-free via an `onReap` callback the app wires to a `room reaped`
pino log (rule 6). Tests +6: injected-`now` boundary checks (reap at
ttl−1 vs ttl), occupied-room safety, re-arm-from-leave, `onReap` hook,
fake-timer interval test (`vi.useFakeTimers` covers both the interval
and `Date.now`), and a REST-level poll proving a reaped room 404s.
`RegistryOptions` grew `reapIntervalMs` and `onReap`; `reap()` is also
public for manual sweeps. Task 2c (ws room core) is complete.

## 2026-10-04 · Client ws shipped: live room presence

The browser now speaks the 2c protocol (a bridge slice the frozen plan
implicitly assumed before its 2d identity work). Client shape:
`roomSocket.ts` — `connectToRoom(roomId, handlers, SocketCtor?)`, a thin
handshake walker (join with `PROTOCOL_VERSION` on open, frames →
handler calls, unknown frames **ignored not fatal** for forward
compat); the SocketCtor parameter is dependency injection so tests
drive a `FakeWebSocket` double instead of the network. `useRoomSocket`
— React state machine `connecting → joined{you, peers} →
ended{reason}`; membership updates via functional setState guarded by
an `isJoined` predicate; a close after a server error keeps the code,
any other close is `connection-lost`; **no auto-reconnect in v1** (short-
lived room page — an explicit reload prompt is the honest UI; revisit
if it annoys). `RoomLive`/`RoomStatus` — RoomPage's `ready` phase now
renders live presence ("In the room: N", waiting copy kept); ended
copy via `ENDED_COPY_KEYS` map (codes → typed i18n keys, never prose
in logic). Shared grew `parseServerMessage` (mirror of the client
parser, per-case validators). Vite proxy gained `ws: true`. Test stack
grew up: **RTL + jsdom entered** (`@testing-library/react` +
`@testing-library/dom` + `jsdom`, devDeps — the standard React testing
stack) — per-file `// @vitest-environment jsdom` pragmas keep `api.test`
node-fast. Lessons: vitest `include` needed `{ts,tsx}` for `.test.tsx`;
RTL auto-cleanup never registers without vitest `globals`, so tests
call `afterEach(cleanup)`; oxlint's `set-state-in-effect` warn is
wrong for reset-on-dep-change (socket IS an external system — targeted
disable with why-comment). Verified end-to-end against the running dev
stack: REST mint → Vite ws proxy → origin gate → two joins →
welcome/peer-joined/peer-left round trip. Next: 2d identity (names
with join, PeerView grows, rename).

## 2026-10-04 · Task 2d shipped: guest identity

Anonymous adjective-noun names (old-app carryover — word lists moved
verbatim into shared, `quiet-falcon` style, hyphenated lowercase).
**`PROTOCOL_VERSION` bumped 1 → 2**: join now carries `displayName`,
`PeerView` grew `displayName`, and `rename`/`peer-renamed` joined the
unions — breaking enough to justify the bump, and the mismatch
machinery from 2c paid for itself immediately (old tabs get the clean
"out of sync — reload" error; copy made direction-neutral). Name rule:
`isValidDisplayName` — 1–32 chars, trimmed, no control chars — shared
by both parsers, so a name is valid everywhere or rejected at the
border; the server stores exactly what parsed (no silent rewriting).
Client identity: `ensureDisplayName()` — localStorage-backed
(`amphi.displayName`), regenerates over stored garbage rather than
trusting it. Rename UX: server **echoes `peer-renamed` to the renamer**
(single source of truth — the UI updates on confirmation, never
optimistically); the hook applies self-renames to `yourName`, everyone
else's to the roster. Roster renders names with a `(you)` marker;
rename form validates with the shared rule and trims on submit.
**The deferred rate limit landed**: per-connection sliding window
(20 msgs / 10 s, constants in shared; `rate-limited` joined
`RoomErrorCode`) — a closure array per socket, so it dies with the
connection; injectable `now` in `WsOptions` (threaded via `AppOptions`,
already carrying the registry's `now`) makes the flood test
deterministic with a frozen clock. Garbage still self-terminates on
its first frame — the limiter only counts valid post-join traffic.
Two lessons re-learned the hard way: (1) `@amphi/shared` resolves to
`dist/` — **rebuild shared before running server tests** after protocol
changes (stale-dist symptoms: parsers accept old shapes, version
checks misfire); (2) the 2c same-tick burst bites test harnesses too —
a 21-frame rename flood arrives in one event-loop turn, and
`once`-per-await drains drop everything after the first frame; collect
with a standing listener. Verified end-to-end against the running dev
stack: named joins, rename echo + fan-out. Next: 2e (`@fastify/static`

- SPA fallback + Playwright web e2e).

**Review feedback folded in (same change):** `shared/src` split by
concern into `rooms.ts` / `names.ts` / `protocol.ts` / `health.ts`,
exposed as **subpath exports** (`@amphi/shared/rooms`, …/names,
…/protocol, …/health) — no barrel file, each consumer imports the
module it needs; the RoomLive monolith split into `pages/room/`
(`RoomLive` wiring, `RoomStatus` phase dispatcher, `Roster`,
`RenameForm`, test moved to match); FakeWebSocket's readyState magic
numbers replaced with a spec-named `READY_STATE` const (WHATWG values,
CONNECTING/OPEN/CLOSING/CLOSED) plus a static OPEN for constructor
parity.

## 2026-10-04 · Task 2e shipped: static serving + web e2e — Task 2 complete

`@fastify/static` (dep justification: the official Fastify file server,
same `send` core as express.static — rule 3's "standard tool") serves
`client/dist` **when it exists**: one process, one port — the
container/prod shape. Dev never builds dist, so dev servers and unit
tests stay two-process/Vite. SPA fallback via `setNotFoundHandler`:
non-api GET/HEAD gets `index.html` (`cache-control: no-cache` — the
shell must stay fresh; hashed assets carry their own keys; sendFile's
own cache header disabled because it clobbers), unknown `/api/*` and
non-GET keep JSON 404s. `AppOptions.clientDist` injects a fixture dir
so the 4 static tests are deterministic regardless of whether a real
build sits at the default path. New workspace package `@amphi/e2e`:
Playwright Chromium against the **served build** — root `test:e2e`
builds shared → server → client, config boots the _built_ server
(`node dist/index.js`, not tsx) on :4318 (3000/5173 belong to dev),
`/api/health` readiness. Tests: two browser contexts (= two separate
localStorage identities, like two real people) — create room → deep
link (exercises the SPA fallback cold) → both rosters "(2)" with one
"(you)" each → rename propagates to both → one leaves → "(1)"; plus
the bad-id page. e2e's script is named `e2e` (not `test`) so `pnpm -r
test` never pulls browser tests into the unit gate. Lesson: Playwright
matches `*.test.ts`/`*.spec.ts`, not `*.e2e.ts`. `.gitignore` grew
`test-results/`/`playwright-report/`. **Task 2 (rooms, ws, identity,
serving) is complete; Task 3 (users + admin) is next.**

**Review feedback folded in (same change):** e2e tsconfig gained
`@types/node` (playwright.config's `process` was untyped); the static
block moved out of app.ts into `server/src/static.ts`
(`registerStaticSpa`) and now follows the @fastify/static README's SPA
recipe exactly — hashed assets get `maxAge: "30d", immutable: true`
(previously plain etag revalidation), the shell stays uncached at both
`/` (explicit route, since the plugin would otherwise apply the asset
policy to index.html) and the fallback (`no-cache` header with
sendFile's own cache header off). The existsSync conditional remains a
deliberate, logged deviation from plain boilerplate: dev servers and
unit tests run without building the client; a container that forgets
the build logs "API-only mode" instead of crashing.

## 2026-10-04 · Task 3 shipped: users + admin (3a–3e) — accounts, sessions, first-user-is-admin, permissions, admin pane

**3a — database + migrations.** `node:sqlite` via Drizzle, per the
frozen plan. The catch: drizzle's _stable_ line (0.45) has **no
node:sqlite driver** — its docs page for it is a known hallucination
(docs issue #681); the driver shipped only in the 1.0 line. Resolved by
pinning `drizzle-orm@1.0.0-rc.4` + `drizzle-kit@1.0.0-rc.4`, which is
exactly what better-auth 1.7.7's peer ranges call for. Schema
(`src/db/schema.ts`) is Better Auth's storage contract (core
user/session/account/verification + username and admin plugin columns),
hand-written because the standalone `@better-auth/cli` lagged the lib
(1.4 vs 1.7) — the auth integration tests are the contract check.
Migrations: `drizzle-kit generate` → committed `server/drizzle/`,
applied on every boot (`openDatabase`), FK pragma on (cascades are
load-bearing for account deletion); `:memory:` gives tests throwaway
DBs; `AMPHI_DB_PATH` moves the file (default `data/amphi.db`,
gitignored). `@better-auth/cli` removed again (lagged, unused).
Drizzle v1 API deltas hit en route: `drizzle({ client })` object form,
`schema` config key now relations-only, `NodeSQLiteDatabase` spelling.

**3b — Better Auth core.** Mount at `/api/auth/*` the documented
Fastify way (rebuild a Fetch Request from Fastify's parsed pieces;
auth is JSON-only so this is lossless). Username plugin + synthetic
emails (`<username>@users.amphi.internal`, lowercased to match the
plugin's normalization); closed registration enforced in
`hooks.before` on `/sign-up/email` (403 once any user exists). Two
doc-vs-runtime mismatches, both settled by reading the installed
dist: 1.7.x `hooks.before` is a **single function** (the {matcher,
handler} array shape is plugin-only), and its hook ctx type lacks
`path`/`body` (runtime has both) — take `unknown`, narrow, and pin
behavior with tests. The typed instance export doesn't exist; the
usable type is `ReturnType<typeof createAuth>` with the config inline
(extracting the config to a typed function degrades plugin inference —
tried, reverted).

**3c — first-user-is-admin + last-admin guard.** Role set in
`databaseHooks.user.create.before` (count==0 → admin): server-side
only, never request-body-reachable. Login page flips on
`GET /api/setup`: fresh instance → "Set up Amphitheater" form;
after → plain sign-in. Last-admin guard (409 `last-admin`) on the
admin API's role-change and delete paths.

**3d — permissions slice.** `POST /api/rooms` requires a session
(401 anonymous; joining stays open — a link is still the only thing a
watcher needs). Landing flips on session state (useSessionUser seam):
signed-in → create + sign out (+ Admin link for admins); anonymous →
join-only copy + sign-in link. Tagline dropped "No accounts".

**3e — admin pane.** `server/src/admin.ts`: `GET /api/admin/rooms|users`,
`POST /api/admin/users` (12-char one-time password generated
server-side, returned once, `createUser` carries plugin fields via
`data:` and needs the admin's headers forwarded — admin-plugin
endpoints are `requireHeaders`), role change + delete behind the
last-admin guard. Client `/admin`: 5 s-polled rooms + accounts tables
(reads via shared `@amphi/shared/admin` types), account-creation form,
once-only one-time-password hand-off card (copy button + selectable
fallback), role/delete actions with last-admin copy. `listRooms()`
added to the registry (newest-first snapshot).

**e2e reworked.** Fresh throwaway DB per run; setup project creates
the administrator through the real setup screen and saves
storageState for the main project. Tests: admin+guest room flow,
admin pane end-to-end (create → OTP signs in → not-admin →
last-admin guard), bad-link.

**Hard-won lessons this task:** (1) **Playwright loads the config
module in every worker** — a top-level `rmSync` of the e2e DB deleted
the live database out from under the running webServer, surfacing as
sqlite "attempt to write a readonly database". The wipe now lives in
the webServer shell command (runs exactly once, pre-boot). Diagnosis
was slowed by playwright hiding webServer _stdout_ (pino lives there;
only stderr shows) — redirect to a file when debugging. (2) Server
vitest now runs `fileParallelism: false`: scrypt (auth tests) vs
timing-sensitive ws tests starved each other's budgets in concurrent
files. (3) `pkill -f "node server/dist/index.js"` matches your own
bash wrapper — use `pkill -f "dist/[i]ndex.js"` or kill by port. (4)
The username plugin's default charset is `[a-zA-Z0-9_.]` — no
hyphens; e2e usernames use underscores.

Also: `.env.example` + local `.env` (gitignored) with generated
`BETTER_AUTH_SECRET`; dev script loads `--env-file-if-exists`.
username plugin charset mirrored in the admin create endpoint.
Origins deduplicated into `server/src/origins.ts` (shared by ws gate
and Better Auth `trustedOrigins`; Vite's IPv6 `[::1]:5173` form
added). Server suite: 64 tests; client: 39; e2e: 4. **3f (desktop
token auth) intentionally deferred**: it's a cross-origin design
decision (bearer/API-key plugin vs token row) plus useless until the
desktop client exists — decided with the maintainer before 5b.

**Review feedback folded in (same change):** `/api/needs-setup` renamed
to `GET /api/setup` (route names the concept, body carries the state);
`CODE_TO_COPY_KEY` → `AUTH_FAILURE_COPY_KEYS` mirroring `ENDED_COPY_KEYS`,
with the `unexpected` fallback folded into the constant so the exported
type is one alias; the admin poll effect extracted to
`pages/admin/useAdminSnapshot.ts` (hook-per-file pattern); both tables
split — `RoomRow`/`UserRow` components, `formatTimestamp` moved to a
neutral `format.ts` (was oddly exported from RoomsTable).

**Review feedback folded in (same change, cont'd):** the synthetic-email
template existed in three places (sign-up hook, admin create-user,
client setupAccount) with the domain constant duplicated server-side —
extracted to `syntheticEmail()` + `SYNTHETIC_EMAIL_DOMAIN` in
`@amphi/shared/names` (identity rules live there); all three call
sites now share it.

## 2026-10-05 · Refactor before Task 4: one app shape + routes/ directory

Two structural debts from Task 3, paid down before the SFU lands.

**One app shape.** `buildApp` no longer conditionally wires subsystems:
`auth` and `db` are _required_ options. Previously rooms/ws/static/health
tests built apps without them, which meant the test suite ran a
different app than production — and a forgotten wire-up in index.ts
would have booted a server with room creation ungated (a silent,
security-relevant degradation). Tests now share
`server/test/helpers.ts`: `buildTestApp()` (fresh `:memory:` database,
auth, full app — the production shape) and `bootstrapAdmin(app)`
(first-user sign-up + sign-in → session cookie). Database lifecycle:
every `buildTestApp()` call opens a private in-RAM sqlite (~1 ms incl.
migrations), nothing touches disk, it dies with its handle when the
test closes it — each app starts virgin, so nothing ever needs
"clearing". Cost is linear in tests, not exponential: suites that
don't assert identity just skip `bootstrapAdmin` (the only heavy part
is scrypt, ~100 ms per bootstrap, paid where it already was paid).
New test pinning the gate: POST /api/rooms 401s anonymous. `clientDist`
stays an optional probe — it gates on the _filesystem_ (was the client
built?), not on wiring that could be forgotten.

**routes/ directory.** `server/src/` had route handlers spread across
`app.ts`/`admin.ts`/`roomWs.ts`/`static.ts` at the top level. Now
`src/routes/` holds one file per route family — `health`, `setup`,
`auth` (the Fastify↔Fetch mount), `rooms` (mint + slim view, the 3d
gate), `admin`, `roomWs`, `static` — and `app.ts` shrank to a ~60-line
composition root. Session lookup deduplicated into `src/session.ts`
(`readSession`: the Fastify→Better Auth bridge both gates share).
Business logic stays in `src/rooms.ts` (registry), `src/auth.ts`
(factory), `src/db/`. Watch the relative-path traps when moving:
`createRequire`/`new URL` specifiers gain a `../`, import paths to
`origins`/`rooms`/`db` gain one too.

Gates after: server 65 (was 64), client 39, e2e 4/4, typecheck, lint.

## 2026-10-05 · Admin writes: three-dots menu + in-app confirmation

Per-row "Make administrator/Make user" and "Delete" buttons were one
misclick away from irreversible writes. Now they sit in a kebab menu
and both go through a confirmation that names the account.

- **Kebab menu** = `@radix-ui/react-dropdown-menu` (the client's first
  UI dependency, justified in CONTEXT). The alternative — hand-rolling
  outside-click, Escape, arrow-key focus and ARIA menu semantics — is
  precisely the fiddly behavior the library is battle-tested for, and
  Task 4c tile controls will reuse it. Component: `components/KebabMenu.tsx`.
- **Confirmation** = native `<dialog>` + `showModal()` in
  `components/ConfirmDialog.tsx` — platform tool, zero deps: modal
  focus trap, Escape (the `cancel` event, prevented so parent state is
  the single source of open/closed), and the backdrop come free.
  **jsdom 30 implements no `<dialog>` methods at all** (long-standing
  gap); AdminPage tests stub `showModal`/`close` in `beforeAll` —
  prod code stays clean, and the real interaction is covered by the
  e2e (kebab → menuitem → dialog confirm).
- Flow lives in `UsersTable` (owner of guarded writes since Task 3):
  rows emit intents, a `PendingWrite` discriminated union drives one
  dialog, confirm runs the guarded write. `UserRow` props unchanged.
- Radix in jsdom: opens on pointerdown, so the test helper fires
  `pointerDown` + `click` together; items portal to body, so
  `findByRole("menuitem")` after opening.

Gates after: client 42 (was 39), server 65, e2e 4/4, typecheck, lint.

## 2026-10-05 · Admin pane repaints immediately after writes

The tables were poll-only (5 s), so every write — create, promote,
delete — sat invisible until the next tick. Fix: `useAdminSnapshot`
now exposes its fetch as `refresh()`; the pane calls it the moment a
write succeeds (create callback, `UsersTable.onChanged` after each
guarded write). The poll stays as catch-up for external changes.
`isBusy` deliberately spans write + refetch: controls stay locked
until fresh rows paint — that lock is the write's loading state, no
separate spinner needed. `refresh` swallows its own failures (the
loadFailed flag) so a failed repaint never masquerades as a failed
write; the error copy stays reserved for the write itself.

Gates after: client 44 (+2), server 65, e2e 4/4, typecheck, lint.

## 2026-10-05 · Task 4a: mediasoup signaling (server)

The media plane exists: a browser can now negotiate WebRTC
transports, produce a screen share, and have peers consume it — all
through the room ws, no new endpoints.

- **`mediasoup@3.28`** joins the server (the SFU — the one dependency
  this task exists to adopt; justification in CONTEXT). pnpm 12
  denied its postinstall; allowed deliberately via the repo's
  existing `pnpm-workspace.yaml` `allowBuilds` map (esbuild was
  already there). Two 3.28 API realities: `createWorker()` is async,
  and shipped types live under the `mediasoup/types` subpath — the
  root exports runtime values only.
- **Protocol v3** (shared): seven media request/reply pairs,
  `new-producer` fan-out, welcome's `producers` late-join snapshot,
  four media error codes (`unknown-transport`, `unknown-producer`,
  `already-shared`, `media-failed`) that error WITHOUT closing —
  races like "producer stopped while consuming" are normal life,
  unlike malformed frames. Media replies carry no request id: one
  outstanding media request per client at a time (documented
  contract). RTP/DTLS structs are opaque `object`s on the wire;
  mediasoup validates them authoritatively at the transport call.
- **`server/src/media.ts`**: one worker + one router for the process
  (homelab scale; multi-worker is a measured decision, not a
  default), worker spawns lazily on first share — idle servers and
  every non-media test pay nothing. Per peer: 1 send + 1 recv
  transport, 1 producer per kind; self-consume reads as
  unknown-producer (sharers preview locally). Teardown methods RETURN
  what closed; `mediaSignaling.ts` + `wire.ts` (OPEN-guarded sends —
  async replies can outlive their socket) do the fan-out. Codecs:
  Opus + VP8; consumers unpaused from birth.
- **Wire-up**: welcome carries the producer snapshot; produce fans
  `new-producer`; stop/leave close producers and their consumers
  room-wide (`producer-closed` + per-owner `consumer-closed`);
  registry reap closes the room's media state as a safety net; app
  close shuts the worker. Media messages share the existing
  sliding-window rate limiter (a full share flow is ~9 messages,
  under the 20/10 s cap). Env: `AMPHI_MEDIA_LISTEN_IP` (default
  `127.0.0.1`; Docker wants `0.0.0.0` + `AMPHI_MEDIA_ANNOUNCED_IP`
  with the UDP 40000-49999 range published), `AMPHI_RTC_MIN_PORT`/
  `AMPHI_RTC_MAX_PORT`.
- **Tests**: new `mediaSignaling.test.ts` — real worker, signaling
  level, crafted-but-valid RTP/DTLS structs (3.28 requires explicit
  payloadTypes); one worker per suite, fresh room per test, buffered
  per-type frame reader for teardown bursts. Client fixtures updated
  for v3 (welcome without `producers` now parses to null — that's the
  skew guard doing its job; RoomStatus maps the four new codes to
  copy pending 4b's client-side split of request vs connection
  errors).

Gates: server 74 (was 65, +9), client 44, e2e 4/4, typecheck, lint.

## 2026-10-05 · Media module split + architecture diagrams in CONTEXT

`src/media.ts` (460 lines) and `src/mediaSignaling.ts` (250) grew
past comfortable review size. Both are now packages, one file per
concern — the seams were already there (state vs. mediasoup calls
vs. frame handling); the split just made them explicit contracts:

- `src/media/`: `types.ts` (shared shapes), `routerResource.ts`
  (lazy one-worker-one-router lifecycle + ICE binding),
  `roomState.ts` (bookkeeping maps, the largest file at ~125
  lines), op files `transport.ts`/`produce.ts`/`consume.ts`/
  `teardown.ts`, `index.ts` composing them into the public API.
  No behavior change — the ops are the old methods verbatim,
  lifted onto (state, router) deps instead of closures.
- `src/mediaSignaling/`: `index.ts` (dispatch switch, now three
  lines per case), `context.ts` (SignalContext + reply), frame
  handlers `transport.ts`/`share.ts`/`watch.ts`/`teardown.ts` —
  named for who sends them, matching the flow diagrams.
- The 4a wiring + share-session mermaid diagrams are saved in
  CONTEXT.md under "Media plane wiring (4a)".

Gates after: server 74, client 44, e2e 4/4, typecheck, lint —
identical to before the split (pure refactor).

## 2026-10-05 · Task 4b — client share

The sharer's side of the media plane, riding 4a's protocol v3:

- `roomSocket` grew media request plumbing: `mediaRequest` correlates
  one outstanding request to its matching reply type (the protocol's
  no-request-id contract), `mediaSend` covers the reply-less frames
  (stop-produce). The deferred error split landed WITH it: the four
  media codes reject the pending request and never reach
  `onRejected` — `EndedReason` excludes them by type now, so a
  failed share can't masquerade as a dead room. A fatal code while
  pending does both (reject + end), keeping the close-reason honest.
- `src/media/shareClient.ts`: getDisplayMedia (video + screen/tab
  audio — a mic never appears) → Device load → send transport →
  produce per track, mediasoup-client's connect/produce events
  mapped onto the request/reply frames. DI (capture + device) keeps
  tests off real capture. Stop is idempotent and covers the browser
  stop bar via track `ended`. `useScreenShare` walks
  idle→starting→sharing→failed and stops the capture on unmount or
  room end.
- UI: `ShareControls` (four phases, failure codes → copy via
  ERROR_COPY_KEYS) + muted `SelfPreview` (self-consume isn't a thing
  server-side). Waiting copy yields while sharing. mediasoup-client
  added — the browser half of the SFU; justification in CONTEXT.
- Tests: +23 client (socket correlation/split paths, full share
  sequence + both stop paths + capture denial + already-shared
  cleanup against fake device/transport mirroring mediasoup-client
  semantics, hook phases, controls rendering), e2e: denied-capture
  path headless (honest copy, room survives). Manual capture
  checklist at `.scratch/CAPTURE-CHECKLIST.md`.

Gates: server 74, client 67, e2e 5, typecheck + lint PASS.

## 2026-10-05 · A dismissed capture picker is quiet (4b review follow-up)

NotAllowedError from getDisplayMedia (Cancel/Escape in the picker)
is a change of mind, not a failure: shareClient throws
`capture-cancelled`, useScreenShare logs it and lands in idle — no
error copy. The `failed` phase excludes the code BY TYPE
(`Exclude<ShareErrorCode, "capture-cancelled">`), so it can never
render as an alert. Real capture failures keep the error treatment —
including a missing navigator.mediaDevices entirely (probed in
headless Chromium: mediaDevices is undefined there, not a denial), so
the default capture guards it and fails honestly instead of throwing
a TypeError. e2e covers both: the quiet cancel branch (picker's
NotAllowedError injected via addInitScript — headless has no picker)
and the honest-failure branch (headless's real missing-mediaDevices
shape), each asserting the room survives.

## 2026-10-05 · Task 4c: the watch side — shares become tiles

Watching: `media/watchClient.ts` (one lazy Device + one recv
transport shared by every consumer, one consumer per other-peer
producer, tracks grouped by sharer; a raced/failed watch just never
becomes a tile — `close()` tears down and resets for reuse),
`media/useWatchedShares.ts` bridging room producers state to the
watcher via useSyncExternalStore (own producers skipped — sharers
preview locally; watcher closes on session end and unmount). UI:
`ShareTiles`/`ShareTile` — one tile per sharer on the squarest grid
(`tileGrid()`, pure + unit-tested), per-tile mute (MUTED BY DEFAULT —
browsers block unmuted autoplay without a gesture, and surprise
screen audio is rude) + volume + container fullscreen. Structural
change with the slice: `mediaRequest` became a FIFO QUEUE in
roomSocket — sharing and watching are independent callers on one
socket, so the one-outstanding-request contract is now enforced at
the socket, not by UI discipline. consumer-closed frames are
deliberately inert client-side (announceTeardown always pairs them
with producer-closed, and tiles key off producers).

e2e grew the one test where media genuinely flows end to end: an
injected synthetic canvas capture shares through REAL ICE/DTLS/SRTP
and a second page watches the live tile via the late-join snapshot
(debugging note: captureStream only captures on paint — the canvas
must keep repainting or the producer ships silence; verified with a
patched RTCPeerConnection probe: both directions reached
ice:connected, tile readyState 4).

Gates: server 74, client 93, e2e 7, typecheck + lint PASS. Manual
watch-side checklist appended to `.scratch/CAPTURE-CHECKLIST.md`.

## 2026-10-05 · Task 3f: bearer auth — decision + endpoint

Decision (user's call): **Better Auth's bearer plugin**, not API
keys. The desktop app is a different origin, so cookies can't cross;
bearer() lets the existing session token ride the Authorization
header, and sign-in hands it to non-cookie clients in a `set-auth-token`
response header. Zero new dependencies (ships in better-auth core,
which mattered), zero route changes — `readSession` already forwards
request headers to `getSession`, so rooms + admin gates accepted the
header for free. Session lifetime stays at the 7-day Better Auth
default: the desktop re-signs-in on lapse rather than stretching
expiry globally. Room WS stays account-free (join is open to guests;
WebSocket can't carry headers — a future need would be a protocol
change, decided separately). API keys deliberately NOT taken: no
second credential type to build UI for; revisit if device-revocation
UX ever demands it.

Server change: one import + one plugin entry in `src/auth.ts`. Tests
+5 (`test/bearerAuth.test.ts`): cookie-free sign-in → create room →
admin API, garbage-token 401, anonymous 401. Gates: server 79, client
93, e2e 7, typecheck + lint PASS.

## 2026-10-05 · Task 4d slice 1: pin/spotlight + picture-in-picture

User pulled 4d forward and scoped it: freeflow layout DROPPED
(ignore), share profiles approved for slice 2 with my proposed
presets; each slice reviewed separately. This slice is viewer-local
only — no protocol, no server. Pin: ShareTiles holds pinnedId and
swaps the squarest grid for a stage+strip layout (pinned share fills
the area, rest in a scrollable w-64 strip). Pinning a lone share is
allowed on purpose — it stays big when a second sharer joins. A stale
pin can't outlive its share: the pinned share disappearing falls back
to the grid by construction (find + filter). PiP: per-tile button via
requestPictureInPicture, enter/leave events mirror the label (same
pattern as fullscreenchange). Feature-detected, hidden where the JS
API is absent — user's correction folded in: Firefox HAS PiP, as a
browser overlay, not the JS API; hiding our button there is correct
(its users keep the browser's own affordance, no dead button).

Tests +6 client: pin absent without parent callback, aria-pressed
round-trip via rerender, PiP hidden in jsdom shape, PiP enter/exit
against API stubs (raw dispatchEvent needs act() to flush the React
re-render), stage/strip DOM shape + unpin restores grid, stale-pin
fallback on rerender. Two-tile queries scope by sharer name (two Pin
buttons — getByRole alone is ambiguous). Gates: server 79 (untouched),
client 99, e2e 7, typecheck + lint PASS. Manual pin/PiP checks
appended to the capture checklist.

Review follow-up (same slice, pre-commit): ShareTile.tsx had grown to
~190 lines carrying four element behaviors, so they moved into one
hook per concern beside it — useShareVideo.ts (track→srcObject
attachment, owns the jsdom-MediaStream guard), useTileAudio.ts
(mute/volume → element), useTileFullscreen.ts (state mirror +
toggle), useTilePip.ts (feature detect + state mirror + toggle).
ShareTile.tsx is back to layout + wiring. Review addendum: double-click on the VIDEO SURFACE now toggles fullscreen (the every-player convention; scoped to the video so caption-bar clicks stay single-purpose, button stays the keyboard path). Pure
structure: no behavior, markup, or test changes — the ShareTile tests
exercise every hook through the component, so 99 client tests passing
unchanged IS the regression proof. Gates re-run: client 99, e2e 7,
typecheck + lint PASS.

## 2026-10-05 · Task 4d slice 2: share profiles

The user-approved presets: Balanced (1080p30, ~2.5 Mbps, DEFAULT) /
Sharp (1440p30, ~5 Mbps) / Motion (720p60, ~2 Mbps). One table at the
logic layer — media/shareProfile.ts — with names supplied at render
via i18n; nothing else imports preset values. Wiring:
profile.capture ideals (not exacts — browser and source may have
other ideas) into getDisplayMedia's video constraints, and
profile.maxBitrate into mediasoup encodings on the VIDEO producer
only (Opus audio rides at its codec's natural rate). startScreenShare
grew a profile parameter (deps stayed last for test injection);
useScreenShare.start(profile) is explicit — RoomLive binds it so the
button's MouseEvent can't masquerade as one. UI: ProfileSelect beside
Share, visible in idle AND failed (lowering quality before a retry is
exactly the move a failed share calls for), hidden while
starting/sharing. Selection persists in localStorage
(amphi.shareProfile) — a sharer picks quality once, not once per
room; the stored value is guarded by isShareProfileId since
localStorage is user-writable.

Tests +9 client (109): profile table invariants + untrusted-id guard,
getDisplayMedia receives the profile's constraints (stubbed
navigator.mediaDevices — jsdom has none), video produce capped +
audio uncapped (FakeSendTransport now records produce options),
starter receives the chosen profile, picker in idle/fails-change/
hidden-mid-flow. e2e: the pipeline test now selects Motion before
sharing, so the picker is on the end-to-end path too. Gates: server
79 (untouched), client 109, e2e 7, typecheck + lint PASS.

Review follow-up (same slice, pre-commit): the user challenged the
direct localStorage pokes — "own layer with versioning and
migrations" — and with the desktop app's future keys (instances list,
per-instance identity) that's justified, not premature. New
src/storage.ts: one versioned envelope per key ({v, value}), ordered
migration chain per key (index i upgrades v(i+1)→v(i+2), version 0 =
any pre-envelope value EXACTLY AS IT SITS — including raw strings
that fail JSON.parse, because the pre-layer formats stored bare
strings, never JSON; caught live by the useRoomSocket test whose
fixture is a bare 'amber-otter'). Reads never throw and never trust:
corrupt input, wrong shape, FUTURE version (downgraded app), or a
missing/failing migration step all land on the entry's fallback;
writes are best-effort (private mode/quota warn, never throw; null
storage tolerated). src/useStoredValue.ts is the React binding
(write-through state). Both real keys migrated onto it:
amphi.displayName (v0 wrap = isValidDisplayName) and
amphi.shareProfile (v0 wrap = isShareProfileId) — the user's actual
browser already holds a bare displayName, so the v0 path is real, not
theater. Per-key envelopes, not one master key: isolated failures,
independent evolution (noted as a decision here). Tests +14 client
(123): engine roundtrip/v0-both-shapes/full-chain/future-version/
wrong-type/missing-step/null-storage/throwing-setItem/remove, hook
seed+write-through+fallback, displayName envelope + v0 bare + invalid
regenerate. Gates: server 79 (untouched), client 123, e2e 7,
typecheck + lint PASS.

Review round 2 (same slice, pre-commit): the user replaced the
three-preset set with a six-preset grid — 1440p60 (best quality) /
1440p30 / 1080p60 / 1080p30 (balanced, default) / 720p60 / 720p30
(lowest bandwidth) — with screen gating: 1440p options disabled
unless the user's screen is above 1080p, and 1080p60 annotated
"best quality" iff the screen is exactly 1080p. Bitrates scale the
approved anchors (1440p30=5M, 1080p30=2.5M, 720p60=2M) to 8M/4M/1.2M
for the new rows. screenCapability() works in PHYSICAL pixels (CSS ×
devicePixelRatio — a 1080p panel at 150% scaling reports 1280 CSS
px) and is a heuristic on the window's current display, honestly
commented: getDisplayMedia can't reveal which screen the user will
pick until after capture. Gating shows disabled-with-tooltip instead
of hiding (the user can see what a bigger screen would buy), and
availability never invalidates a stored choice. Consequence: stored
ids balanced/sharp/motion needed v1→v2 migration on the day-old
storage layer — real legacy mapping (balanced→1080p30, sharp→1440p30,
motion→720p60), the chain's first genuine workout beyond the v0 wrap.
Playwright gotcha pinned in a comment: toBeDisabled() follows ARIA,
which doesn't map option[disabled] inside a combobox — assert the
attribute. Tests +10 client (133): capability (scaling see-through,
ultrawide counts, sub-1080p neither), migrations (v0 bare legacy, v1
envelope legacy, v2 passthrough, garbage→default), ProfileSelect
gating + annotation + change reporting. Gates: server 79, client
133, e2e 7 (headless 720p screen proves the 1440p disable for real),
typecheck + lint PASS.

Review round 3 (same slice, pre-commit): user call — STOP disabling
the 1440p options. Every preset is always pickable; screenCapability
survives solely to drive the "best quality" annotation on 1080p60 for
exactly-1080p screens (and its comment now says so). Removed:
requiresAbove1080p from the profile table, the disabled/title logic
in ProfileSelect, the needsBiggerScreen i18n key, the e2e
disabled-attribute assertions, the disabled assertions in unit tests
(annotation + pickable + change tests remain, 133 client). The
Playwright option[disabled]/ARIA gotcha note left with the code it
described.

Task 5a (desktop shell): desktop/ is a pnpm package now — electron
44.5.1 (allowBuilds: it downloads its binary on postinstall; the
Jellyfin-model shell tool, per the project plan since day one). The
load path is a custom app://shell protocol (standard+secure), NOT
file:// — file:// pages get origin "null", which would poison 5b's
instance CORS; app://shell is stable. appProtocol.ts is pure fs-free
logic (traversal guard, SPA fallback to index.html, /api/* refuses
the fallback and 404s so a desktop API miss fails loud instead of
silently parsing HTML — parity with the server's static route);
unit-tested without Electron. Learned while writing the tests: URL
pathnames always lead with "/", so normalize() collapses ".." BEFORE
the join — traversal can't escape, lands harmlessly under root; the
tested invariant is "null, or inside root", not "hostile → null".
CSP: one string in csp.ts on every protocol response — default-src
'none', script-src 'self', style-src 'unsafe-inline' (Radix inline
positioning), connect-src https:/wss:/blob: (instances are
user-chosen at runtime; mediasoup-client fetches its wasm from
blob:). Dev runs the Vite URL with the SAME policy minus inline
scripts (Vite's HMR preamble is inline) injected via webRequest —
dev stays honest. Preload gotcha: sandboxed preloads load as
CommonJS only → src/preload.cts compiled to dist/preload.cjs, and
verbatimModuleSyntax bans ESM import syntax in CJS → require().
The bridge shape (DesktopBridge + Window augmentation) lives in
@amphi/shared/desktop so main, preload, and client all compile
against one contract; client/src/desktop.ts is the sanctioned
detection (isDesktopClient), main.tsx logs the shell boot.
Observability rule extended to the shell: boot, did-finish-load,
did-fail-load, render-process-gone all log — which is how the smoke
test proves the page actually loaded ("client loaded (app://shell/)")
rather than just a window existing. Smoke-testing notes: ozone
headless SIGSEGVs on this box; xvfb absent; the real Wayland display
works (user was warned a window would flash). Desktop API identity
answered by one ipc sendSync round-trip at preload init — 5b/5c add
invoke channels on the amphi: namespace. e2e unchanged (Playwright-
Electron is 5b per plan). Gates: server 79, client 135 (desktop
detection +2), desktop 10, e2e 7, typecheck + lint PASS.

Task 5b slice 1 (cross-origin plumbing): before this, the desktop
shell could load the client but talk to nothing — every path was
same-origin by construction (fetch("/api/..."), location-based ws
URL, cookie-only auth) and the server had NO CORS machinery at all.
Server: @fastify/cors (new dep, one line of justification: the
standard Fastify plugin — hand-rolling CORS is the exact bespoke
security code this project refuses). Gotchas pinned: the option is
exposedHeaders (with D — exposeHeaders fails every overload via
excess-property check, and the error message points elsewhere); the
origin delegate is (origin, callback) in v11 types. Origin allowlist
= DEV_ALLOWED_ORIGINS + new DESKTOP_ALLOWED_ORIGINS ("app://shell" —
ours, constant, web content can't claim a custom scheme) + env; the
ws gate and Better Auth trustedOrigins admit the same origin (the ws
test proves a join from app://shell; the trustedOrigins test proves
sign-in from it returns set-auth-token — untested, that line was
dead). Client: instance.ts. Decisions: browsers are same-origin
ALWAYS (currentInstanceOrigin returns "" without consulting storage
— a browser is served BY its instance); tokens are per-instance keys
(amphi.authToken.<origin>) stored ONLY in the desktop case — a
browser's httpOnly cookie is strictly better and localStorage tokens
would be an XSS downgrade; apiFetch preserves exact call shape
same-origin (one arg when the caller passed no init — pinned by
api.test's exact-arg assertions); current envelopes aren't
re-validated by the storage layer, so the domain validates on use.
better-auth 1.7.7 names the custom-fetch hook customFetchImpl
(customFetch is newer better-auth); FetchEsque also takes Request
objects, so apiFetch widened to match with a Request-clone path for
header injection. authClient is a module singleton with
baseURL=instance → switching instances reloads the window: simpler
and more honest than hot-swapping auth state (documented for 5b
slice 2, which owns the switch UX). Gates: server 86 (+7: 5 CORS, ws
desktop origin, trustedOrigins sign-in), client 149 (+14: normalize,
browser-always-same-origin, desktop stored/garbage, envelope write,
token round-trip, apiFetch passthrough/target/capture/no-browser-
persistence/absolute-URL, wsUrlFor browser + both desktop schemes),
e2e 7, typecheck + lint PASS. Slice 2 next: first-run picker, offline
states, per-instance display-name namespacing, Playwright-Electron.

Task 5b slice 2 (instance UX): the desktop half of 5b — picker,
settings, per-instance identity, offline escapes, and the
Playwright-Electron proof. The big find: **5a's desktop verification
had a hole**. Better Auth's getClientConfig resolves a missing baseURL
AT CONSTRUCTION (getBaseURL → window.location.origin fallback), and
its URL validation rejects app://shell ("URL must include http(s)").
auth.ts is imported by App → Landing, so the module threw at eval and
React never rendered — the 5a live check logged "[desktop] client
loaded" (main-process did-finish-load) and never looked at the page.
Found it only when the Electron e2e came online and #root sat empty;
reproduced with a console/pageerror-capturing debug launch. Fix:
picker-state desktop constructs authClient with a never-called
placeholder base (only the picker mounts pre-choice, it makes no auth
calls; the post-choice reload rebuilds against the real instance);
browsers keep the fallback (their origin is http(s) already). Lesson
pinned: a load log isn't a render proof — assert on DOM, which is
exactly what the new e2e does. Other gotchas: playwright's locator is
getByLabel (getByLabelText is RTL's); @playwright/test floats its
playwright-core (^ range) so the `playwright` dep must be pinned to
the installed @playwright/test version or ElectronApplication types
split across two copies; _electron.launch under pnpm needs explicit
executablePath = require("electron") (which returns the binary path
in node context) because playwright's own resolution doesn't see
desktop's electron through the strict node_modules; the e2e userData
must be thrown away per run — localStorage (the instance choice)
lives under it AND the single-instance lock keys off it, hence the
AMPHI_DESKTOP_USER_DATA env knob in desktop main (before the lock).
Design decisions: picker is the whole app (App gates before the
router — nothing auth-shaped can fire pre-choice); health check is
plain fetch (apiFetch targets the STORED instance, there isn't one
yet) and rejects wrong servers by name, not just bad status; display
names namespace per instance on desktop only (browsers' storage is
already origin-scoped — keep the historical bare key, zero
migration); ChangeInstanceButton shared by Landing/RoomPage/Settings
(desktop-only; browsers ARE their instance); desktop CSP grew http:
ws: in connect-src — user-chosen instances on LANs/localhost are
legitimately plain http, wss-only would lock them out (Jellyfin
model). New deps (justifications in commit): playwright in e2e (the
Electron launch API, _electron), electron in e2e (the binary
_electron.launch runs; same 44.5.1 as desktop, pnpm reuses the store
entry — no second download). Gates: client 163 (+14: picker
render/refusals/commit+reload, settings browser/desktop incl.
namespaced write, Landing desktop escape + browser plain-retry,
displayName per-instance independence), desktop 10, server 86, e2e 7

- NEW desktop e2e 1 (separate deliberate script — real window flashes
  on this display; ozone headless segfaults), typecheck + lint PASS.
  5b is functionally complete; remaining before "desktop ships":
  5c capture/audio, Task 6 AppImage.

Task 5b slice 2 addendum (user redesign — Minecraft server selector):
the single-choice picker grew into a saved-instance LIST. User spec:
picker on first boot; choice persisted; Settings selects the instance;
picker returns automatically when the instance is offline; all stored
instances listed when ≥1 exists. Implementation: amphi.instances
(MRU-first, validated-on-use — tampered entries dropped, never
trusted); probeInstance() extracted as the ONE probe (verdicts:
ok/unreachable/notAmphitheater) reused by add-form, saved-row clicks,
and the new App boot check; InstanceChooser is a single shared
component embedded by both the picker shell and Settings (one way to
pick an instance, one commit path: probe → remember → select →
reload — reload remains the honest commit because authClient/apiFetch
read the instance at module load). App gates: no instance OR boot
probe failed → picker with offline banner ("Continue anyway" dismisses
so nothing traps; pages' own error states take over). Removing the
current instance = switching away (clear + reload into picker).
jsdom gotcha again: async probe means tests must waitFor the commit,
not assert synchronously after the click. e2e: label moved with the
input (Add an instance), and the restart assertion now checks the
saved-list row in Settings too. Gates: client 170 (+7 net: list
storage MRU/forget/tamper-drop, row connect commit, row-unreachable
marking, remove, offline banner variant, settings switch via list),
desktop 10, server 86, e2e 7 + desktop 1, typecheck + lint PASS.

Task 5b slice 2 review rounds (folded in pre-commit, per working
agreement): (1) the user's Minecraft-server-selector spec — covered in
the addendum above; (2) InstanceChooser nesting — render flattened
into InstanceRow / SavedList / AddForm components, chooser itself now
just state + handlers + three shallow children; (3) the e2e `rm`s
felt dangerous, and they were: BOTH are gone. Freshness-by-mktemp
replaces freshness-by-deletion — the webServer command runs
AMPHI_DB_PATH="$(mktemp -d)/amphi-e2e.db", so every run gets a unique
empty DB dir and no pre-existing file is ever removed (leftovers live
in the OS temp dir, reaped by the system; the old "wipe lives here on
purpose" comment was about config-module side effects — moot when
there is no wipe). The desktop spec's rm -rf of a fixed userData path
became testInfo.outputPath("user-data") — Playwright's per-test output
dir, unique per run, nothing deleted; launchShell takes the dir as a
parameter now. Both standard tools, zero hand-rolled cleanup. Gates
re-run: client 170, desktop 10, server 86, e2e 7 + desktop 1,
typecheck + lint PASS.

Task 5c slice 1 (on the bench): display capture — the desktop shell
can finally share its screen. desktop/src/relay/ born as the
Relay-derived module directory (rule 5): displayCapture.ts ported
from Relay's index.ts/platform.ts (files of origin recorded in
relay/ATTRIBUTION.md, alongside the license gate note: upstream
carried no LICENSE at copy time, derived with the upstream author's knowledge,
public release blocked on the license conversation). Adaptations:
TS/ESM, structural AppLike/SessionLike/MenuLike/DesktopCapturerLike
types so the module unit-tests without booting electron, observability
logging on every handler resolution, and Relay's autoplay-policy
switch dropped as a no-op here (Electron defaults to
no-user-gesture-required AND our tiles start muted by design).
Semantics kept: ozone-platform-hint=auto + WebRTCPipeWireCapturer
(portal, never the broken X11 fallback), thumbnailSize 0 (thumbnails
poke the Wayland portal — Relay's broken-preview/5s-timeout lesson),
Wayland → sources[0] because the portal opens its own picker, X11 +
others → native menu with first-settle-wins, empty/cancel →
callback({}) deny, permission allowlist gains clipboard-sanitized-
write (the admin OTP card copies; without it writeText no-ops).
Client: defaultCapture(profile) exported from shareClient — video-
only when isDesktopClient(): Electron's display-media handler has no
Linux screen audio, and per-app audio (5c slices 2-3) is the designed
path; browsers keep audio:true. Tests: desktop 18 (+8: wayland
detection, switches, menu template/pick/first-settle, permission
allow+deny, empty-sources deny + thumbnailSize-0 assertion, Wayland
first-source, X11 cancel-deny — the async handler needs a microtask
flush before clicking the menu), client 173 (+3: browser audio:true /
desktop audio:false / honest NotFoundError when getDisplayMedia is
missing; jsdom has no MediaStream so the stub resolves a cast stub).
Gates: typecheck + lint PASS, browser e2e 7, desktop e2e 1. Also
fixed docs drift: CONTEXT's status line + desktop-row parenthetical
still said '5a done; 5b next' after the 5b commit.

Task 5c slice 1 review round — user hit a stuck "Working…" login in
the live shell, tracing to three real bugs, all fixed on the bench:

1. STUCK-AUTH: better-auth's client resolves server-side auth errors
   as {error} but THROWS on network failure ("TypeError: Failed to
   fetch") — authActions.signIn/setupAccount let that rejection
   propagate, useAuthSubmit's `await run()` died mid-submit, and busy
   stayed true forever. Fix at three layers: authActions catches
   throws → {ok:false, code:"FETCH_FAILED"} (new copy key
   login.errors.unreachable: "Couldn't reach the server…"); the hook
   itself is panic-proof (try/catch → UNEXPECTED copy + busy reset —
   no injection, no future edit, can stick the form); needsSetup also
   moved from a bare relative fetch to apiFetch (in the shell that
   relative call hit app://shell/api/setup and 404'd by design — a
   5b-1 rewiring miss; the user's console showed exactly that 404).

2. WRONG DOOR ACCEPTED: the user had picked the Vite dev server
   (http://localhost:5173) as their instance. The health probe passed
   — /api/health proxied through to the real API — but real traffic
   from app://shell is cross-origin WITH custom headers/preflight,
   which the Vite layer refused (no ACAO on the preflight), so
   sign-in died at the network level. probeInstance now sends
   `x-amphi-probe: 1` — a custom header forces the CORS preflight on
   cross-origin calls, i.e. the probe now exercises the exact path
   real shell traffic takes. A door that can't pass it fails at PICK
   time as "unreachable" instead of committing and dying at login.
   (Same-origin browser calls are unaffected: no preflight needed.)

3. Console forensics: the two log lines mapped to the two halves —
   api/setup 404 = the relative-fetch bug; CORS preflight block + the
   uncaught TypeError = bugs 2 and 1 respectively.

Tests: client 177 (+4: rejecting signIn → generic copy + form
released + resubmit works; FETCH_FAILED → unreachable copy; probe
sends the forcing header; probe verdicts for wrong-server/bad-status/
network-throw). Gates: typecheck + lint PASS, browser e2e 7, desktop
e2e 1 — the desktop e2e's picker-connect now proves the preflighted
probe passes the real server's CORS end-to-end.

## 2026-10-05 · Task 5c slice 2: per-app audio runtime

Vendored the upstream `@relay/audio` addon and wrapped it. The
shell can now, in principle, tap a specific app's playback — the
groundwork the slice-3 picker UI will stand on.

- `desktop/vendor/relay-audio/` — runtime-only copy (dist + the
  linux-x64 prebuild; the win32 prebuild is dropped for v1 since
  Windows gets native Chromium screen audio). Package carries no
  install scripts; wired as `file:./vendor/relay-audio` (one local
  pnpm install, no network). Smoke-tested on the dev box against
  real PipeWire: `start() → true`, live sources flowing — and the
  wild immediately confirmed a design assumption: **Spotify reports
  `pid: 0`**, so the unknown-pid grouping fallback is real, not
  theoretical.
- `desktop/src/relay/appAudio.ts` — wrapper, derived from the
  predecessor's `relay-app-audio.js` (itself upstream-derived):
  same selection semantics (`none`/`all`/`ids`, all-mode always
  skips our own pid — the echo lesson — with exclusions by app
  name) and same kind filter (application streams only). Ours, not
  upstream's: groups. Stream names are app self-reports ("WebRTC
  PipeWire Stream" was named by Chromium, not the app), so groups
  resolve real names via `/proc/<pid>/comm` and key on the process;
  unknown pids fold by self-reported name; order is sorted for a
  stable picker. Structural `AudioCaptureLike` DI so tests fake
  the addon without loading it; addon loads lazily via
  `createRequire` — a missing prebuilt degrades to a logged empty
  session, never a dead shell (the predecessor would have crashed
  at require time on an unsupported platform). Everything logs:
  start/stop/apps/selections/errors.
- `tagOwnStreams()` called first in `main.ts`, before anything
  spawns — PULSE_PROP tags every stream Electron creates with our
  pid, which is what makes all-mode's self-exclusion possible.
- Tests: desktop 31 (+13 — tag/env both branches, grouping +
  comm fallback, all four selection modes incl. exclusion-by-
  resolved-name, re-apply on source churn, onGroups/onData
  unsubscribe, the logging surface, and the degraded no-addon
  path). The fixture's one trap, pinned: `loadCapture` must return
  a _constructor_, not an instance — `new (instance)()` throws,
  and because construction is inside the wrapper's try/catch every
  test silently ran the degraded path (empty groups everywhere)
  until the fixture returned `function () { return fake; }`.
- Gates: typecheck + lint + build PASS; browser e2e 7, desktop
  e2e 1 unaffected. Deps: `@relay/audio` (vendored upstream runtime
  — the whole point of the slice; attribution in
  `desktop/src/relay/ATTRIBUTION.md`).
- Next: slice 3 — renderer bridge (preload channels + shared
  DesktopBridge shape), the upstream worklet vendored unmodified,
  the PCM feeder, and the in-page per-app picker in ShareControls.

## 2026-10-05 · Task 5c slice 3: the per-app audio picker — 5c complete

The end-to-end path: pick apps in-page → Share → portal screen →
both ride one producer pair. A watching peer hears the tapped apps
through the normal consumer path.

- Shared `DesktopBridge` grew the 5c half: `getAudioApps`,
  `onAudioApps` (live, returns an unsubscriber),
  `startShareAudio`/`stopShareAudio`, `setAudioDataHandler`. Both
  ends compile against it; client tests now share
  `testing/fakeDesktopBridge.ts` (six hand-rolled bridge fakes
  collapsed into it).
- `desktop/src/audioBridge.ts` (ours, not relay-derived): thin IPC
  forwarding plus the two policies that are ours — frames only flow
  while a share is tapping (no idle PCM over IPC), and pushes die
  silently when no window exists (boot race, closed window). main.ts
  creates + starts ONE appAudio session at ready — the picker needs
  live groups before any share starts — and finally keeps a window
  ref for the push channels.
- Preload (`preload.cts`) exposes the bridge half and forwards
  `amphi:audio-frame` to the one handler slot. Electron structured-
  clones the Float32Array frame — no re-wrap needed.
- The upstream worklet vendored to
  `client/public/app-audio-worklet.js`: **body byte-identical** to
  the predecessor's copy (itself upstream's), only the vendor header
  rewritten per repo policy. Per-source rate conversion + mixing +
  backpressure is upstream's hard-won design; we touch nothing.
- `client/src/media/desktopAudio.ts` — the feeder, ported from the
  predecessor's createDesktopAudioTrack: AudioContext(48k) + worklet
  node + MediaStreamDestination → a real MediaStreamTrack; frames
  posted through with buffer transfer (hot path, ~every 21ms);
  teardown is total and idempotent. Failure policy: a feeder problem
  is its own null — logged, share proceeds video-only, never a dead
  share.
- `shareClient` deps gained `audio`/`attachAudio`: attached AFTER
  capture so a dismissed portal picker never starts a feeder; the
  track joins the stream so produce/stop carry it; dispose rides
  stop() and the failure rollback. `useScreenShare.start(profile,
deps)` passes it through; browsers share exactly as before.
- UI: `ShareAudioPicker.tsx` in ShareControls (idle AND failed —
  changing the audio choice before retry is a real move): none/all/
  pick radios + live checklist. `media/shareAudio.ts` persists the
  choice (`amphi.shareAudio` v1) as mode + picked KEYS
  (pid/name), resolved against the CURRENT group list at Share time
  — source ids churn when apps restart their streams, keys don't.
  Browsers never mount it (apps null hides the picker).
- Tests: client 189 (+12 — selection resolution incl. the
  restarted-app key staleness case, feeder graph/tap/teardown/
  failure-null with a fake AudioContext, picker render/hide/toggle
  with the controlled-mode dance, storage round-trip), desktop 35
  (+4 — bridge serve/tap-gate/push/guard). Also fixed the one lint
  warning slice 2 shipped (unused import). Gates: typecheck +
  lint + client/desktop builds PASS, browser e2e 7/7 (real
  mediasoup pipeline, synthetic canvas). Worklet lives in the client
  build (vite copies public/ verbatim — verified in dist/).
- Manual queue (CAPTURE-CHECKLIST): live per-app audio round-trip
  with a real app + the X11 fallback row for the picker.
- No new dependencies. Docs: CONTEXT client+desktop rows, TASKS
  (5c COMPLETE), this entry, ATTRIBUTION worklet note.

## 2026-10-05 · 5c live-review fix: the audio list can't get stuck

First live run of the picker: "No apps are playing audio right
now." with Spotify unpaused, and no way forward — the addon
enumerates on connect and pushes changes, so a stream that existed
before the shell booted (or raced its enumeration) is invisible
until some OTHER app starts playing, and the predecessor's
menu-open re-read was dropped in the port. Three layers, smallest
that closes the hole:

- `appAudio.refresh()` — full re-enumeration (addon stop+start);
  `start()` also logs its boolean now (`app audio: start FAILED
(PipeWire?)` — a silent failure here was undiagnosable), and
  `stop()` clears to [] + pushes (honest state after teardown).
- Bridge: `amphi:refresh-audio-apps` handle; preload exposes
  `refreshAudioApps()`; `DesktopBridge` grows the method (fakes
  updated everywhere via the shared helper).
- Client: entering a room re-enumerates (the predecessor's
  menu-open behavior, where it belonged), and the picker has a
  Refresh button beside its legend — the manual escape hatch the
  review asked for.

Tests: client 190 (+1 button), desktop 38 (+3 — refresh stops+
starts, start-FAILED logging, the bridge handler). Gates: typecheck

- lint + builds PASS, worklet/lockfile untouched. If the list is
  STILL empty after a Refresh with an app playing, the terminal now
  says which layer failed (`app audio: start FAILED` / `app audio:
refresh` with no `audio apps:` line = the addon sees nothing).

## 2026-10-05 · 5c live-review fix: Flatpak apps show their real names

Second live run: Discord's voice stream showed as "WEBRTC
VoiceEngine" (and its media as "Chromium"). Root cause, confirmed
against this machine's PipeWire: Flatpak'd apps route audio through
the sandbox's pulse proxy, so the addon's pid for those streams is
either 0 (Spotify: no props at all) or a pid from inside the app's
namespace — /proc/142 does not exist on the host, comm resolution
dies, and the name falls back to Chromium's stream naming. But the
node's own props (set by the app itself, carried by pipewire-pulse
regardless of the socket peer) still say
`application.process.binary: "Discord"` — visible via pw-dump,
PipeWire's standard introspection tool (~15ms).

Fix, in the naming layer's documented home (our wrapper, addon
untouched):

- `desktop/src/pwNodeProps.ts` (ours): `createNodeBinaryLookup()` —
  TTL-cached (5s) `pw-dump Node` parse to source-id →
  application.process.binary; concurrent callers share one dump;
  missing pw-dump/junk output → empty map + ONE log line, names
  fall back exactly as before. Never throws.
- `appAudio.ts`: name precedence is now /proc comm → node binary →
  self-report; the group key follows the resolution (host pid when
  comm worked, else the RESOLVED name — sandboxed apps can share a
  meaningless namespace pid, two different apps never share a
  binary). Sources events publish AFTER the batched lookup (one
  pw-dump per event at most, only when something is unresolved).
  The picker shows the raw self-report for one push (~30ms) before
  the resolved name lands.
- `main.ts` wires the real lookup; unit tests inject fakes (no
  subprocess in CI).

Live-verified on this machine: Discord (binary), ffxiv_dx11.exe —
a Wine game — via comm, Spotify via self-report. Tests: desktop 44
(+6 — sandbox naming incl. two-namespace-pids-one-app folding,
comm-paths skip the lookup, pwNodeProps parse/cache/TTL/degrade).
Gates: typecheck + lint + build PASS; client/server/shared
untouched by this fix.

## 2026-10-05 · 5c review round: three structural refactors

Folded before commit, behavior identical (client 190 / desktop 44
green after each):

- RoomLive extracted `useAppAudioChoice()` (beside the room pages,
  like useAdminSnapshot beside admin): the live bridge list, the
  persisted choice, toggle/mode/refresh handlers, and the
  Share-time selection all live in the hook; RoomLive is wiring
  only (~30 lines lighter).
- ShareAudioPicker split into ModeRadios / AppRow / AppList; the
  orchestrator is legend+refresh, radios, and the pick-mode list —
  the triple-nested checklist is a row component now.
- pwNodeProps: pure `parseBinaries()` at top level (throws on junk
  JSON so a failed parse still warns exactly like a failed spawn),
  `refreshCache()` owns the try/catch, the lookup itself is
  ensureFresh + pick — no more closure-in-closure nesting.

## 2026-10-05 · Task 6a: the Linux AppImage

electron-builder 26 (dep justification: THE standard Electron
packager — AppImage now, Task 7's `portable` reuses the same
config; the task brief names it). `desktop/electron-builder.yml`:
client build staged as `resources/web` via extraResources (plain
files outside the asar — no copy scripts, no asar fs semantics);
app code + prod deps (workspace shared link, vendored @relay/audio)
in the asar; the addon's .node prebuild asarUnpacked (dlopen can't
read asar); `executableName: amphitheater`; no signing on Linux.

Two findings worth keeping:

- **pnpm 12 fails installs on unacknowledged build scripts**, and
  electron-builder shells out to `pnpm install` — so electron-
  builder's transitive helpers for targets we never build
  (@prisma/client, better-sqlite3, electron-winstaller) had to be
  declared: ignoredBuiltDependencies list + an explicit
  `electron-winstaller: false` in allowBuilds. Nothing actually
  runs those scripts; the declarations just acknowledge them.
- **electron-builder's AppImage default hardcodes `--no-sandbox`
  in the desktop entry**, bypassing AppRun's own userns probe (the
  flag is only needed where unprivileged user namespaces are
  unavailable). `linux.executableArgs: []` replaces the default —
  verified the packaged shell boots fully sandboxed on this
  machine (shell up, appAudio live against real PipeWire).
  desktopName lives in package.json (the linux block rejects it).

`desktop/src/clientRoot.ts` (ours, pure, tested): dev = workspace
client/dist; packaged = resources/web. Root `pnpm run dist:linux`
chains shared→client→desktop builds + electron-builder.

Artifact verified by extraction (no launch): asar contents, the
unpacked prebuild, resources/web incl. the worklet, desktop entry
(Exec=AppRun %U, StartupWMClass=amphitheater, Network;AudioVideo).
125 MB.

Deviations from the task brief, flagged: NO ffmpeg bundled —
nothing in amphitheater consumes it until 5d/host-mode land
(predecessor ingest carryover; revisit then). CI deferred —
publishing home undecided (human queue). Custom icon deferred to
the polish pass (ships the Electron default). Public release of
the artifact stays gated on the upstream license conversation.

## 2026-10-05 · Task 6b: About & open-source licenses

The §4.11 three-layer design, one Settings surface, web + desktop:

- Generated, never hand-maintained: client bundle licenses via
  rollup-plugin-license in the Vite build (dist/third-party-
  licenses.txt, served by Fastify static AND app://shell — both
  serve dist/, one fetch, CSP already allows 'self'); desktop +
  server npm trees via generate-license-file → committed
  THIRD_PARTY_NOTICES.txt (CI regenerate-and-diff becomes possible
  later). Desktop's is honestly near-empty — its two deps are
  scanner-invisible (ours + the vendored-unlicensed one), which is
  exactly what the curated layer exists for. Server notices are
  generated but Docker-gated (backlog) until there's an image to
  bake them into.
- Curated (client/src/about/credits.ts, typed): Electron & Chromium
  (full texts ship in the app distribution) and the Relay-derived
  modules (attribution + the redistribution-waits-on-upstream-license
  status). Desktop-only entries; Space Grotesk dropped — amphitheater
  ships no custom fonts (predecessor carryover).
- UI: SettingsPage grows the AboutCard — version lines (web: app
  version; desktop: + shell version from the bridge), licenses in
  <details>, desktop notices via a new getDesktopNotices() bridge
  method (amphi:get-notices handle reads dist/../THIRD_PARTY_
  NOTICES.txt — same relative layout dev and asar root; absent →
  "" + log, the card says "not available" rather than pretending).
  Dev builds have no generated files — honest copy.

Tooling fights worth remembering: rollup-plugin-license's CJS build
pairs with an ESM-style default in its types (nodenext can't call it
— createRequire + Plugin cast in vite.config), and its bare-filename
output dies on mkdir('') under rolldown (absolute path fixed it).
Also: client/tsconfig.node.json didn't extend base — esModuleInterop
added.

Verified: client build emits 1848-line licenses file; AppImage asar
carries THIRD_PARTY_NOTICES.txt at root and resources/web carries
third-party-licenses.txt. Manual row added: open Settings → About in
the packaged shell. Tests: client 193 (+3 AboutCard: web render +
fetch, missing-file honesty, desktop credits/notices/shell version).
Gates: typecheck + lint + desktop 46 PASS; scrub 0.

## 2026-10-05 · Task 8: Docker + server deployment

8a (image) + 8b (compose + proxy-aware auth) in one bench. The image
is multi-stage node:24-slim: builder compiles the workspace with the
pinned pnpm (mediasoup's worker compile needs python/pip/gcc/make —
builder-only weight) and emits `pnpm --prod deploy` output; runtime is
that self-contained server + client dist laid out so
routes/static.ts's ../../../client/dist resolves unchanged, non-root,
HEALTHCHECK on /api/health, ~500 MB.

Verification was the point: ran the browser e2e suite against the
running container (host networking, PORT=4318, narrow RTC range,
announced 127.0.0.1) via a new opt-in E2E_REUSE=1 knob in the shared
webServer block — default stays fail-on-stale; opt-in means "I
deliberately pointed the suite at a live server". 7/7 incl. the
live-tile share = real mediasoup worker + ICE + UDP through the
container, confirmed by its own logs (worker started, share
started/stopped).

The fresh-lockfile install (first this repo ever ran) surfaced two
latent bugs a warm local store had hidden: `ws` is imported by
shipping server code but sat in devDependencies (moved to prod deps),
and pnpm 12 evaluates EVERY script-bearing dep on fresh install —
auto-installed peers (@prisma/client, better-sqlite3 of
better-auth/drizzle) need allowBuilds entries even though they only
install as peers.

8b: compose.yaml (network_mode: host — IPv6-only homelab: loopback
HTTP behind host Caddy, RTC native on real interfaces; ~10k-port UDP
bridging is a non-starter), .env.example, Caddy block + deploy notes
in CONTEXT. The container logs also exposed better-auth's proxy
behavior: without config it rate-limits the WORLD as one bucket.
New AMPHI_TRUSTED_PROXIES env → advanced.ipAddress
(X-Forwarded-For from the listed proxies); verified warning-free
in-container with header + knob; parsing unit-tested.

Gates: server 89 (+3 trustedProxies parsing), client 193, desktop 46,
typecheck + lint PASS, browser e2e 7/7 twice (container + normal),
scrub 0. Remaining manual: real-host deploy row in the capture
checklist. Registry push/CI rides publishing home. Committed as `d7f1ea2`;
the 6b slice above landed as `bcf1930`.

## 2026-10-05 · D0: design tokens — primary color, Inter, lucide-react

First slice of the design overhaul (`.scratch/DESIGN-OVERHAUL.md`;
review round 1 decided: foreign-link join notice, full-URL copy +
picker normalization, D-series lands before Task 9a). Foundation
only — no layout changes:

- Tailwind v4 `@theme` tokens in `client/src/index.css`:
  `primary` / `primary-strong` / `primary-soft` alias the amber ramp
  (`@theme inline`; verified in built CSS — `bg-primary` emits
  `var(--color-amber-400)` and the amber var ships in `:root`). Every
  `amber-*`/`blue-*` class in components swapped for the tokens, so a
  retheme is that one block.
- Blue purge: share/Retry buttons and the tile volume slider were the
  only blue surfaces; share buttons are now primary with
  neutral-950 text, slider `accent-primary`.
- Default font: **Inter Variable** via `@fontsource-variable/inter`
  (self-hosted woff2, unicode-range subsets fetched on demand — the
  CSP `'self'`-only posture is intact). `--font-sans` token override.
- `lucide-react` added — icons arrive with D1+; deliberately unused
  for exactly this slice (nothing imports it, so it costs nothing in
  the bundle). Third client dep after mediasoup-client + Radix;
  justification in DESIGN-OVERHAUL §0.1.
- Deleted `client/public/icons.svg` (unused template leftover — social
  icons referenced nowhere); `<title>` → "Amphitheater".

Gates: client 193/193 (no test asserted color classes — count
unchanged), typecheck + lint PASS, browser e2e 7/7 (classes-only
slice; suite re-run to prove nothing moved).

## 2026-10-05 · D1: AppShell + navbar — identity moves to the chrome

Second design-overhaul slice. The app grows a navbar on every page
(`components/Navbar.tsx`): instance host with the port stripped as the
home link on the left (browser = location.hostname; desktop = the
chosen instance's host; full origin rides the title); on the right the
Admin link (role-gated, Shield icon), the identity chip, Log in/Log
out, and the settings gear (aria-labeled, icon-only). App.tsx wraps
Routes in the shell (navbar + flex-1 content column, pt-10 keeps pages
at their old 96px offset); the desktop first-run/offline picker gate
stays deliberately navbar-less (it must work before auth state is
loadable). First lucide icons ship (Pencil/LogIn/LogOut/Settings/
Shield — the D0 dep starts earning its keep).

Identity model: account users show their username, no pencil (the
username IS the display name); visitors show `name (visitor)` with a
pencil that renames in place — Enter commits, Escape cancels — writing
the stored per-instance name AND dispatching a new window event
(`DISPLAY_NAME_CHANGED_EVENT`, added to displayName.ts with an
`announceDisplayNameChanged` helper). Live rooms bridge that event onto
the ws rename via `pages/room/useRoomRenameSync.ts` (RoomLive wires
it); the server's echo updates yourName exactly as the old form did.
The room's RenameForm is deleted (retirement, not duplication), and
the landing loses its `signedInAs · sign out · Admin` footer and
bottom Settings link — the navbar carries all of it.

LIVE-REVIEW-ADJACENT CATCH (e2e): making rename visitor-only exposed
a latent Playwright flaw — the room test's "anonymous guest"
(`browser.newContext()`) was secretly signed in as the admin, because
the main project's `use.storageState` applies to MANUAL contexts too,
cookies AND localStorage (both roster peers showed the same minted
name, which is why nothing ever noticed). Fixed with an explicit empty
storageState on the guest context; probe-verified before and after.

Tests: client 200 (+9 net: 7 Navbar incl. brand link/session states/
visitor rename round-trips incl. Escape, 2 useRoomRenameSync; −2
RenameForm tests retired with the form), RoomStatus.test updated (no
rename prop). e2e: rename actor is the GUEST now (accounts get no
pencil); "Signed in as X." anchors in setup.ts + admin.test.ts became
the navbar chip; guest context cleaned. Gates: server 89, client 200,
desktop 46, browser e2e 7/7, typecheck + lint PASS. Not committed —
awaiting review.

## 2026-10-05 · D2: landing copy + join form — one paste box for everyone

Third design-overhaul slice. The homepage becomes the plan's centered
hero: h1 "Welcome to Amphitheater" / h2 "Share your screen to your
friends!" (landing.title/tagline values; the tagline is now a real h2),
both-axis centered via my-auto inside the shell's content column. The
new join row — input + primary Join button, disabled while blank —
sits under the copy for EVERYONE (visitors included): paste a bare
16-hex room id or a full http(s) link and Join navigates to /r/:id.
The brain is a new pure module, `client/src/joinInput.ts`
(parseJoinInput(input, ownOrigin) → room | foreign | invalid; origin
injected so tests need no DOM). Same-origin /r/:id links navigate
(query/hash/trailing-slash tolerated); same-origin links to anything
else are invalid; foreign-origin links stop with the round-1 notice
"That's another instance — rooms live on the server that created
them." — and on the desktop shell only, the notice grows an
**Add instance** action that feeds the link's origin through
connectInstance() (probe → remember + select + reload), reporting the
origin inline if the probe fails. Browsers show no such action: a
browser IS its instance.

To keep "exactly one way to connect an instance" true at the code
level too, the probe→commit sequence moved into instance.ts as
`connectInstance(origin)` — InstanceChooser's row-click and add-form
paths now funnel through it (their duplicated commit bodies deleted),
and the landing's new action reuses it unchanged.

Session split, per the closed-registration story: accounts keep the
Create room button below the join row (unchanged flow — busy lockout,
full/unreachable errors, desktop Change-instance escape); visitors
get the quiet "Log in to create a room →" line replacing the old
two-sentence authRequired copy + Sign in link. en.json: 8 new
landing.* keys; authRequired/signIn/signOut/signedInAs deleted
(orphaned since D1's navbar).

Tests: joinInput.test.ts — 9 parser cases (ids, trimming, same-origin
links incl. :443 normalization, foreign incl. non-room paths, garbage/
partial/uppercase, non-http schemes, scheme-less hosts). Landing.test —
visitor copy updated; +7: two navigation cases, foreign notice with no
browser add-action, garbage error line, blank-disabled, and on the
desktop-bridge path the Add-instance commit (healthy probe →
remembered + selected + reload asserted) and its failure (origin
reported, nothing committed). e2e: +1 — "a guest joins from the
landing with a pasted invite link" (guest pastes the account's full
room URL into the row; both rosters reach (2)). Gates: server 89,
client 216, desktop 46, browser e2e 8/8, typecheck + lint PASS. Not
committed — awaiting review.

## 2026-10-05 · D3: settings slim-down + /about — the page stops hoarding

Fourth design-overhaul slice. Settings sheds everything the navbar
and About page now own, and the instance chooser's rows get honest
affordances.

SETTINGS (pages/SettingsPage.tsx): the page is now back-link
(ArrowLeft + "Home" → /), h1, the Instances section (desktop only —
browser settings is just back + title + the About link), and an
"About Amphitheater →" link. DELETED from it: the Instance paragraph
("Connected to …" / web-client copy — the navbar brand shows the
host), the whole Display-name editor + help line (the navbar pencil
owns names since D1), the bottom Back link, and the embedded About
card. i18n: settings.* lost 10 dead keys (incl. link/back, orphaned
since D1) and gained backHome/instancesHeading/aboutLink.

ABOUT (pages/AboutPage.tsx, /about route — AboutCard.tsx deleted,
content moved): same version lines, licenses <details>, desktop
notices + curated credits, license-fetching untouched (the relative
fetch works at /about exactly as it did at /settings); now with the
back pattern (ArrowLeft + "Settings" → /settings). Copy keys moved
settings.about.* → new top-level about.*.

CHOOSER ROWS (pages/InstanceChooser.tsx — one component, so the
first-run picker and Settings both change): rows are inert text now,
no teleport-on-click — a read-only "current" marker (Check icon +
label) on the chosen instance, a quiet Connect button per row doing
the same probe→commit via connectInstance(), and the remove ✕ is a
lucide X that asks first through ConfirmDialog ("Remove instance /
Forget <origin>? You can add it back at any time.", danger-styled
Remove) — removing the instance you're ON keeps the clear+reload
fallback, just behind the confirm. The add-form button relabels
Connect → "Add" so the two roles stop colliding, and it accepts full
links (a pasted room URL) because normalizeInstanceUrl strips to the
origin — behavior that already existed; a room-URL case was added to
instance.test.ts to pin it.

TESTS: SettingsPage.test rewritten around the new page (browser:
back/Home/About link, no instance section, no name editor; desktop:
current marker, row-click does nothing while Connect probes+commits
with reload, remove-confirm cancel-keeps/confirm-forgets, current
removal clears+reloads, add-form full-link normalization through the
probe). InstancePicker.test: add button "Add" (4 call sites), saved
rows connect via their Connect button + row click asserted inert,
removal behind the confirm. AboutCard.test → AboutPage.test (+Memory
Router, back-to-Settings link, version-line regex now that the h1
also says Amphitheater). The jsdom showModal/close stub, previously
inlined in AdminPage.test, became shared testing/jsdomDialog.ts used
by all three ConfirmDialog suites. e2e: desktop.e2e.ts anchors
updated for D2's hint copy and D3's settings shape — and RUN: the
real-shell pass now covers picker→Add→landing hint→Settings row
(current marker, Remove aria-label unchanged). Gates: server 89,
client 219, desktop 46, browser e2e 8/8, desktop e2e 1/1, workspace
typecheck + lint PASS. Not committed — awaiting review.

## 2026-10-05 · D4: room header + declutter — one row of chrome, popovers for the rest

Fifth design-overhaul slice. The joined room reorganizes around ONE
header row (new `pages/room/RoomHeader.tsx`): left = `Room ID
<id>` in mono + an icon-only copy button that writes the FULL room
URL — `${currentInstanceOrigin() || location.origin}/r/<id>`, the
exact string the D2 join parser round-trips — and flips Copy → Check
for 1.5 s. Right = the decluttered control cluster:

- ROSTER (`Roster.tsx` reworked): users icon + live count on a quiet
  button; the panel (popover) keeps you-first ordering and `(you)`.
  Zero footprint closed — the old always-visible chips row is gone.
- QUALITY: sliders icon + tiny badge of the current pick
  (`1080p30` → `1080·30`); the panel embeds the existing
  ProfileSelect unchanged (labels incl. the best-quality annotation).
- APP AUDIO (desktop only): headphones icon → panel embeds the
  existing ShareAudioPicker (radios + checklist + Refresh).
- Both pickers render in idle AND failed (lower quality before a
  retry stays possible) and fold away while starting/sharing.
- SHARE (ShareControls reworked): ONE button whose state is the whole
  story — `Share your screen` (primary, monitor-up icon) →
  `Starting…` (disabled) → `Stop sharing` (red, square icon); failed
  flips back to a primary `Try again`, with the failure's prose as a
  slim alert under the header (ERROR_COPY_KEYS moved to an export the
  header area consumes). The `You are sharing` pulse line and the
  always-on pickers die here.

The popovers are a new ~40-line `pages/room/Popover.tsx` (React owns
open state — testable; outside pointer-down + Escape close;
aria-expanded/haspopup wired): three small non-modal panels don't
justify a dependency, and if a modal need appears the answer becomes
Radix, not growth of this file.

Layout: RoomLive's main fills the content column (flex-1, min-h-0)
and the joined room is a column of header → content area; the
"Nobody is sharing yet" pitch and every non-live phase (checking/
gone/bad-link/error, via my-auto) center BOTH axes; the self-preview
renders constrained (max-w-md) in the content area while sharing —
D5 gives it the stage-corner tile. RoomLive's old bare id line dies
(header owns it). i18n: +3 keys (idLabel/copyLink/copied); −3 dead
(youAre, and displayName/rename orphaned since D1's navbar pencil).

Tests: Popover.test (4: closed start, toggle+aria-expanded, Escape,
outside-pointer). RoomStatus.test reworked around the header (id +
copy→clipboard with the full URL asserted; roster count badge +
opened panel; Stop-sharing/preview while sharing WITH the pickers
folded; failed prose under the header + retry; quality/app-audio
popovers incl. browser-hidden audio). ShareControls.test slimmed to
the single button's four phases. E2E: roster anchors became the
count badge + an `openRoster` helper (ensure-open, never toggle —
Playwright polling a toggle-closed dialog's detached node reads
frozen text, which cost a debugging session); the live-tile test
opens the quality popover before selectOption; "You are sharing"
anchors became the Stop button. The wild confirming the design: the
light-dismiss popover closed on the navbar pencil click exactly as
it should. Gates: server 89, client 221, desktop 46, browser e2e
8/8, typecheck + lint PASS. Not committed — awaiting review.

### D4 review round 1 (same change, pre-commit)

Three review notes folded in: (1) one size for the whole header
cluster — popover toggles and the Share/Stop button now share h-9 +
text-sm + size-4 icons (the primary button had been default-font
sized, visibly taller than its neighbors); (2) the Quality popover's
select no longer overflows the panel to the right — ProfileSelect is
now block layout (small heading + full-width min-w-0 select, which
also gives it the focus ring the bare select lacked); (3) Popover's
dismiss effect extracted to `usePopoverDismiss(open, onClose)` in the
same file, owning the root ref — one hook per concern, house style.
Gates: client 221, typecheck 4/4, lint, browser e2e 8/8.

## 2026-10-05 · D5: stream tiles + stage — overlays, spotlight, the corner tile

Sixth and last design-overhaul slice. The stage now owns the room:
RoomLive's main drops its max-w-3xl cap (a 768px ceiling would
letterbox every tile for nothing) and the joined room's content area
becomes `relative flex-1 min-h-0` — one fixed-height stage shell, no
page scroll while watching.

TILES (ShareTile reworked): the caption bar under the video dies;
name and controls ride ON the video. Name chip bottom-left (gradient
scrim, truncates at 60%) — full opacity at rest so the sharer is
always identifiable, drops hard to opacity-15 on tile-hover so it
never sits over what you're reading, and hovering the chip itself
wins back full opacity (Tailwind's trailing `!` beats group-hover).
Controls bottom-right — pin (Pin/PinOff, aria-pressed), mute
(Volume2/VolumeX) with the volume slider expanding from the mute
button on hover/focus of the pair (w-0 → w-20), fullscreen
(Maximize/Minimize), PiP feature-detected as ever
(PictureInPicture2 / hollow PictureInPicture for exit). The overlay
is opacity-0 + pointer-events-none at rest (clicks pass through to
the video surface), revealed by group-hover OR focus-within — the
keyboard path needs no pointer. Icon-only + aria-labels + titles
throughout; double-click-fullscreen stays scoped to the video (the
chip and buttons stay single-purpose). Tiles are sized by their slot
(h-full w-full, object-contain letterboxing) — no more fixed
aspect-video cards.

DISTRIBUTION (ShareTiles): the grid fills the stage (h-full +
auto-rows-fr, gap-2) so ONE share = the whole stage (the "fixed
small tile" complaint) and tileGrid(n) packs 2+ as before. Pin
(spotlight) now fills the stage and stacks the rest in a strip that
is a CONTAINER QUERY, not a media query: `@container` on the list +
`@min-[900px]:` variants — it measures the actual stage, flipping
side (w-56, vertical scroll) → bottom (horizontal scroll, w-64
tiles) at ~900px of stage regardless of viewport chrome. Pin rules
unchanged: viewer-local, one at a time, auto-unpin when the pinned
share stops, pinning a lone share allowed.

SELF PREVIEW (SelfPreview reworked): a labelled mini TILE now
(quiet "You" chip bottom-left — new i18n key `room.live.share.youChip`),
not a bare video. Placement is RoomStatus's call, resolving plan Q5:
sharing ALONE → centered as your stage (max-w-lg; an empty black
stage would read as broken); others sharing → absolute bottom-right
corner tile (w-60, z-10, shadow) over the stage, out of the
content's way.

Tests: ShareTile +3 (chip fade contract classes incl. the `!`;
overlay reveal contract — jsdom can't apply group-hover/focus-within
pseudo-classes, so the classes ARE the assertion; slider expand
contract) and the caption-bar double-click test now speaks of the
chip. ShareTiles pinned test walks the new wrapper row. RoomStatus
+1 (corner-over-stage once others share; alone-case asserts the
centered wrapper). e2e anchors were already D4-shape and hold
untouched (list role + video visibility + readyState). Gates:
server 89, client 225, desktop 46, browser e2e 8/8, desktop e2e
1/1, typecheck + lint PASS. Not committed — awaiting review.

ROUND 2 — the true root cause found (user's desktop console): on
Wayland, desktopCapturer.getSources() itself drives a portal
session; cancelling the picker makes it REJECT ("Failed to get
sources", screencast_portal.cc / base_capturer_pipewire.cc) and the
async display-media handler THREW before ever calling its callback —
Electron does not catch handler exceptions (electron#47980), so the
renderer's getDisplayMedia hung on "Starting…" forever. Three fixes:
(1) displayCapture.ts catches getSources failures and DENIES via
callback({}) — the renderer now sees a dismissed picker and lands in
idle (pinned by a desktop test: a rejecting getSources denies, no
throw); the watchdog stays as defense for unknown hang flavors, cut
60 s → 30 s per review (Cancel exists now; a wrongly timed watchdog
costs one click). (2) useScreenShare gains cancel() — abandon a
starting attempt: idle at once, busy guard freed, late settle
stopped not adopted (attemptRef/settleAttempt unify cancel + the
watchdog + unmount cleanup; first settle wins). (3) ShareControls'
starting state is no longer a dead disabled button — it is a working
Cancel (spinner says in-flight, label says what clicking does;
`share.starting` key dead, `share.cancel` added), threaded
RoomLive → RoomStatus → RoomHeader → ShareControls. Gates: client
229, server 89, desktop 47, browser e2e 8/8, desktop e2e 1/1,
typecheck + lint PASS.

REVIEW ROUND 1 (same change): one stream still wasn't filling the
stage — a geometry probe (throwaway e2e measuring the real served
build) caught the chain: video 694px = 1232×(180/320), the
aspect-ratio FALLBACK. The App shell was min-h-dvh — growable — so
heights down the room chain stayed indefinite, h-full degraded to
auto, the video aspect-sized itself, and the column overflowed into
page scroll (main 754 > viewport 720). Fix: the old app's 100dvh
lesson from the plan itself — shell h-dvh overflow-hidden, the
content column scrolls internally (navbar pinned; landing/admin
scroll fine), plus min-h-0 on JoinedRoom's root. Post-fix probe:
main exactly 720−96=624, video fills the stage box letterboxed, no
page scroll. All gates re-run green (client 225, server 89, desktop
46, browser e2e 8/8, desktop e2e 1/1, typecheck + lint).

REVIEW ROUND 2 (same change): the self-preview model was confusing —
a special-case mini corner tile reads as "a small stream". Per
review: your own share renders like ANY OTHER stream — SelfTile is a
normal tile in the ShareTiles layout (counts toward tileGrid
geometry, joins the spotlight strip when a peer is pinned, never
pinnable itself) wearing a 50% black veil with white "Your Stream"
(i18n `room.live.share.yourStream`; `youChip` deleted) that lifts on
hover. No controls on it: it's a mirror, not a watch target.
SelfPreview.tsx deleted; RoomStatus passes `selfStream` into
ShareTiles. Gates: client 226, server 89, desktop 46, browser e2e
8/8, desktop e2e 1/1, typecheck + lint PASS.

REVIEW ROUND 3 (same change): the "Your Stream" label now scales
with the CARD, not the page — the SelfTile is its own @container and
the label is text-[6cqw] + nowrap + truncate (probe-verified: 73.8px
on a 1232px full-stage tile, one line, and proportional down in the
strip slots). And the App content column gained pb-6, so the stage
ends 24px above the window bottom — the same gap the streams keep
below the Room ID row (probe: tileBottomGap 24). All gates re-run
green.

## 2026-10-05 · Share-start watchdog — the Electron portal-cancel hang

Bug report: cancelling a screen-share pick in the desktop app left
it stuck on "Starting…" forever (and the busy guard silently blocked
retry — a dead app until reload).

Diagnosis: this host is a Wayland session, so the desktop shell's
display-media handler hands capture to the xdg-desktop-portal
PipeWire picker (displayCapture.ts Wayland branch). When the user
cancels the portal, Electron can strand the renderer's
getDisplayMedia() promise — it simply never settles — a known issue
family on the Linux portal path (electron#39112 — cancelled PipeWire
streams poison later getSources; #47980 — cancelled selections hang
the caller; closed need-repro, not fixed upstream as of Electron
44.5.1). Our useScreenShare machine waits on that promise forever:
phase "starting", busyRef true, UI disabled. Nothing in our code can
see the portal close, so the defense is a watchdog.

Fix (client/src/media/useScreenShare.ts): every start attempt races
a 60 s watchdog. First settle wins: the starter's share, its error,
or the timeout. On timeout → failed/capture-failed (the button
becomes Try again — recoverable), busy guard released. A settle that
arrives LATE (the user actually picked, a beat after the watchdog)
is stopped on the spot — never adopted: no ghost capture, no
half-tracked share. 60 s deliberately outlasts a leisurely picker
sit; we cannot distinguish "stranded" from "still browsing", and a
wrongly-timed watchdog costs one Try-again click.

Tests (useScreenShare.test, +2, fake timers): a never-settling
starter (the bug's exact shape) lands failed/capture-failed after
60 s AND a retry then works (busy guard died with the watchdog); a
late settle is stopped exactly once and never adopted. Gates:
client 228, server 89, desktop 46, browser e2e 8/8, desktop e2e
1/1, typecheck + lint PASS. Not committed — awaiting review.

ROUND 2 — the true root cause found (user's desktop console): on
Wayland, desktopCapturer.getSources() itself drives a portal
session; cancelling the picker makes it REJECT ("Failed to get
sources", screencast_portal.cc / base_capturer_pipewire.cc) and the
async display-media handler THREW before ever calling its callback —
Electron does not catch handler exceptions (electron#47980), so the
renderer's getDisplayMedia hung on "Starting…" forever. Three fixes:
(1) displayCapture.ts catches getSources failures and DENIES via
callback({}) — the renderer now sees a dismissed picker and lands in
idle (pinned by a desktop test: a rejecting getSources denies, no
throw); the watchdog stays as defense for unknown hang flavors, cut
60 s → 30 s per review (Cancel exists now; a wrongly timed watchdog
costs one click). (2) useScreenShare gains cancel() — abandon a
starting attempt: idle at once, busy guard freed, late settle
stopped not adopted (attemptRef/settleAttempt unify cancel + the
watchdog + unmount cleanup; first settle wins). (3) ShareControls'
starting state is no longer a dead disabled button — it is a working
Cancel (spinner says in-flight, label says what clicking does;
`share.starting` key dead, `share.cancel` added), threaded
RoomLive → RoomStatus → RoomHeader → ShareControls. Gates: client
229, server 89, desktop 47, browser e2e 8/8, desktop e2e 1/1,
typecheck + lint PASS.

## 2026-10-06 · Authed room join — accounts join under their account name

Bug report: signed in as Admin, the room roster read
`clever-ridge (you)`. `useRoomSocket` joined under
`ensureDisplayName()` — the localStorage guest identity — no matter
what the session said, so an account's first join frame carried a
name the account doesn't own. The navbar already had it right
(username for accounts, adjective-noun for visitors); the room page
just never asked.

Fix, client-side (`client/src/`):

- `useRoomSocket.ts` now resolves `useSessionUser()` before
  connecting: pending session → stay on "connecting" (the join name
  is unknown until the lookup answers — connecting under the guest
  name is the bug); resolved → join under the account name, or the
  guest identity when there is no session. Effect deps
  `[roomId, SocketCtor, joinName, isPending]`; a session flip
  mid-room (sign-out) honestly reconnects under the other identity.
- `displayName.ts` gained pure `accountDisplayName(name, username)`:
  the account's display name when it fits the wire rules, else the
  username, else null (guest identity stands). Not gold-plating —
  setup's optional name input has no length cap and better-auth
  defaults a missing one to the synthetic email, either of which can
  outrun the 32-char `isValidDisplayName` limit and would get the
  join frame rejected as `invalid-message` (a dead room).
- Server untouched: it still validates name format only. A crafted
  client can still wear any valid name (visitor or account) — true
  before and after this slice; server-side name pinning for authed
  peers is a possible follow-up, deliberately not taken here.

Tests: `displayName.test` +3 (name wins / overlong falls back to
username / both unusable → null); `useRoomSocket.test` gained the
auth mock (same pattern as Navbar/Landing/Admin tests) +3 (visitor
join unchanged, account joins as "Admin", no socket until the
session resolves). e2e: setup now fills the admin's display name
("E2E Admin") and the room flow asserts both rosters show it — the
authed join is covered end-to-end. Gates: client 234, server 89,
desktop 47, browser e2e 8/8, typecheck + lint PASS (the
set-state-in-effect warning in useRoomSocket pre-dates this slice).

## 2026-10-06 · DOC0: docs scaffold — VitePress, mermaid, dormant Pages workflow

First slice of the DOC series (`.scratch/DOCS-PLAN.md`, maintainer-approved
round 1: VitePress, static GH Pages when public, mermaid, README +
CONTEXT lean-down later in the series; usage/administration/desktop
pages and a DuckDNS suggestion page promoted into the pass). Scaffold
only: placeholder index page with one mermaid diagram, config, tooling,
workflow — content starts at DOC1.

- `docs/` = `@amphi/docs` workspace package, dev-deps only (the Docker
  image's filtered install never sees it; root `pnpm build` gains the
  docs build — VitePress build FAILS on dead links, which is the docs
  "test"). Deps + justifications: vitepress ^1.6.4 pinned (2.0 is
  alpha — stay off), vitepress-plugin-mermaid ^2 + mermaid ^11 (the
  standard mermaid integration, 476k/wk, client-side render), and
  mermaid's five UNDECLARED runtime deps (dayjs, debug,
  @braintree/sanitize-url, cytoscape, cytoscape-cose-bilkent) declared
  in-package — plugin issue #77's clean workaround (brc-dd) so pnpm
  stays STRICT: no shamefully-hoist, no public-hoist-pattern.
- THE FIGHT the plan predicted, found live and closed: dev-mode mermaid
  died with "does not provide an export named 'default'" on fastdom —
  mermaid rides CJS deps that vite's dev optimizer must prebundle under
  strict resolution. Fix: `vite.optimizeDeps.include: ["mermaid"]` in
  the VitePress config (the plugin's documented workaround). Verified
  by a throwaway Playwright probe against BOTH `vitepress dev` AND the
  built `vitepress preview`: mermaid svg renders, zero page errors.
  Probe deleted after use.
- `config.mts`: `base: "/amphitheater/"` (future GH Pages project URL,
  set day one so links never re-bake), local search, minimal
  nav/sidebar (grows per slice — no dead links), `theme/index.ts` +
  `custom.css` = 3-line amber brand override (`--vp-c-brand-1/2/3` =
  Tailwind amber-400/300/500, matching the app's primary token).
- `.github/workflows/docs.yml` = the repo's FIRST workflow, deliberately
  dormant: workflow_dispatch-only build job (checkout → pnpm via
  packageManager → node 24 → filtered install → docs build →
  upload-pages-artifact) runs fine while private; deploy job gated
  `if: !github.event.repository.private` → actions/deploy-pages, so
  Pages goes live the day the repo is public (one-time then: Settings
  → Pages → Source GitHub Actions, flip trigger to push). Recorded
  decision: a docs-only dispatch workflow does NOT unlock the general
  CI backlog item (that still rides the publishing-home decision).
- Tooling wiring: pnpm-workspace packages += docs; root `docs:dev`
  script; root tsconfig solution references `docs/tsconfig.json`
  (noEmit; `env.d.ts` declares `*.css` + references vitepress/client —
  the css side-effect import was the one typecheck error); .gitignore +
  .prettierignore get `.vitepress/dist` + `cache`.

Gates: typecheck PASS (5 packages — one transient SIGKILL of client tsc
while five ran concurrently during bring-up; clean since, no script
changes made), lint PASS (0 docs warnings — oxlint caught the unused
defineConfig import before I did), server 89 + client 234 + desktop 47
PASS, docs build green, mermaid render verified dev + preview. Docs:
this entry, CONTEXT status + package-table row, TASKS queue note.
Next: DOC1 — Getting Started (Docker + DuckDNS) + the real index page.

## 2026-10-06 · DOC1: Getting Started — Docker, DuckDNS, real landing page

First content slice of the DOC series. Three public pages, nav/sidebar
wiring, no code changes — docs only, CONTEXT untouched by design (the
lean-down is DOC7's one topic).

- docs/index.md becomes the real landing page: VitePress home layout
  (hero + actions + six feature cards + the fan-out mermaid diagram
  below). Copy carries the values without internals: screen audio
  never a mic, watching is just a link, watch-party tiles, one small
  server, admin-created accounts + guest-by-link, ephemeral rooms.
  The under-construction tip stays (architecture/usage/admin/desktop
  pages still pending) but now names what's coming.
- getting-started/docker.md — the full run-it path: prerequisites,
  clone, .env from example, THE ENV TABLE (every knob with its
  default and reason: BETTER_AUTH_SECRET/URL, MEDIA_ANNOUNCED +
  MEDIA_LISTEN as the "can anyone else see my screen" pair, TRUSTED_
  PROXIES, ALLOWED_ORIGINS, RTC range, DB_PATH, LOG_LEVEL, HOST/PORT
  pinned by compose + how to move the port), build + first-boot
  (setup screen creates THE admin, registration closes after), the
  Caddy block, the firewall truth (TCP 80/443 to the proxy, UDP
  40000-49999 DIRECT — media never crosses the proxy), update path,
  data location (one sqlite file on the named volume; bind-mount +
  SELinux :Z note; rooms in-memory by design), health check, two
  troubleshooting quick hits.
- getting-started/duckdns.md — the "works on localhost → friends can
  reach it" page, framed explicitly as a suggestion (it's the
  reference deployment's own pattern): claim the subdomain, A record
  or AAAA for IPv6-only hosts (first-class), dynamic-IP updater (cron
  curl one-liner with the token-is-a-secret note; linuxserver/duckdns
  mentioned), the same Caddy block (plain duckdns.org subdomain needs
  no plugin), the three .env lines, UDP-range reminder. Linked from
  docker.md's ends; docker.md's table links back.
- config.mts: nav gains Getting Started; sidebar gains the Getting
  Started section (Docker, DuckDNS). No dead links anywhere — the
  build is the test and it's green.
- Shiki note: the two Caddy blocks + the cron line render as plain
  text (caddyfile/cron grammars aren't loaded by default; a shiki
  devDep + markdown.languages entry would light them up — declined
  for now, one more dep for three tiny blocks; noted for a possible
  polish pass).

Verification: docs build green (dead-link check passes; links come
out base-prefixed with .html — confirmed in dist markup), hero +
mermaid markup present in dist/index.html, env table + duckdns API
line present in the dist pages. Gates: typecheck PASS, lint PASS
(three pre-existing warnings elsewhere, zero in docs), desktop 47 +
client 234 + server 89 PASS. Docs: this entry only (plan: CONTEXT
touch reserved for DOC0 + DOC7). Next: DOC2 — architecture pages
(overview, screensharing, networking; two diagrams ported, one new
topology).
  Review tweak (maintainer, same session): the hero's second action
  ("Give it a domain" → duckdns.md) is removed — one action, Get
  started; DuckDNS stays reachable from the prose link at the page
  foot and from docker.md.

## 2026-10-06 · DOC2: Architecture — overview, screensharing, networking

Second content slice of the DOC series: the three architecture pages
from the plan (overview hosts the system diagram + anchors the two
children), sidebar/nav wiring, index tip updated (usage/admin/desktop
still pending). Docs only; CONTEXT untouched (lean-down is DOC7).

- architecture/overview.md — the system picture as a public-safe
  rewrite of the old internal whole-system diagram: same topology
  (browser + desktop → Caddy → ONE Node process: REST + room ws +
  static SPA + auth + SFU + sqlite), stripped of internals (no source
  file names, no shared-package build-time plumbing, no vendored-module
  naming — hygiene rules applied). Read-off properties as prose: one
  process/image with version-matched client+server + protocol-version
  welcome; two planes (control via proxy, media direct UDP); browser
  first-class, desktop = same UI + native extras via the narrow bridge;
  almost nothing persists (users/sessions only; no Redis/TURN/broker).
- architecture/screensharing.md — the SFU model (one stream in, one
  copy per viewer out; multiple simultaneous sharers; welcome snapshot
  for late joiners; self-preview local, no self-consume), the share
  session sequence diagram ported from CONTEXT nearly verbatim (already
  public-safe), wire guarantees users can rely on (versioned welcome,
  request/reply multiplexed on one socket, the four request-scoped
  media error codes never kill the room, 64 KiB frame cap + rate
  limits + room caps), codecs (Opus + VP8), the six-preset quality
  table (1440p60/8M · 1440p30/5M · 1080p60/4M · 1080p30·default/2.5M ·
  720p60/2M · 720p30/1.2M — verified against shareProfile.ts; the
  server never enforces the cap, it's the sharer's upload promise),
  viewer-side facts (muted-by-default, per-tile volume, viewer-local
  pin/PiP), and the desktop-app paragraph (per-app audio + Wayland
  portal picker — no upstream naming, full page deferred to DOC5).
- architecture/networking.md — the two planes with a NEW mermaid
  topology diagram (app → HTTPS/WSS 443 → Caddy → loopback 3000 with
  ws upgrades through; RTC ↔ SRTP/UDP 40000-49999 direct, never through
  the proxy — bidirectional dotted arrows), the four-row port table
  (80/443 TCP to proxy, 3000 loopback-only, UDP range), why compose
  uses host networking (bridge NAT + 10k UDP ports + ICE = flaky; the
  one-container-no-port-algebra argument), the two addresses that make
  or break remote viewing (ANNOUNCED = the address browsers dial,
  LISTEN = the interface bound — "works on my machine but not for my
  friends is one of these two, every time"), IPv6-only as first-class
  (AAAA + public v6 + open the range; the reference deployment runs
  this way). Cross-links to the Docker env table anchor both ways.
- config.mts: nav gains Architecture; sidebar gains the Architecture
  section (Overview / Screen sharing / Networking). index.md tip now
  says usage/administration/desktop are coming, and the How-it-works
  prose links the architecture pages.
- Render verification beyond the build: mermaid renders client-side,
  and these diagrams use syntax the build can't validate (edge-to-
  subgraph, bidirectional dotted arrows, sequence notes) — so a
  DOC0-style Playwright probe ran against vitepress preview: all four
  pages (index + 3 new) render their diagram as real SVGs, zero page
  errors. Probe deleted; preview server killed.

Gates: docs build green (dead-link check passes incl. the #configure
anchor target), typecheck PASS, lint PASS (0 docs warnings), desktop 47
+ client 234 + server 89 PASS. Docs: this entry only. Next: DOC3 — the
usage guide (using rooms), verified against the live UI while writing.

## 2026-10-06 · DOC3: Usage guide — Using rooms

Third content slice of the DOC series: docs/usage.md, the end-user
guide to the web app, written against the live UI copy (every quoted
string and behavior verified against client/src/i18n/en.json and the
client code, per the plan's "verified against the live UI" clause).

- Rooms in one paragraph: a room is a URL, entry needs no account,
  accounts exist to create rooms + administer; ephemeral, reaped
  after the last peer leaves, nothing stored.
- Getting in: the join row accepts a bare id or a full pasted link
  (foreign-instance notice is real copy); room ids are 16 lowercase
  HEX chars (example id fixed from my first draft's non-hex one after
  checking ROOM_ID_PATTERN — the app's own "letters and numbers"
  badLink copy is looser than the truth); Create-a-room is the
  account button, visitors get the hint.
- Who's who: generated two-word visitor names + live pencil rename
  (peer-renamed), accounts carry their account name, roster popover
  with (you).
- Sharing: the picker (screen/window/tab, tab-or-screen-with-audio is
  the watch-party trick, never a mic), the SIX-preset quality table
  with the picker's exact labels incl. annotations (1440p60 best
  quality, 1080p30 balanced default, 720p30 lowest bandwidth) and a
  reach-for-it-when column; quality is chosen before share and before
  retry, hidden mid-share; Cancel while starting; stop via button or
  the browser's own bar; the veiled local-preview "Your Stream" tile
  explained as a mirror; one-share-per-person stated plainly.
- Watching: tile per sharer (simultaneous sharers, squarest grid),
  muted-by-default with the two reasons, per-tile volume, fullscreen,
  PiP where the browser ships it, pin-to-spotlight incl. the
  pinned-lone-share-stays-big rule and viewer-local framing.
- Room header: room id vs full-URL copy; roster/quality popovers.
- When things end: honest ended reasons with rejoin-is-a-reload
  framing; no auto-reconnect stated as a feature (the app doesn't
  pretend a drop didn't happen).
- Desktop tip box: per-app audio + system picker pointer to the
  desktop page (still pending, no dead link).
- Wiring: sidebar gains the Usage section (Using rooms); index tip
  now names administration + desktop as pending, foot links the usage
  page. No mermaid on this page by design — prose guide; build +
  markup check confirm it landed.

Gates: docs build green (dead links pass), typecheck PASS, lint PASS
(0 docs warnings), desktop 47 + client 234 + server 89 PASS. Docs:
this entry only. Next: DOC4 — administration page.

## 2026-10-06 · DOC4: Administration page

Fourth content slice of the DOC series: docs/administration.md, the
operator's guide — framed as "the whole job is small": accounts in,
accounts out, live oversight. Verified against the admin pane's live
copy + the server routes before writing.

- The first account creates itself: fresh install = one-time setup
  screen, first account IS the admin (the setup copy quoted nearly
  verbatim), registration closed from then on — no sign-up form ever;
  the account front door is the admin. Cross-linked to docker.md's
  first-boot anchor.
- Creating accounts: username rules from the validation copy (3-30,
  letters/numbers/dots/underscores); the hand-off card with the
  generated 12-char one-time password — generated server-side (checked
  admin.ts: randomBytes, returned once, stored only hashed via
  better-auth createUser), shown EXACTLY once, copy-before-closing;
  the honest reset story: lost password = delete + recreate (no reset
  flow exists — stated plainly, not papered over).
- The pane: rooms + accounts tables, 5s refresh with writes-land-
  instantly framing; rooms table columns (id/created/peers/empty-
  after); oversight-not-control framing for rooms (no kick/close
  buttons — rooms reap themselves; stated as a fact, not an apology).
- Roles + guardrails: user vs administrator; every role change and
  delete behind a confirm that names the account; delete is permanent
  no-undo and takes the account's sessions with it (verified: delete
  delegates to better-auth removeUser); the last-admin guard explained
  with the WHY (a server you can lock yourself out of is a server
  you'd redeploy to fix) — the "however many admins you make, the
  final one is stuck until you promote someone else" framing.
- Keeping it alive: logs as the observability surface (docker compose
  logs -f), updating/backups + health cross-linked to docker.md
  anchors (both anchors verified present in dist markup).
- Wiring: sidebar gains the Administration section (Accounts and
  oversight); index tip now names only the desktop page as pending;
  index foot adds the administration link.

Gates: docs build green (dead links + both anchor targets pass), typecheck
PASS, lint PASS (0 docs warnings), desktop 47 + client 234 + server 89
PASS. Docs: this entry only. Next: DOC5 — the desktop app page
(acquisition wording per Q8 default: build via pnpm dist:linux,
downloads arrive with public availability).

## 2026-10-06 · DOC5: Desktop app page (Linux)

Fifth content slice of the DOC series: docs/desktop.md — the last
planned content page; the site structure from the plan is now
complete (README + CONTEXT lean-down remain). Framed as "the web app
plus native powers": same interface, same protocol, interop free —
nobody in the room needs to know which side you're on.

- Getting it: AppImage (chmod +x + run), FUSE fallback note
  (--appimage-extract-and-run / fuse2-libfuse2 — standard AppImage
  knowledge, no over-claiming); ACQUISITION per the Q8 default the
  maintainer left standing: "Ready-made downloads arrive with public
  availability. Until then build it yourself" — clone, pnpm install,
  pnpm dist:linux, output desktop/release/amphitheater-<version>-
  x64.AppImage (path verified against electron-builder.yml), Node +
  pnpm noted as build prerequisites. Swap point for a releases link
  is exactly that one sentence, when the publishing decision lands.
- First run: no built-in server, no default home — the instance
  picker IS the app until an instance is chosen: paste the full URL,
  probe (honest three-way error copy: not reachable / not an
  Amphitheater instance), connect, remembered. Saved list MRU-first
  with the current marker, one app serving several servers, offline
  boot = dialog with the list + continue-anyway. Sign-in + visitor
  name are per instance; switching lives in Settings. All verified
  against the picker i18n copy + instance.ts behavior.
- Sharing with native powers: same presets/one-share rule as the web
  (usage.md cross-linked by reference, not duplicated); the two
  browser limitations replaced: (1) Wayland portal picker — system
  picker with real screen names, works where browser capture on
  Wayland is flaky/absent; (2) the per-app audio section as the
  picker's real modes: No audio / All apps (with the own-playback
  exclusion = no echo of the stream you're watching — the politeness
  detail from the audio runtime) / Choose apps with a live checklist
  by real application name + the game-not-chimes framing; Refresh
  semantics (pre-boot sounds appear after a refresh or next app
  event); choice persists across rooms, applies at Share time.
- The rules that don't change: screens only — the mic rule holds in
  the shell exactly; same SFU + protocol, desktop sharer and browser
  viewers interoperate freely. No upstream naming anywhere (hygiene
  rule: "the shell's native audio capture" is the only wording used).
- Wiring: sidebar gains the Desktop section (The desktop app (Linux));
  the index growth tip is REMOVED — all planned pages now exist; index
  foot adds the desktop link.

Gates: docs build green (dead links pass), typecheck PASS, lint PASS
(0 docs warnings), desktop 47 + client 234 + server 89 PASS; dist
markup confirms AppImage/app-audio content landed, desktop link
resolved, growth tip gone. Docs: this entry only. Next: DOC6 —
README.md (quickstart mirroring DOC1 + docs link; short dev section,
no screenshot, no license line while private — the §3 defaults).

## 2026-10-06 · DOC6: README.md

Sixth content slice of the DOC series: the repo's first README — the
§3 outline with the standing defaults (short dev section; no
screenshot, no badges, no license line while private — all deferred to
public-release time by Q4).

- Structure: title + one-liner (very small self-hosted screen sharing,
  SFU, rooms by link), the screens-only statement in the second
  paragraph (mic capture does not exist in this app, anywhere), eight
  feature bullets (SFU fan-out, link rooms, six share profiles,
  muted-by-default tiles + pin/PiP, closed-registration accounts,
  admin pane, Linux desktop shell w/ per-app audio, one Docker image),
  Quickstart, Documentation, Development.
- Quickstart mirrors DOC1's first steps exactly (clone, .env.example
  with the openssl one-liner, compose up --build, localhost:3000
  first-login-creates-admin) then hands off to the docs for TLS /
  domain / remote viewers — README advertises, docs teach, no drift
  maintained by keeping the README's surface to the four lines that
  can't drift.
- Documentation section: points at docs/ in-repo + pnpm docs:dev,
  with the same acquisition sentence shape as the desktop page ("a
  hosted copy arrives with public availability") — the swap point for
  the Pages URL is that one sentence. No dead external links.
- Development section (short by default): Node >= 24, pnpm 12 pinned
  via packageManager (corepack), install, dev:server + dev:client
  with honest one-line descriptions (API on loopback; Vite proxies
  /api — checked vite.config.ts before writing, corrected my first
  draft's "API + static server" claim), test/typecheck/lint, and one
  line pointing at the desktop/e2e/docs workspace filters.
- README prose is not app UI — the i18n rule doesn't apply (recorded
  in the plan).

Gates: docs build green, typecheck PASS, lint PASS, desktop 47 +
client 234 + server 89 PASS (README is markdown — no code paths
touched; gates run per the standing agreement). Docs: this entry only.
Next: DOC7 — the CONTEXT.md lean-down (the delicate slice: §4
keep/move/slim table, with the acceptance guard that CONTEXT still
answers what-is/built/next/run/limits on its own).

## 2026-10-06 · DOC6b: Homepage / What-is split (maintainer request)

Between DOC6 and DOC7, maintainer ask: the homepage and "What is
Amphitheater?" were the same page (the home layout carried the
explanation); split them into two.

- docs/what-is-amphitheater.md (NEW): the prose page the plan's index
  brief originally described — the idea in one paragraph, the fan-out
  diagram (now with labeled edges: one stream in / a stream each), an
  evening-walkthrough (create → join by link → share with the sound →
  muted tiles → room vanishes), What it is (small / screen-audio-only
  / rooms-are-links / yours), and What it isn't, on purpose (not a
  meeting tool, not a recorder, not peer-to-peer, not a platform —
  the hard-limits + non-goals list in public-safe phrasing), closing
  with the three next-links (getting started / usage / architecture).
- docs/index.md: pure landing now — hero (still one action; the
  maintainer's earlier single-action preference stands), six feature
  cards unchanged, and a compact "New here?" section linking the
  what-is page first, then the run/read ladder. The mermaid diagram
  and how-it-works prose MOVED to the what-is page (homepage has zero
  diagrams — verified by probe).
- config.mts: sidebar Overview section now points at
  /what-is-amphitheater instead of /. Nav Home unchanged.
- Verification: docs build green (no dead links), Playwright probe
  confirms 0 diagrams on / and 1 rendered SVG on the new page, zero
  page errors; typecheck/lint/tests all PASS (config.mts touched so
  typecheck mattered).

Docs: this entry. Next: DOC7 — the CONTEXT.md lean-down.
  DOC6b round 2 (maintainer): the homepage's "New here?" section is
  removed entirely, and the hero action (still labeled Get started)
  now targets /what-is-amphitheater — the funnel is landing → the
  explainer page → its next-links; the homepage links nothing else.

## 2026-10-06 · DOC7: CONTEXT.md lean-down — the DOC series' closing slice

The delicate one: CONTEXT slimmed to its AGENTS rule-1 job (present
truth for agents + maintainer) now that the user-facing teaching lives
in docs/. Maintainer's framing honored explicitly: docs updated but NOT
bloated (user-facing: using/setting up only); CONTEXT agent-facing.
Net: 50 KB+ → 24 KB, 335 → 275 lines, 116 insertions / 175 deletions.

- Header gains the docs pointer + the one-way dependency: user-facing
  docs live in docs/ (site complete, README at root), pages are
  public-safe (no task numbers/.scratch/HISTORY narrative/upstream
  naming — DOCS-PLAN §2.2), CONTEXT feeds docs, docs never feed
  CONTEXT.
- Status paragraph REFRESHED (was stale at HEAD d7f1ea2, pre-D-series
  counts): HEAD dad93f4 + this slice, all series complete (Tasks
  3/3f/4/5a-c/6/8, Task 7 deprioritized, D-series, DOC series),
  counts server 89 / client 234 / desktop 47 / browser e2e 8/8, next
  = Task 9a before any building, manual capture rows + human queue
  (trademark, upstream license, publishing home) kept. The long stale
  prose paragraph duplicating the table (pre-4a snapshot) is DELETED —
  the table + sections below are the truth.
- Package table SLIMMED HARD per the plan (purpose + entry points +
  invariants; the narrative history in those cells was HISTORY's job):
  client (pages map, storage-layer rule, media/ file map incl. the
  FIFO one-outstanding + request-scoped-errors invariants, apiFetch/
  wsUrlFor rule, account-name join, deps), server (composition-root +
  route-family map, roomWs contract list, socket-blind media/ +
  fan-out shape, DB), shared (protocol inventory — trimmed, same
  content), e2e (wipe-in-webServer gotcha kept, test inventory, E2E_
  REUSE), desktop (shell invariants, relay/ containment rules,
  displayCapture deny-on-cancel, appAudio naming precedence +
  self-tag exclusion, packaging gotchas, dist:linux output), docs
  (row kept current + go-public steps). The stray share-start-
  resilience bullet that dangled under Attribution is folded into the
  client/desktop rows where it belongs.
- Media plane section: user-facing diagrams now live in docs
  (screensharing + networking pages); CONTEXT keeps the compact
  agent-wiring list (lazy worker, welcome snapshot semantics, shared
  recv transport, the three RTC env knobs).
- Deployment: one-para pointer to the docs guides + the INTERNAL-ONLY
  bits kept here (image internals incl. /app/client/dist path
  contract, host-networking rationale, SELinux :Z, container
  verification recipe, fresh-install lessons: ws prod dep +
  allowBuilds peers).
- Running & developing: KEPT (agent-facing) + gains docs:dev and the
  docs-in--r-typecheck/build note (docs build fails on dead links).
  Hard limits verbatim, untouched. Dependency philosophy + Attribution
  & licensing verbatim, untouched — internal, never moves to public
  docs.
- Guard check (the plan's acceptance test): CONTEXT alone still
  answers what-this-is ✓ / what's-built ✓ (status + table) / what's-
  next ✓ (9a + queues) / how-to-run-test ✓ (Running & developing) /
  hard limits ✓ (verbatim). Table structure verified (7 rows × 2
  cols, clean delimiter row — a hand-wrap artifact had left an
  internal space in it; caught and fixed before landing).

Gates: typecheck PASS, lint PASS, desktop 47 + client 234 + server 89
PASS, docs build green (nothing docs-side touched — guards run per
agreement). The DOC series is COMPLETE. Next: Task 9a — vitals-v2
design slice in front of the maintainer.

## 2026-10-10 · BRAND: logos — desktop icon, favicon, navbar mark

The maintainer supplied two 1080×1080 logo PNGs; this slice wires them
in everywhere the product shows a face.

- `brand/` (new, repo root): the two originals, verbatim, as the
  canonical sources — `Amphitheater_Rounded_Gradient.png` (colored) +
  `Amphitheater_Transparent_White.png`. Every derivative regenerates
  from here (ImageMagick, sizes below); nothing edits the originals.
- Desktop icon: `desktop/build/icon.png` = colored logo at 512×512 —
  electron-builder's default buildResources lookup, zero config.
  Verified by building the AppImage and extracting: embeds
  `usr/share/icons/hicolor/512x512/apps/amphitheater.png`,
  `.desktop` says `Icon=amphitheater`. (Gotcha: a 1080 source ships as
  a single nonstandard 1080 hicolor entry; 512 is the size the tooling
  treats as standard — keep build/icon.png at 512.)
- Favicon: `client/public/favicon.png` = colored at 512×512,
  `index.html` link retargeted from the old placeholder `favicon.svg`
  (deleted). dist verified: png present, svg gone, html references it.
- Navbar mark: `client/src/assets/logo-white.png` = white at 128×128
  (rendered size-6 = 24 px, a touch taller than the text it sits next
  to), imported through Vite (hashed asset), a
  decorative img left of the instance host in the home link. The link
  became a flex row; `truncate` moved onto an inner span so long hosts
  still ellipsize (truncate on a flex container doesn't reach the
  text).

No i18n (decorative image), no new deps. Navbar test's
`textContent === "localhost"` unaffected (alt="" contributes nothing).
Gates: client 234 PASS, typecheck PASS, lint PASS (warnings all
pre-existing), client build green, AppImage built + inspected.

## 2026-10-10 · BRAND2: logo into README + docs site branding

Maintainer follow-up to BRAND: the logo appears wherever the project
shows its face outside the app itself.

- README.md: colored logo centered (width 160) above the h1,
  referencing `brand/Amphitheater_Rounded_Gradient.png` in-repo (no
  new derivative — GitHub camo handles it); DOC6's no-screenshot
  default untouched otherwise.
- Docs site, three standard VitePress branding spots, all from the
  colored logo (site is light+dark; white would vanish in light):
  - `docs/public/logo.png` (512) → home hero image (`index.md`
    frontmatter) + navbar logo (`themeConfig.logo`) — both auto
    base-prefixed by VitePress.
  - `docs/public/favicon.png` (256) → `head` icon link. GOTCHA
    verified by building: `head` entries do NOT get `withBase` — the
    href must be hand-prefixed `/amphitheater/favicon.png` or the
    favicon 404s under the base (navbar/hero do get it automatically).
  - dist verified: favicon link, navbar `VPImage logo`, and hero
    `alt="Amphitheater logo"` all resolve under `/amphitheater/`.
- Docs row in CONTEXT notes the hand-prefix gotcha; brand-assets note
  gains the docs/README derivatives.

Gates: docs build green (dead links pass), typecheck PASS (config.mts
touched), lint PASS (warnings all pre-existing).

## 2026-10-10 · AUDIO1: tile mute button and volume slider are linked

Maintainer request: the per-tile mute button and volume slider were
independent states — mute retained the old volume, dragging the slider
while muted did nothing audible, and the two controls could disagree.

- `useTileAudio` rewritten around ONE source of truth: `volume` (0–1).
  `isMuted` is derived (`volume === 0`), never separate state, so the
  button and slider can never desync again.
- Unmute restores `lastVolumeRef` — the last non-zero slider position,
  seeded at `DEFAULT_VOLUME = 1` (100% by default, previously set
  volume after any drag). Muting zeroes the volume; dragging above
  zero unmutes and updates the restore point; dragging to zero mutes.
- Effect still writes both `element.volume` and `element.muted`
  (React's JSX `muted` prop is unreliable across re-renders; the
  imperative pattern stays).
- Muted-by-default start unchanged (autoplay policy + politeness).
- `ShareTile` adapted to the new hook shape only (`isMuted`,
  `toggleMuted`) — slider visibility/pin position deliberately NOT
  touched here; that is the next slice (AUDIO2).
- No persistence of lastVolume: per-tile, in-memory, session-scoped.

Gates: client 236 PASS (unmute-to-100%, drag-above-zero unmutes,
drag-to-zero mutes, restore-0.5-not-1 added; old standalone
slider-drives-volume test absorbed), typecheck PASS (hook return shape
renamed), lint PASS (warnings all pre-existing).

## 2026-10-10 · AUDIO2: always-visible volume slider + pin between slider and fullscreen

Maintainer request (round 2 of the tile-controls update): the slider's
hover expansion made the control row reflow whenever it opened or
closed, and pin sat leftmost instead of beside fullscreen.

- Slider is now always rendered at a fixed `w-20` (`accent-primary`):
  the row's layout is constant — no shift when the overlay reveals.
  The overlay itself still fades in on tile-hover/focus-within
  (unchanged contract).
- The `group/vol` wrapper and every `group-hover/vol:*` /
  `group-focus-within/vol:*` expansion class is gone — controls are
  flat siblings of the overlay.
- Order is now `[mute] [slider] [pin] [fullscreen] [pip]` — pin sits
  between the volume slider and fullscreen exactly as requested.
- AUDIO1's linking behavior untouched; no i18n changes (all keys
  existed).

Gates: client 237 PASS (always-visible-at-fixed-width and flat-order
mute→slider→pin→fullscreen tests added; hover-expansion test removed),
typecheck PASS, lint PASS (warnings all pre-existing).

## 2026-10-10 · AUDIO3: tiles unmuted by default, autoplay refusal falls back to muted

Maintainer request: streams audible on join instead of opt-in. The
old "surprise screen audio is rude" default is retired across code
and every doc that stated it.

- `useTileAudio`: initial volume is now `DEFAULT_VOLUME` (1) — tiles
  start unmuted at 100%. When the browser refuses unmuted autoplay
  (NotAllowedError — a cold deep-link before any interaction with the
  site), the hook falls back to volume 0 and retries play() muted, so
  the tile plays rather than freezes; the Unmute button is a real
  gesture and always works. Only NotAllowedError falls back —
  AbortErrors from mid-flight track swaps are retried by the next
  effect run. jsdom's play() returns undefined, hence the
  `Promise<void> | undefined` cast.
- `ShareTile`: the hardcoded `muted` JSX attribute is gone (the
  effect owns element.muted); `autoPlay` STAYS — it covers playback
  restart across the srcObject swaps when a share's audio track
  arrives after video.
- jsdom artifact: its internal attribute-autoplay now logs "Not
  implemented: HTMLMediaElement's play() method" (~2 stderr lines per
  run) because the video element is no longer muted — jsdom-internal,
  not interceptable via prototype stub, tests unaffected.
- Desktop shell unaffected (Electron requires no gesture).
- Docs updated everywhere the old default was stated: README feature
  bullet, docs index watch-party card, usage.md Watching section
  (with the autoplay-fallback honesty), what-is evening walkthrough,
  architecture/screensharing.md viewer's-side paragraph. SelfTile
  stays muted (own-preview; screensharing.md's self-tile sentence
  untouched). CONTEXT client row updated.

Gates: client 238 PASS (starts-unmuted + autoplay-refusal fallback
tests added; slider-link tests reworked to mute-first; order test
expects "Mute"), browser e2e 8/8 PASS (full media pipeline incl.
readyState on the watcher's tile), docs build green (dead links pass,
dist refreshed), typecheck PASS, lint PASS (warnings pre-existing).

## 2026-10-10 · 9b: admin vitals phase 1 — memory, CPU, uptime

Task 9's design slice (9a) happened interactively this session: the
VITALS-V2 doc (`.scratch/VITALS-V2.md`) went in front of the
maintainer with the full metric inventory, the network in/out design
(direction semantics, per-room granularity, poll-window rates), and an
Option B alternative (expose `/metrics` + Netdata instead of in-pane
cards — no maintained mediasoup exporter exists; kokutele's is
abandoned 2021). Maintainer decision: **keep it simple — phase 1 is
Memory, CPU, Uptime in the pane; network monitoring WITH HISTORY is a
follow-up step** (where the pane-vs-`/metrics` question stays open,
VITALS-V2 §7). This slice is that phase 1.

- `server/src/stats.ts` (new): the predecessor's collectors, ported
  and trimmed — `parseStatm`/`parseCgroupBytes` pure parsers,
  `processVitals`/`workerVitals` (window-since-last-read CPU%, null on
  the first windowless read; two panes polling self-normalize),
  `hostMemory` (os.* plus cgroup v2 truth when present). Units
  discipline intact: bytes converted exactly once (ru_maxrss KB,
  statm pages); fixed-path read-only file reads only; expected
  absences yield undefined, the route logs the rest.
- `routerResource`/`media`: `currentWorker()` — the resolved worker
  for vitals, tracked at spawn, nulled on died/close (guarded against
  a straggler spawn racing close), so the pane never sees a dead
  handle; null while media idles (lazy spawn preserved — idle servers
  and non-media tests still pay nothing).
- `GET /api/admin/vitals` (admin-gated): `{ now, startedAt, uptimeMs,
  process, worker|null, memory }`; worker rusage read is fail-soft to
  null (worker may die between accessor and IPC). Shapes in
  `@amphi/shared/admin` (`AdminVitals` family).
- Client: `VitalsCard` in the admin pane above Create-account —
  uptime pill; memory meters (container row only under cgroup v2,
  "no limit" label when unlimited; node + mediasoup self-scaled to
  their own peak ×1.25 with a peak tick, host line beneath); CPU rows
  for node + worker; honest "mediasoup is idle" note while the worker
  is unspawned. All copy through typed i18n keys (`admin.vitals.*`);
  `formatBytes`/`formatUptime`/`formatPercent` in the pane's format
  module (≥100 renders as an integer). `useAdminSnapshot` polls
  vitals in the same 5 s `Promise.all` — one snapshot, one stale flag.
- Gates: server 101 PASS (stats unit tests: parsers, windowless-null
  then ratio, impossible-pid rss degradation; vitals route: anon 403,
  admin shape, worker null on a never-sharing app), client 249 PASS
  (format + VitalsCard incl. container/no-limit/idle paths, AdminPage
  gains vitals mock + uptime assertion), browser e2e 8/8 PASS
  (admin pane e2e runs with the live card), typecheck PASS, lint PASS
  (warnings pre-existing). NEXT: network + history — design question
  first (VITALS-V2 §3/§7), then slices.

**Review round 1 (same session):** maintainer feedback on the card's
look — CPU moves LEFT of memory (two-column grid at `sm:`, CPU first),
the amber card wash is retired (`bg-primary-soft/10` read as a warning;
the OTP card keeps its wash — that one IS a highlight) in favor of a
regular dark pane: `border-neutral-800 bg-neutral-900/60`, one step
brighter than the page's `neutral-950`, meter tracks `neutral-800`
(readable against the new card), peak ticks brightened to
`neutral-400`. Text hierarchy rebuilt: uptime + meter values are the
bright mono numbers (`font-mono text-sm text-neutral-100`), section
labels `neutral-400` semibold uppercase, row labels `neutral-400`,
host/idle notes `neutral-400` xs. No logic, i18n, or API changes —
VitalsCard tests untouched and green (text-based). Gates re-run:
client 249 PASS, typecheck PASS.

**Review round 2 (same session):** maintainer asked what the right-edge
notch and the memory "percentage" meant — and was right to: the peak
tick always sat at exactly 80% of the track (the bar self-scales to
peak × 1.25, so peak/scale is constant), a static mark reading as a
rendering artifact rather than data. Fix: geometry stops doing work
text should do. MeterRow's tick is deleted; every row's value cell is
now a two-line stack — headline (mono, bright) + context sub-line
(11px, muted): memory node/worker rows show "peak 153 MiB" (the
all-time high-water RSS), the container row shows "of 1.0 GiB" (its
cgroup budget; omitted when unlimited), CPU rows show "of one core"
(% of one core over the last poll window — previously implied only).
Hover titles reworded to match (selfScaledTitle: fill = current RSS
scaled against the all-time peak). New i18n keys: peak/ofBudget/
oneCore. Gates: client 249 PASS (sub-line assertions added), typecheck
PASS.

**Docs round (same session):** the phase-1 vitals card gets its
user-facing docs. `docs/administration.md` grows a "The server card"
section after the pane tables — uptime; memory bars explained by what
each is measured against (node scaled to its own all-time peak and
why; mediasoup lazily started on first share with the idle note
called out as normal; container row as the one bar that predicts an
OOM kill, Docker-only, "no limit" label); CPU as % of one core per
refresh window with the first-window dash explained as the missing
previous sample; closing note that the card is a read-only picture
with every value labeled by its yardstick. README's admin-pane bullet
gains "plus a server card with uptime, memory, and CPU". Docs hygiene
held: no task numbers, no scratch paths, no predecessor naming; UI
literals in quotes/bold (code formatting stays for commands/paths).
Gates: docs build green (dead-link check passes), client 249 + server
101 + typecheck still green from the round before.

## 2026-10-10 · 9c — network history (phase 2): per-room traffic, persisted, graphed

Maintainer opened phase 2 with the use case that settled the old
pane-vs-/metrics question: "if Linode emails me about too much
network, I want to verify it's the app doing its job, not a
compromise — which rooms, and the usage." Per-room attribution is
something external dashboards fundamentally can't see (host-level
exporters measure NIC totals), so: pane it is, app-sampled,
app-stored (VITALS-V2 §7 Option B retired for this purpose — a host
dashboard remains a fine complement).

Decisions baked in:
- **Storage = the existing SQLite** (`data/amphi.db`), drizzle
  migration `20261010164038`: `network_sample` (t, room_id, in/out
  bytes, peers; PK t+room) + `room_session` (room_id PK, started_at,
  ended_at nullable). Survives restarts, which the after-the-fact
  use case demands. This moves "only users/sessions persist" — the
  maintainer's request is the scope move; CONTEXT non-goals updated.
- **Direction = the provider bill's**: IN = send-transport
  bytesReceived (sharer uplinks), OUT = recv-transport bytesSent
  (viewer fan-out — the side that trips alerts). Diffed from
  mediasoup's cumulative counters per 10 s tick; exact over the
  window, no bitrate-smoothing.
- **Room lifetimes are first-class** (the ask): registry gains
  `onCreate` (mirrors `onReap`), wired in app.ts to session rows;
  crash recovery closes orphaned live sessions at their last sample
  on boot; graceful shutdown closes them at stop.
- **Occupied rooms with no transports still get zero-byte rows** —
  occupancy is half the forensic answer, and zero-traffic rooms are
  how you prove the app WASN'T the one moving bytes.
- **Retention 14 days** (provider emails arrive days late), pruned at
  boot + daily. Sampling every 10 s; read() downsamples to ≤480
  buckets per request, fixed-length points (idle included — zero is
  data), per-bucket peers = busiest tick's app-wide sum.
- **Chart hand-rolled SVG** (~60 lines, no new dep — a chart lib
  would be the first client dep added for one card; justified in
  reverse): out amber / in neutral, gridlines at quarters with a
  1/2/5×10ⁿ axis ceiling, 4 time labels, pointer-hover crosshair.
  Numbers over geometry per the 9b lesson: a readout line always
  shows a concrete point (hovered, else latest) with rates + watchers;
  live durations derive from the history's `toMs`, not `Date.now()`
  (render stays pure — lint agreed).
- API: `GET /api/admin/network?window=1h|24h|7d` (admin-gated; bad
  params fall back to 24h — a bad query must not 500 the pane).
  Client: `NetworkCard` under the vitals card, own 5 s poll hook
  (`useNetworkHistory`) sharing the pane rhythm; room-session table
  live-first sorted by bytes; `formatBitrate` (decimal Mb/s,
  provider units) + `formatDuration`.

Honest edges, documented in administration.md: the first 10 s of a
share are baseline-only (pre-observation bytes unknowable), and a
crash-killed room ends at its last sample, not the crash instant.

Tests: server `netHistory.test.ts` (7: direction diffing, zero-row
occupancy, live-first ordering, boot recovery, shutdown close,
bucket math incl. busiest-tick peers + idle buckets, downsampling +
retention prune) + admin route tests (403, shape, window fallback);
client NetworkCard (totals/peak paragraph, readout, live badge,
empty state, window picker, stale alert keeps last data) + format
tests. E2E extended: the pane's Network region shows the created
room as live through the real server + sqlite. Gates: server 109,
client 255, browser e2e 8/8, typecheck + lint green, docs build
green. Docs: administration.md "Network history" section + README
bullet. Uncommitted, awaiting review.

**Review round 1 (same session): chart wheel retired.** Maintainer
pushed back on the hand-rolled SVG — rule 3 says battle-tested
library. Options weighed (recharts 3 / chart.js 4 + wrapper / uPlot):
recharts 3 won (React 19 native since 3.0, declarative SVG, numeric
X axis needs no date adapter, MIT, very active; ~50 KB gz
tree-shaken — noise next to mediasoup-client). uPlot rejected
(smallest but imperative + thin docs — we'd hand-write the wrapper,
re-inventing a smaller wheel); chart.js viable but options-soup +
date-adapter dep. Swap: RateChart is now ResponsiveContainer +
AreaChart (out = amber area, in = neutral line, animation off — the
5 s poll would flicker), CartesianGrid horizontal-only, 3-tick Y axis
in formatBitrate units, time XAxis with minTickGap, custom Tooltip
rendering the same readout row as the always-on latest-point line.
Deleted with the hand-roll: geometry constants, hover-move math,
niceCeiling, hoverIndex state (HistoryBody is stateless again).
Colors stay tokens via CSS vars (var(--color-primary) etc.).
NetworkCard.test stubs recharts (jsdom has no ResizeObserver; the
suite asserts text — real rendering is library territory, that being
the point of the swap, and the browser e2e covers the page). Gates:
client 255, e2e 8/8, typecheck/lint green. CONTEXT client row +
dep line updated with the justification.

**Review round 2 (same session):** four maintainer notes. (1) The
docs' "honest edges" paragraph compacted to one sentence (sampling is
10 s — first-tick and crash-moment both land inside that margin).
(2) Migration folder renamed 20261010164038_gorgeous_praxagora →
20261010164038_network_history (drizzle-kit's random name; safe —
no journal references it in this setup). (3) Retention question —
already built: 14-day prune at boot + daily (RETENTION_MS); volume
math: 8,640 rows/day/active-room ≈ 0.4 MB — bounded, no env knob
added (constant; change on request). (4) SQL-injection question:
drizzle sql`` interpolates values as BOUND PARAMETERS, never
concatenation — but the right fix was removing the raw fragments
entirely: every sql`` use replaced with typed operators (eq/lt/gte/
or/isNotNull/desc); netHistory.ts now contains zero raw SQL, making
the question unaskable. Server 109 PASS, typecheck green, docs green.
Storage alternatives (asked, answered in conversation): in-memory
ring (loses crash evidence — the provider email arrives days later),
JSONL log (hand-rolled query/retention engine, second persistence
mechanism), TSDB/rrd/prometheus (new server or cardinality
anti-pattern with random room ids) — SQLite stays the right fit at
0.1 writes/s with one process and an existing db.

**Review round 3 (same session): storage split, retention knob,
all-time window.** Maintainer: samples shouldn't bloat the backed-up
db (they're honestly deletable), retention should be env-
configurable (default 14d), and the card should offer all-time. Done:
(1) Network history moved to its OWN SQLite file — `data/network.db`
by default, `AMPHI_NET_DB_PATH` to override, defaulting beside
`AMPHI_DB_PATH` so custom paths (e2e mktemp, deployments) keep the
pair together and isolated. Migration chains split: `networkSchema.ts`
+ `drizzle.network.config.ts` → `drizzle-network/` (drizzle-kit's
`tablesFilter` turned out to be push-only, so the split is by schema
FILE — tool-supported, no fighting); auth chain back to
auth-tables-only. `openNetworkDatabase()` in db/connection.ts;
`buildApp` takes `netDb` (one app shape holds); logs announce both
dbs + the retention horizon. (2) `AMPHI_NET_RETENTION_DAYS` (default
14; invalid/≤0 values fall back to 14 rather than silently zeroing
retention). (3) `window=all`: spans from earliest stored evidence
(sample or session start; empty store falls back to a 24 h span of
zeros), still ≤480 buckets. Shared type, route whitelist, client
picker ("All time") updated. Docs: docker env table gains both knobs
+ the backup-excludable note; administration.md network section
rewritten accordingly. Security-review interlude: an rm-then-
regenerate compound command was declined; redone generate-first-
verify-then-remove. Gates: server 110 (all-time window test added),
client 255, e2e 8/8, typecheck/lint green, docs build green.

**Review round 4 (same session): naming + true independence.**
Maintainer: no if/else coupling between the databases — each must be
independent — and the second db is the METRICS database (room for
future metric families), the first is the APP database. Done:
`openDatabase`/`openNetworkDatabase` → `openAppDatabase`/
`openMetricsDatabase`, a symmetric pair over one shared
`openSqliteAt(path, migrationsFolder)` (the `:memory:` conditional
died too — `mkdir "."` recursive is a no-op, `ensureDirectory` needs
no branch). The cross-db coupling is deleted: `networkSibling()`
(deriving the default path from AMPHI_DB_PATH) is gone — metrics.db
has its own DEFAULT_METRICS_DB_PATH and its own
`AMPHI_METRICS_DB_PATH`; neither database knows the other exists.
Renames: `networkSchema.ts` → `metricsSchema.ts` (header: further
metric families join it), `drizzle.network.config.ts` →
`drizzle.metrics.config.ts` → out `drizzle-metrics/` (migration
folder `20261010214159_metrics_init`, same timestamp prefix so
ordering/hash semantics hold), script `db:generate:metrics`,
`AMPHI_METRICS_RETENTION_DAYS`, AppOptions `metricsDb`/
`metricsRetentionMs`, logs "app db:" / "metrics db:". Dockerfile ENV
gains `AMPHI_METRICS_DB_PATH=/data/metrics.db` (on the data volume,
same treatment as AMPHI_DB_PATH); e2e webServer gets its own
mktemp metrics db — the pair now provably isolated. Docs: docker env
table (app db / metrics db rows), administration.md wording.
Feature names stay network-flavored where they describe the FEATURE
(netHistory.ts, /api/admin/network, NetworkCard) — only the
database-facing names changed. Gates: server 110, e2e 8/8, docs
green, typecheck green, lint 7 warnings (pre-existing set).

**Review round 5 (same session): Dockerfile fix, caught by the
maintainer's review ask.** The round-4 ENV addition was syntactically
broken — the `\` continuation ended at AMPHI_DB_PATH, making the
metrics line an "unknown instruction" (build failure at best; a
silently unset var at worst, which would park metrics.db at
/app/data — off the volume, lost every rebuild). Fixed the
continuation, updated the knob comment to name both dbs. Verified
three ways: `docker build --check` clean; full image built under a
throwaway tag (amphitheater:metrics-smoke, not touching the deployed
`amphitheater` tag); booted with a throwaway BETTER_AUTH_SECRET —
logs show "app db: open" + "metrics db: open, retention set" with
both files on /data owned by node, server listening. Confirmed by
reading: compose pins only HOST/PORT so both db paths flow from
image ENV; drizzle-metrics/ ships via the same COPY+deploy mechanism
as drizzle/ (no "files" whitelist, .dockerignore doesn't exclude
it). Smoke container + tag removed; build layers stay cached for
the next real build.

**Post-9c fix (same session): memory section → one stacked bar.**
Maintainer: replace the memory meters with ONE bar where the total is
system memory and the fills are node / mediasoup / everything-else.
Client-only — the payload already carried rssBytes×2 + total/free.
VitalsCard memory section rewritten: single h-2 track (empty = free)
with three flex segments — node `bg-primary`, mediasoup
`bg-primary-soft` (both app, warm family), other `bg-neutral-600` =
used − node − worker (clamped ≥0; unknown worker RSS stays 0 so
"other" absorbs it, honest), widths % of system total; role="img"
with a composition aria-label (values, not just colors). Legend rows
carry the numbers (node/worker peaks kept), host line kept. Died:
container meter row + self-scaled peak meters, selfScalePeak(),
container*/selfScaledTitle/ofBudget i18n keys (API still returns
cgroup fields — informational, flag for later). Tests rewritten: 6
cases (aria composition, width math, legend+host+idle, worker
segment, negative-clamp, cgroup-ignored). Gotchas hit: formatBytes
cascades MiB→GiB (8049 MiB is "7.9 GiB", 16 GiB renders "16.0"),
jsdom CSSOM normalizes width "0.00%"→"0%". Docs: administration.md
server-card memory section rewritten. Gates: client 257, e2e 8/8,
typecheck, lint 7 (pre-existing), docs build.

**Post-9c cleanup (same session): unused stuff removed.** The stacked
memory bar left the vitals API's cgroup container fields
unconsumed; maintainer said remove. Died: parseCgroupBytes +
readCgroup + HostMemory's container fields (stats.ts — hostMemory is
now os.totalmem/freemem, one line), AdminMemoryVitals' two container
fields (shared), their parseCgroupBytes unit tests + the
cgroup-ignoring VitalsCard test, and a stale administration.md
phrase ("a container limit" in the yardstick sentence). The
readFile import survives (statm). Recoverable from git if the
OOM-predictor view is ever wanted again. Gates: server 107
(−3), client 256 (−1), e2e 8/8, typecheck, docs build.

## 2026-10-10 · v0.1.0 — release pipeline (Docker Hub + GitHub Releases) + Linux window icon

Maintainer asked for the first tagged release: image on Docker Hub
(`rhianmoraes/amphitheater`), GitHub Release carrying the Linux
AppImage, and a working icon on the Linux desktop. Plan approved
before coding (two slices).

**Slice 1 — the window icon.** The AppImage *package* was already
correct (hicolor 512, `Icon=`, `StartupWMClass=` — verified in
squashfs-root), but `BrowserWindow` never got `icon:`, so Linux
taskbars/alt-tab showed Electron's default — the .desktop entry only
saves launchers that resolve WM_CLASS. Fix mirrors clientRoot.ts
exactly: `desktop/src/iconPath.ts` (pure resolver, packaged =
`resources/icon.png`, dev = `desktop/build/icon.png` — src/../ and
dist/../ agree), `extraResources` stages `build/icon.png → icon.png`
in electron-builder.yml (same pattern as `web`), BrowserWindow passes
it. Verified: rebuilt AppImage carries resources/icon.png (512 RGBA,
byte-identical); the visual taskbar check joins CAPTURE-CHECKLIST
(brand icon, not Electron default). Desktop 49 (+2 resolver tests),
typecheck green.

**Slice 2 — version + pipeline.** All seven package.jsons 0.0.0 →
0.1.0 together (root drives /api/health + About — the Dockerfile
already copies it to /app/package.json; desktop drives the artifact
name). `.github/workflows/release.yml` on tag push `v*`: `checks`
(full install → typecheck + lint + test; safe on a fresh runner —
`-r test` is client/desktop/server vitest only, no Playwright
browsers) gates two publishers: `docker` (login-action +
build-push-action → `<version>` + `latest`; build stays inside the
Dockerfile) and `appimage` (filtered install incl. root-by-name for
generate-license-file → `pnpm dist:linux` → `gh release create` with
the AppImage + .sha256). Release notes: curated
`.github/release-notes/<tag>.md` wins, `--generate-notes` is the
fallback — rejected semantic-release/release-please/git-cliff (all
assume conventional commits + automated tagging; this repo is prose
commits, maintainer-tagged by design). amd64-only (arm64 = emulated
mediasoup worker builds, not worth it yet).

**Publishing decisions (maintainer, on the record):** Docker Hub repo
PUBLIC — image carries no Relay-derived code (Dockerfile filters to
server+client closures); maintainer accepted public binary
distribution of the non-desktop code while the source license stays
deferred. GitHub repo stays PRIVATE for now → the AppImage asset
(which contains vendored Relay code) is a sign-in-only download;
going public still rides the upstream license conversation. The
"publishing-home" queue item is settled for v0.1.0: Docker Hub +
GitHub Releases.

Docs: docker.md Updating gains the pull-instead-of-build path
(compose swap `build: .` → `image:`), README's Docker bullet names
the published image, desktop.md's "downloads arrive with public
availability" replaced by the Releases reality (sign-in while
private). CONTEXT: status, Deployment (release pipeline paragraph),
Attribution (the two decisions). Maintainer prerequisites before
tagging: Docker Hub repo created (public), access token + repo
secrets `DOCKERHUB_USERNAME`/`DOCKERHUB_TOKEN` on GitHub.

**Docs rework (same review cycle): the published image is the primary
download.** Maintainer: docs should gear toward outside viewers while
staying usable for their own server. docker.md rewritten pull-first —
no source checkout anywhere (the repo is private; the clone path was
unusable prose for the actual audience): a one-command `docker run`
taste (carries BETTER_AUTH_SECRET inline because the image runs
NODE_ENV=production and refuses to boot without it; secure-context
honesty: sharing works from localhost, off-machine needs the HTTPS
setup), then a complete copy-paste `docker-compose.yml` with the
environment inline (env_file kept as a tip, not the path), then the
FULL single-site Caddyfile at /etc/caddy/Caddyfile + reload command
(was a bare block). Updating is now `pull && up -d` primary, the
build-from-checkout path demoted out of the page. duckdns.md's env
snippet re-aimed at the compose environment block; what-is link line
says "from one docker pull"; README Quickstart swapped to the
docker-run taste + docs pointer (clone stays under Development). Docs
build green (dead links pass).

Releases home confirmed by maintainer: github.com/rhian-cs/amphitheater/releases
(now linked from docs/desktop.md).

**v0.1.0 run one + fix (same day).** Run one: checks + docker green
(image published — the maintainer's repository-level secrets were
right), appimage died at the final `gh release create`: the notes
flag was built as one string (`notes_flag="--notes-file $path"`
expanded quoted → a single argument) and gh rejected
`--notes-file <path>` as an unknown flag — word-splitting, not a gh
capability gap. Fixed with `set -- --notes-file "$notes"` + `"$@"`
(separate words, no arrays needed); tag moved to the fix commit
(40efc4d) because re-running a failed job replays the OLD workflow
file. Run two: all green — release live at
github.com/rhian-cs/amphitheater/releases/tag/v0.1.0 with the
AppImage + sha256 and the curated notes as the body. The maintainer
also re-authed the local gh CLI (token had expired — private-repo
404s), so runs/releases are monitorable from the session again.

## 2026-10-11 · dual-stack ICE: comma-pair listen/announced IPs

Post-v0.1.0 deployment debugging on the maintainer's public VPS:
viewers saw no
streams. Three layered causes, two config (fixed in the deployment
repo, not here) and one real gap in this app. (1) The maintainer's
`AMPHI_MEDIA_ANNOUNCED_IP=<public v4>,<public v6>` was the PREDECESSOR's
comma-list format — scs parsed dual-stack lists; Amphitheater passed
the joined string verbatim to mediasoup as one announcedIp → every
transport failed. (2) After singling the v4: still no media — the
VPS's cloud
firewall allows inbound UDP 40000–40100 only (the
predecessor's compose baked exactly that window); Amphitheater's
default 40000–49999 binds mostly-blocked ports → ICE dies. Fix:
.env gains AMPHI_RTC_MIN/MAX_PORT=40000/40100. (3) The real gap the
maintainer called out: why not support multiple IPs at all? No
considered reason — single-family scope blindness (docs said "IPv4 or
IPv6", singular), first dual-stack host this app met was the
maintainer's own VPS.

This slice fixes (3) and makes (1) impossible to repeat silently:
new `server/src/media/listenIps.ts` (pure) resolves
AMPHI_MEDIA_LISTEN_IP/AMPHI_MEDIA_ANNOUNCED_IP as single address or
comma pair, pairing one-to-one into mediasoup `listenIps` — dual-stack
gets one ICE candidate per family (listen `0.0.0.0,::` + announced
`<v4>,<v6>`, announced-only derives the bind wildcard per family,
neither-set = loopback dev default). Incoherent config (non-IP
garbage, length mismatch, family mismatch within a pair) crashes AT
BOOT with the fix named in the message — the v0.1.0 failure mode
(request-scoped media error, no hint which knob) is unrepeatable.
Wiring: MediaOptions/app.ts carry `listenIps: TransportListenIp[]`
(the old listenIp/announcedIp strings are gone); routerResource
consumes the array directly (transport.ts already read
router.listenIps — the seam was already there); index.ts resolves at
boot + logs the plane ("media plane: ICE listen addresses"). Tests:
8 new cases in listenIps.test.ts incl. the exact production footgun
(single listen + dual announced → boot error naming `0.0.0.0, ::`).
Docs: docker.md env rows + tip cover comma pairs and the boot-loud
mismatch; .env.example comment updated. Gates: server 115 (+8),
browser e2e 8/8 (real ICE through the new path), typecheck, lint
(pre-existing warnings), docs build. Not yet released — lands as
0.1.1 after maintainer review.

**Same review unit, two maintainer additions (pre-commit):** (1) The
RTC port pair got firewall-friendly DEFAULTS — 40000–40100 (~2 ports
per peer ≈ 50 peers; the predecessor's window, what cloud firewalls
commonly allow; the VPS's cloud firewall allows exactly this
window).
New `server/src/media/rtcPorts.ts` (pure): defaults when
unset/empty, boot-loud validation (non-integer, outside 1024–65535,
min>max) with the fix named; its exported DEFAULT_RTC_* constants are
the single truth — routerResource's worker settings fall back to
them, so every path (env, options, tests) lands on the same range.
index.ts logs the resolved plane with ports. 6 test cases.
(2) The env names went PLURAL for what they now accept:
AMPHI_MEDIA_LISTEN_IPS / AMPHI_MEDIA_ANNOUNCED_IPS — clean break, no
alias (app one day old, one deployment, whose .env is being rewritten
for the port fix anyway). All messages/tests/docs updated; singular
grep clean outside HISTORY. Docs: port table + mermaid + two-address
prose in architecture/networking.md restate the 40000–40100 default
and the dual-stack comma pairs; duckdns.md firewall reminder follows.
Gates re-run: server 121 (+6), browser e2e 8/8, typecheck, lint,
docs build.

**Released as v0.1.1 (2026-10-11, maintainer-directed post-review).**
All seven package.jsons bumped together; curated notes at
.github/release-notes/v0.1.1.md lead with the dual-stack feature and
a prominent breaking-change table for the plural env renames (old
singular names are NOT read — the only 0.1.0 deployment was being
reconfigured anyway). Gates at release: server 121, client 256,
desktop 49, browser e2e 8/8, typecheck PASS, lint PASS (pre-existing
warnings), docs build green. Tag → release.yml: checks → Docker Hub
0.1.1 + latest + GitHub Release. Privacy note for the record: an
audit before this commit caught the maintainer's real addresses in a
test fixture, the HISTORY narrative, and lunar/Linode host naming —
all scrubbed to documentation ranges/placeholders before anything was
committed; repo-bound files use doc ranges (203.0.113.x, 2001:db8::)
only. One pre-existing pushed entry (Task 9c) contains the word
"Linode" alone (no addresses) — left for the maintainer to decide
about a reword; removing it from history would need a rewrite.

**2026-10-11 — root `dev:desktop` script.** The desktop shell's dev
path existed (`AMPHI_DESKTOP_DEV_URL` → Vite dev server, verified in
the 5a/5b checklist eras) but only as a hand-typed incantation in
CAPTURE-CHECKLIST.md — every other dev entry point had a root script.
New root `pnpm dev:desktop`: builds `@amphi/shared` (desktop's tsc
compiles against shared/dist — same guard as `dev:server`), then runs
the desktop dev with `AMPHI_DESKTOP_DEV_URL` defaulting to
`http://localhost:5173` via sh `${VAR:-default}` so an outer value
wins (Vite bumps to 5174 when 5173 is taken). README dev block +
CONTEXT Running & developing updated to match. No code, no types
moved — script + docs only.

**2026-10-11 — fix: released AppImages shipped audio-dead (vendored
runtime's dist/ never in git).** Symptom (maintainer report): the
released desktop app detects no apps playing audio and sharing
carries no audio; `pnpm dev:desktop` works. Diagnosis on the dev
box, layer by layer: prebuild IS committed and IS unpacked into the
asar (`asarUnpack` configured, app.asar.unpacked verified); a
locally-built AppImage (stale 0.0.0 release/, audio code identical
to 0.1.1) detects everything live — run with audio routed to a
pactl null sink (silent; the first attempt played alarm sounds out
loud, sorry), it logged `audio apps: ffxiv_dx11.exe, sd_dummy,
Spotify` plus each silent pw-play stream appearing/leaving. So
packaging, asar loading, and PipeWire all work locally. The
released artifact itself (gh release download v0.1.1, sha256
verified) then reproduced instantly: `app audio unavailable:
Cannot find module '.../app.asar/node_modules/@relay/audio/
dist/index.js'. Please verify that the package.json has a valid
"main" entry`. Root cause: .gitignore's bare `dist/` rule matches
ANY dist directory, including the vendored package's — so when
vendor/relay-audio was committed, only package.json, README, and
the .node prebuild made it in; dist/index.js + loader.js (+ .d.ts)
stayed untracked locals. Fresh CI checkouts installed a hollow
file: dep and electron-builder packed it; the wrapper degraded to
no-app-audio by design (both symptoms, one cause). Dev/local builds
were blind to it because the working tree had the files. Fix:
.gitignore negation `!desktop/vendor/*/dist/` (vendored runtimes
carry their dist as-is — it IS their source), the four runtime
files now tracked, and a guard test (desktop/test/
vendoredRuntime.test.ts) that require.resolve's the package main —
resolution throws exactly the wild error on a hollow checkout and
never dlopens anything (dist/index.js loads the native addon at
module scope). Local AppImage vs released artifact was the decisive
delta; `pnpm test` would have caught this before any release.
Both released AppImages (0.1.0, 0.1.1) are audio-dead; re-release
is the maintainer's call. Desktop gates: 49 → 50.

**Released as v0.1.2 (2026-10-11, maintainer-directed post-review of
the audio-dead fix).** All seven package.jsons bumped together;
curated notes at `.github/release-notes/v0.1.2.md` lead with the
desktop hotfix and tell 0.1.1 server deployments they can stay (the
0.1.2 image is version alignment only — no server changes since
0.1.1). Gates at release: server 121, client 256, desktop 50 (+1
guard), typecheck PASS, lint PASS (pre-existing warnings). Tag →
release.yml: checks → Docker Hub 0.1.2 + latest + GitHub Release
with the AppImage.

**Post-release verification (v0.1.2, same session):** downloaded the
shipped AppImage from the GitHub Release (sha256 verified), ran it
with audio routed to a pactl null sink — `app audio: start`, live
detection (`audio apps: ffxiv_dx11.exe, sd_dummy, Spotify`), and a
silent pw-play stream tracked appearing/leaving. The 0.1.1
artifact's failure line (`app audio unavailable`) is gone. Fix
confirmed end-to-end on the released artifact.

**2026-10-11 — `pnpm install:desktop:linux`: local-checkout installer for
the AppImage.** Maintainer ask (after deferring a curl|sh installer):
install the app from a local checkout. New
`desktop/scripts/install-appimage.sh` behind root `pnpm
install:desktop:linux` (chains `dist:linux`): newest
`desktop/release/amphitheater-*-x86_64.AppImage` →
`~/.local/opt/amphitheater/` (one version on disk, older removed),
symlink `~/.local/bin/amphitheater`, then icon + menu entry
EXTRACTED FROM THE APPIMAGE ITSELF (`--appimage-extract` on the
icon path and `*.desktop` — electron-builder embeds both) into
`~/.local/share/icons/hicolor/<size>/apps/` and
`~/.local/share/applications/amphitheater.desktop`, with only
`Exec=` rewritten to the installed symlink (Icon/StartupWMClass/
Categories stay as shipped). Root cause of the missing icon this
fixes: a bare AppImage registers nothing — app grids need a hicolor
icon + .desktop, which nothing was installing. Second half of that
lesson, found live: ~/.local/share/icons/hicolor carried a stale
icon-theme.cache, and GTK ignores icons the cache doesn't list —
the installer now runs gtk-update-icon-cache after touching the
icon dir (update-desktop-database alone refreshes MIME data, not
icons). Idempotent re-run = update. Verified live: fresh 0.1.2
build installed, entry + icon in place, re-run clean. The deferred curl|sh lesson for go-public day:
release-asset downloads on a private repo 404 with a Bearer token —
`browser_download_url` doesn't take them; the assets-API route
(`Accept: application/octet-stream`) is the authenticated path, so
the public script should use it (with optional GITHUB_TOKEN) rather
than the browser URL.

## 2026-10-11 · SEC1: desktop navigation lockdown (audit M1)

First slice from the full security audit (`.scratch/SECURITY-AUDIT.md`,
same date). The audit's central desktop question — "can an instance
inject code into the shell?" — was answered NO by design (the window
only ever loads the bundled `app://shell` document; all instance
traffic is strictly-parsed JSON/ws; CSP `script-src 'self'`), but
nothing ENFORCED "the window never navigates away": no
`will-navigate` handler, no `setWindowOpenHandler`. A dropped link on
the window (or a future regression) would have loaded remote content
in the privileged renderer — preload bridge attached, and outside the
app://-scoped CSP, which only covers protocol-handler responses.

New `desktop/src/navigationGuard.ts` (narrow install* interface, the
displayCapture pattern): `setWindowOpenHandler` denies everything
(no popups exist in this app; external links would belong to
shell.openExternal inside the handler, never a real window);
`will-navigate` cancels any URL outside `app://shell/` — or the
`AMPHI_DESKTOP_DEV_URL` origin when dev mode is on — and logs the
denial (prefix match, not origin: the URL parser reports opaque
origins for non-special schemes like app://; prefixes end in "/" so a
sibling host can't match); `will-attach-webview` denies (webviewTag
is off — this keeps the escape hatch closed if that pref ever flips).
The app's own loads are untouched by construction: loadURL, reload,
and history.pushState never emit will-navigate, so START_URL,
Vite HMR reloads, and connectInstance's location.reload() don't
route through the guard. Wired in `createWindow` right after the
existing load-diagnostic listeners, with main's `log`.

Tests: `desktop/test/navigationGuard.test.ts` (6 cases — predicate:
shell paths pass, sibling hosts `app://shell.evil/`/`app://shellfish/`
refused, other schemes refused, dev origin admitted only when
configured; wiring: window.open denied, off-origin navigation
cancelled + logged, shell navigation untouched, webview attach
cancelled) and a second `e2e/test/desktop.e2e.ts` case proving the
real attack shape against the throwaway instance: window.open of a
reachable http origin returns null (no second window), and
location.href of the instance's SPA is cancelled in place — the page
keeps its app://shell href. The e2e assertion reads location.href via
expect.poll, not toHaveURL: a CANCELED navigation leaves Playwright's
frame bookkeeping "waiting for navigation to finish" forever
(page.url() → ""), a gotcha worth remembering for future
navigation-assertion tests.

Gates: desktop 56 (+6), desktop e2e 2/2, typecheck, lint (new
no-empty-pattern warning on the second test's `{}, testInfo`
destructure mirrors the first test's pre-existing one). CONTEXT
desktop row + gate counts updated. Audit follow-ups still open: M2
(set-auth-token gating), M3 (consumer dedupe), L1–L5 — see the audit
file's task split.

## 2026-10-12 · Desktop: dev-mode fallback screen + auto-load for a dead Vite dev server

Maintainer report: `pnpm dev:desktop` without `pnpm dev:client` gave a
blank window — the DEV_URL load died with ERR_CONNECTION_REFUSED
(logged, but the frame stayed empty; the trailing "client loaded" line
was Electron's error page counting as a finish-load). Fix:
desktop/src/devFallback.ts + wiring in main.ts's did-fail-load. On a
MAIN-FRAME failure of exactly DEV_URL (subresource failures and
ERR_ABORTED say nothing about the server, so they only log), the shell
loads an inert fallback page as a data: URL — dark/amber to match the
client tokens, names the unreachable URL and the `pnpm dev:client`
command — and starts watchDevServer: a 2 s poll (Electron net.fetch
injected; any HTTP response counts as up) that reloads the real dev
URL exactly once when Vite answers. So the forgetful order
(dev:desktop first) self-heals: fallback appears, dev:client starts,
client loads — no restart. The page is deliberately inert (inline
styles, no scripts, no requests; nothing executes before the client
arrives) and needs no app:// special case; the guard story is intact
because loadURL from main never emits will-navigate (navigationGuard
already documents that). One watch at a time — a failure of a retried
load replaces the watcher; cancelled on window close; late probe
answers after cancel stay quiet (exactly-once onUp). Dev-only by
construction: the packaged shell loads the bundled client and keeps
its missing-bundle dialog; the fallback copy is hardcoded English like
the shell's other error dialogs — the client's i18n pipeline doesn't
reach the main process and this screen never ships in a build.
did-finish-load's log shortens data: URLs to "dev fallback" so the
fallback load doesn't dump the encoded page into the log. Tests: 8
unit cases (devFallback.test.ts — page names URL + command, URL
escaped so it can't break out of markup, no scripts/src/link; watch:
onUp exactly-once an interval after the server answers, any response
(404 included) = up, keeps waiting while refused, quiet after stop
even for an in-flight probe) and a third desktop e2e case (reserve a
free loopback port, launch with AMPHI_DESKTOP_DEV_URL pointed at it,
assert "Dev server not running" is visible, then start a minimal HTTP
server mid-flight — a stub page, not the real client, since the case
proves the shell's retry — and assert its content appears).
launchShell grew an extraEnv param for that. Gates: desktop 56 → 64,
desktop e2e 3/3, browser e2e 8/8, typecheck PASS, lint PASS (the new
no-empty-pattern warning on the third test's `{}, testInfo`
destructure mirrors the file's pre-existing two). CONTEXT desktop row,
gate counts, and the dev:desktop comment updated.

## 2026-10-13 · SEC2: one consumer per producer (audit M3)

Second slice from the security audit (.scratch, local). The media
plane capped every per-peer resource except the one with no guard:
transports (1 per direction, duplicate-direction), producers (1 per
kind, kind-taken) — but consume() minted a fresh mediasoup Consumer
for every valid frame with zero per-producer dedupe. Any room
participant (guest, no account; the room link is the capability, and
the welcome snapshot hands every joiner the full producer list) could
replay `consume` frames with the same producerId at the rate limit's
pace (20 msgs/10 s ⇒ 2/s) and accumulate unbounded consumers — each
an INDEPENDENT forwarding copy with its own RTX buffer, so the bleed
was CPU and bandwidth, not just memory: 10 minutes of replay against
one 3 Mbps share ≈ 1,200 consumers ≈ 3.6 Gbps of duplicate fan-out
through one recv transport, and OUT bytes are exactly the counter
netHistory exists to explain (the provider-billing side). Cleanup
never fires while the peer stays (teardown is leave/producer-close
only; stopConsume is client-initiated). No ICE/DTLS needed either —
consume() only checks the transport entry exists and points the right
way. Follow-up verification during the deep-dive: the multi-transport
variant of the attack is already closed (transport cap), so consumers
were the only unbounded axis.

Fix in consume(): the kind-taken lesson applied to the recv side —
before minting (after canConsume, so invalid requests never churn a
live consumer), scan peer.consumers for an OPEN entry with a matching
producerId, delete + close it, mint the fresh one. Close-and-replace,
not reject: a legit re-subscribe (recv-transport rebuild on an ICE
restart) still ends up with a working consumer, the reply shape never
changes, and the old consumer's close is silent — the reply carries
its replacement. Legit traffic can't even reach the path: watchClient
already refuses a second consume for the same producerId client-side
("welcome snapshot plus live event racing"), and multiple tabs are
separate peers with separate consumer maps (the dedupe is per-peer by
construction). Post-fix bound: consumers per peer ≤ live producers
≤ 2 × (peers−1); the attack collapses to 2 create+close churns/s.
Types row gained the matching doc line (one consumer per producer —
the consume op enforces it). No protocol/wire change.

Tests: server/test/consume.test.ts (3 unit cases with faked
state/router/transport — the mechanics the wire can't show: replace
closes the old consumer and stores exactly one live entry; other
producers' consumers untouched; stale closed-but-not-deleted entries
skipped, not matched) and a wire-level case in mediaSignaling.test.ts
against the real worker: three replays of the same producerId each
answer a healthy consumed with a FRESH id, the audio subscription
still lands alongside, and a trailing rename proves no error frame
queued. Gates: server 121 → 125 (+4), browser e2e 8/8 (the live-tile
test pushes the real client through the dedupe path), typecheck +
lint PASS. CONTEXT server row + gate counts updated. Audit follow-ups
remaining: M2 (set-auth-token gating), L1–L5.

## 2026-10-13 · SEC3: set-auth-token hand-off gated to desktop origins (audit M2)

Third slice from the security audit (.scratch, local). Better Auth's
bearer plugin mirrors every fresh session cookie into a
`set-auth-token` response header — that hand-off is how the desktop
shell (a different origin, app://shell, where cookies can't follow)
obtains its bearer token. But the plugin emits it UNCONDITIONALLY
(verified in dist: its `after` hook fires on any response carrying a
non-deleted session cookie — sign-in, sign-up, token rotation), and a
same-origin browser page can read response headers too. The cookie is
httpOnly; `set-auth-token` is the one PLAINTEXT copy of the session
token, so a hypothetical XSS in the SPA could harvest it at sign-in
and exfiltrate a bearer credential that never touches a cookie jar.

Fix: the hand-off is scoped in the auth route family's forwarding
handler (routes/auth.ts), where better-auth's Response headers are
copied onto the Fastify reply — `set-auth-token` is skipped unless
`isTokenHandoffOrigin(request.headers.origin)`. The predicate lives
in origins.ts next to the allowlists it reads: hand-off = DESKTOP_
ALLOWED_ORIGINS (app://shell) + DEV_ALLOWED_ORIGINS (the dev Vite
origins — desktop in dev signs in from localhost:5173). Env extras
are deliberately NOT included: a second operator-run web origin is a
trusted COOKIE origin, and the hand-off is the desktop's, not a
property of trust. Origin is a browser-forbidden header, so a page
cannot forge its way in; no-Origin (curl-shaped) requests are stripped
too. Browsers are untouched by construction — same-origin sign-ins
keep the httpOnly cookie and never needed the header. Desktop flows
are untouched: every desktop request carries app://shell (or the dev
origin), so sign-in AND token rotations still arrive. No client,
protocol, or CORS change; the CORS expose-list keeps naming the
header (harmless — it only matters where the header survives).

Tests (bearerAuth.test.ts, +5): shell origin → token present; dev
Vite origin → present; instance's own origin with matching host (the
true same-origin XSS shape — better-auth 403s untrusted origins, so
the host header must match) → token stripped, set-cookie intact, 200;
no Origin → stripped, cookie intact; env-extra mirror origin on an
app built with the production wiring (createAuth + buildApp both
given the origin — buildTestApp doesn't thread extras into auth, so
the test constructs the app manually) → trusted 200 but stripped.
The suite's beforeAll sign-in gained `origin: app://shell` — without
it the setup itself now gets stripped. Gates: server 125 → 130 (+5),
browser e2e 8/8 (admin pane signs in through a real browser — the
cookie path through the gate), typecheck + lint PASS. CONTEXT server
row + gate counts updated. Audit follow-ups remaining: L1-L5.

## 2026-10-12 · copy: admin hand-off label "One-time password" → "Password"

Maintainer-directed one-liner: the account hand-off card in the admin
labeled the generated secret "One-time password", but users have no
way to change their password afterwards — the label implied a
first-sign-in rotation that can't happen. Label is now "Password";
the card body ("Hand these credentials over once — the password will
not be shown again.") still carries the once-only mechanics, so the
shown-once property stays communicated where it belongs. Only the
i18n value changed (`admin.oneTime.password` in en.json) — the key,
the `oneTimePassword` API field, and the OneTimePasswordCard
component keep their names (internal identifiers, not user copy);
login already said "Password", so the two screens now agree. No tests
asserted the old label; no gate counts moved.

## 2026-10-12 · volume slider: perceptual (dB-linear) gain curve

Maintainer-reported: a loud stream lowered "too much" lost precision
and hit mute almost immediately. Root cause was the classic linear
volume control — slider position mapped straight to
`video.volume`, but ears hear loudness in dB: the slider's top half
covered ~6 dB of perceptible change while everything below ~0.1 gain
(−20 dB) crammed into the last 10 % of travel, and `step={0.05}`
made each bottom notch a 6+ dB jump ending in 0 = mute. Fix:
`useTileAudio` now keeps the slider position (0–1) as its single
source of truth and derives element gain via the exported
`gainFromVolume()` — a dB-linear curve over `MAX_ATTENUATION_DB = 60`
(position 1 → unity, every 10 % of travel = 6 dB, position 0 → exact
0 so the mute-is-zero invariant survives untouched); ShareTile's
slider step dropped 0.05 → 0.01 (≈ 0.6 dB per notch). Unmute-restore
and autoplay-fallback semantics unchanged — they operate on
positions. Tests: ShareTile's two slider-0.5 assertions now expect
`gainFromVolume(0.5)` (−30 dB ≈ 0.0316); new useTileAudio.test.ts
pins the curve (endpoints exact, midpoint −30 dB, equal position
steps = equal dB everywhere). Gates: client 256 → 259 (+3),
typecheck + lint PASS (warnings pre-existing). CONTEXT gate counts
updated. No HISTORY-relevant server changes.

## 2026-10-12 · volume slider: w-20 → w-24

Maintainer ask, same session as the dB-curve slice: a little more
track for the now-perceptually-uniform slider — w-24 (96 px) buys
finer dB-per-pixel on the drag path. Only the class and its
fixed-width test assertion changed.

## 2026-10-12 · settings back arrow: whence-you-came, home fallback

Maintainer ask: the settings page's back arrow was a hard link to
"/" — from a room's settings detour it dumped you on the landing
page instead of the room you left. The arrow now runs history back
when there is app history to go back to (any in-app arrival:
`location.key !== "default"`), and keeps the link's own `to="/"`
fallback for deep links that open /settings as the first history
entry (fresh browser tab, the desktop shell). Copy: `settings.backHome`
("Home") renamed `settings.back` ("Back") — the label could no
longer promise home when it returns you to a room. Tests: label
assertion updated; +2 (back-to-room via two-entry history,
deep-link fallback to "/"). Gates: client 259 → 261, typecheck +
lint PASS (warnings pre-existing). AboutPage's back link is
unchanged — it goes to a fixed parent (Settings), which stays
correct.

## 2026-10-13 · SEC4: desktop bearer tokens in the safeStorage vault (audit L1)

Fourth slice from the security audit (.scratch, local) — first one
on the security-fixes worktree/branch. L1: the desktop client kept
instance bearer tokens in the app://shell localStorage
(amphi.authToken.<origin> envelopes) — the one plaintext copy of a
7-day session credential, sitting in the profile directory readable
by anything with the user's file access (and in backups). The
browser never stored tokens at all (capture only runs with an
instance chosen, i.e. desktop-only), so this was purely the shell's
problem.

Fix — the token moves behind the bridge into a main-process vault:
- shared/src/desktop.ts: DesktopBridge grows getAuthToken /
  storeAuthToken / clearAuthToken (the narrow documented interface
  stays narrow — the client still never learns Electron exists).
- desktop/src/tokenStore.ts (installTokenStore, the install*
  pattern with structural ipcMain/safeStorage shapes): tokens are
  sealed with Electron safeStorage (the OS keyring secret,
  libsecret on Linux) before touching disk — one JSON envelope
  under userData/auth-tokens.json, base64 safeStorage blobs.
  Degrades deliberately: keyring unavailable (headless, odd setups)
  → tokens live in memory for the session, NOTHING written to disk,
  one log line, re-sign-in on restart instead of plaintext at rest.
  Decrypt failure on load (keyring rotated, file copied between
  machines) drops that entry — a dead token reads as absent, never
  crashes boot. Storing "" clears; malformed channel input is
  ignored; every mutation logs.
- preload.cts: three invoke pass-throughs (amphi:get/store/clear-
  auth-token). main.ts wires the vault in app.whenReady before any
  window exists.
- client/src/instance.ts: readAuthToken/storeAuthToken/clearAuthToken
  become async and route through the bridge when present; browsers
  read "" and never store (unchanged behavior). apiFetch awaits the
  read before building headers and awaits the set-auth-token capture
  before returning; signOut awaits the clear. Legacy migration: one
  per session, triggered by first token access, hands pre-vault
  localStorage envelopes to the bridge and removes the plaintext —
  memoized per-bridge (a WeakMap; one real shell has exactly one
  bridge, so once per session in production, once per fresh fake in
  tests), best-effort (a bridge failure leaves the plaintext for the
  next launch instead of failing every fetch), and the raw
  localStorage scan is key-discovery only — the envelope itself
  goes through the storage layer both directions.
- fakeDesktopBridge: the token half is a real in-memory map (store
  then read behaves like the vault); instance.test.ts fakes go
  per-test (beforeEach) so token state can't leak between tests.

Tests: desktop/test/tokenStore.test.ts (6 — IPC round-trip with a
channel-capturing ipcMain fake + a deterministic cipher fake; sealed-
never-plaintext on disk (base64 blob, no raw token) AND restart
round-trip via a second install on the same tmpdir file; store-""
clears; tampered blob drops with the would-not-decrypt log; keyring
absent → session works, no file, memory-only logged; malformed
channel input ignored) and instance.test.ts (+3 net: round-trip per
instance, browser reads-empty-never-stores, legacy migration
[plaintext dies the moment the vault has it; later reads vault-only],
browser leaves legacy envelopes untouched). desktopAudio.test.ts's
inline bridge gained the three no-op methods (DesktopBridge grew).
Gates: client 256 → 259, desktop 64 → 70, server 130/130 untouched,
typecheck PASS, lint PASS (9 pre-existing warnings), browser e2e
8/8, desktop e2e 3/3 (the first-run test boots the real shell with
the new preload + vault wiring). CONTEXT client/desktop rows + gate
counts updated. Audit follow-ups remaining: L2-L5.

## 2026-10-13 · SEC5: picker confirms non-loopback http instances (audit L2)

Fifth slice from the security audit (.scratch, local), on the
security-fixes branch. L2: normalizeInstanceUrl happily accepts
http:// origins and the desktop CSP allows plain-http instances by
design (Jellyfin model — LAN plaintext is a feature). The problem
was never the capability; it was that nothing told the user what
that choice means: off-loopback http puts the 7-day bearer token on
the wire in cleartext, readable by anything between the shell and
the server. Acceptable when chosen knowingly on a trusted LAN;
dangerous when pointed at a public http domain.

Fix — make the choice knowing, once, where it's made:
- client/src/instance.ts: isInsecureInstanceOrigin(origin) — true
  iff http: AND hostname not loopback (localhost / 127.0.0.1 /
  [::1]; URL.hostname keeps the brackets, so the exemption matches
  exactly that spelling). Loopback never leaves the machine; junk
  input reads false (not ours to judge).
- client/src/pages/InstanceChooser.tsx: the add path gates on it —
  ConfirmDialog (the same native-dialog component as remove, but
  NOT danger-styled: this is a caution, not a destructive action)
  naming the origin and what travels cleartext; "Connect anyway"
  proceeds through the same probe → commit path ("commitAdd",
  extracted from onAdd so both gates share it), Cancel returns to
  the form with the value intact. i18n keys picker.insecure*.
- Scope decisions, deliberate: the gate fires at ADD time only.
  Saved rows never nag — that dialog IS the "chosen knowingly" the
  tradeoff requires, and per-connect nagging would punish the
  legit LAN setup the model exists for (pinned by a test). The
  http capability itself is untouched (pinned by the desktop e2e,
  which adds a plain-http instance end-to-end). Loopback http
  skips the dialog entirely (pinned).

Tests: instance.test.ts +2 (predicate: flags http off loopback incl
private LAN IPs; passes https / all three loopback spellings /
non-URLs) and InstancePicker.test.tsx +4 (confirm appears with NO
probe sent, cancel aborts clean; "Connect anyway" probes + commits
the http origin; loopback http connects with no dialog; saved http
row connects without nagging). Gates: client 259 → 265, typecheck
PASS, lint PASS (9 pre-existing), browser e2e 8/8, desktop e2e 3/3
(first-run test adds http://127.0.0.1 — loopback exempt, so it also
regression-proves the exemption in the real shell). Server and
desktop unit suites untouched (no server/desktop code changed).
CONTEXT picker row + gate counts updated. Audit follow-ups
remaining: L3 (needs maintainer decision), L4, L5.

## 2026-10-13 · SEC6: server-stamped identity — the visitor badge (audit L3)

Sixth slice from the security audit (.scratch, local), on the
security-fixes branch. L3: ws join was unauthenticated by design
(room id = capability), and PeerView was id + displayName only —
so any guest could join wearing the admin's exact name with equal
roster standing. A trust bug in a tool whose threat model is
"small trusted groups". Maintainer call (this slice's shape):
mark ANONYMOUS joins with a [visitor] tag instead of badging
accounts, and logged-in users cannot change their display name.
Net rule: a name is either server-guaranteed (no badge) or
honestly anonymous ([visitor]) — nothing in between. The visitor
pencil is unchanged; the 32-char wire limit (shared/names.ts,
both borders) already satisfies the "character limit" ask.

Wire (protocol v4, breaking — welcome.you became a full PeerView
so the client learns its server-STAMPED name):
- shared/protocol.ts: PeerView grows isVisitor (STAMPED BY THE
  SERVER — a client asserting it means nothing); JoinMessage grows
  optional token; welcome.you: PeerView (was bare PeerId); new
  ROOM_ERROR_CODE invalid-state ("well-formed message this peer's
  state forbids").
- shared/names.ts: accountWireName(name, username) — display name
  if wire-valid, else username, else null; the rule both ends share
  (client accountDisplayName now delegates).
- server rooms.ts: RoomPeer.isVisitor stamped at addPeer.
- server roomWs.ts: TWO roads to an account join — the desktop's
  bearer token in the join frame, OR the browser's session cookie
  on the ws upgrade itself (browsers ride cookies up the
  handshake; the desktop has no cookies and carries the token).
  Whichever resolves through auth.api.getSession (the resolver is
  a structural dep — roomWs never imports better-auth) wins the
  STAMP: displayName = accountWireName(user), isVisitor = false,
  whatever the client asked to be called. Unresolvable token (or
  cookie) degrades to a visitor join + log — a stale sign-in must
  not lock you out of a room you hold the id for. The handshake is
  now async (session resolution hits the DB): a joinInFlight guard
  rejects early frames (a client always waits for welcome), and a
  socket that died during resolution is not registered (no silent
  leaked peer). rename from an account join → error invalid-state
  + close, logged loudly (the UI never offers it; a spoofing
  client must not get a silent no-op).
- client: useRoomSocket awaits the vault token (browsers read ""
  → no token field on the join) and takes identity from
  welcome.you (yourName + isSelfVisitor — never its own idea);
  roster self row + peer rows and every tile chip render the
  (visitor) tag (VisitorTag component, room.live.visitorTag);
  ENDED/ERROR copy maps gain invalidState.

THE BUG THE E2E CAUGHT (worth keeping): useSessionUser returned a
fresh {username, name, role} object every render; the socket
effect's new `user` dep + setConnection in the effect body made a
render loop that closed each socket before it opened — only on
SIGNED-IN pages (null is a stable identity), so every unit test
with a mocked session and the raw-ws repro passed while the
browser e2e flapped. Fix at the source: the user projection is
now useMemo'd in useSessionUser. Effect deps that consume identity
must not be fed per-render objects.

Tests: server +6 wire tests (token join stamps the account name —
client-sent name ignored; account join announced unbadged while
the visitor sees it badged; upgrade-cookie join resolves (browser
road); stale token → visitor; account rename refused invalid-state
+ close 1008; second frame during join resolution rejected) +
existing fixtures updated for v4 shapes. Client: roomSocket token
frame + welcome.you plumbing, roster/tile badge rendering (self +
peers; exactly-two-tags assertion pins the badge-less account),
unit/fixtures across useRoomSocket/RoomStatus/ShareTiles/ShareTile.
Gates: server 130 → 136, client 265 → 267, desktop 70/70
untouched, typecheck PASS, lint PASS (9 pre-existing), browser e2e
8/8 (roster assertion strengthened: guest self row
"e2e-renamed (visitor) (you)", account "E2E Admin" badge-less in
the same panel), desktop e2e 3/3. CONTEXT server/client rows +
gate counts updated. Audit follow-ups remaining: L4, L5.

Review refactors folded into this slice (same commit):
- Server file split (462-line roomWs.ts → three): routes/wsJoin.ts
  (the handshake — Session/JoinIdentity types, identityHeadersFor,
  resolveJoinName, announceJoin; the flow reads top to bottom),
  routes/wsFrames.ts (post-join frames: createSlidingWindowLimiter,
  handleFrame, applyRename with the account-rename refusal), and
  roomWs.ts as the endpoint + connection state machine only.
  wire.ts gained POLICY_CLOSE_CODE + rejectConnection (one rejection
  shape, three callers).
- Session-resolution seam consolidated in server/src/session.ts
  (review): readSession (HTTP) AND createJoinIdentityResolver (ws
  join) — "session → user shape, or null" written exactly once;
  auth.ts is instance-construction only again.
- Client split: roomState.ts holds the pure frame→state transitions
  (connectionFromWelcome, applyPeerJoined/Left/Renamed, applyClosed,
  applyProducerEvent) with direct unit tests for edges the socket
  tests can't reach cleanly; useRoomSocket.ts keeps identity, socket
  lifecycle, and the stable surface (its handlers one-line into the
  transitions; a variadic isLive wrapper — the single-arg version
  silently dropped rename's second argument, caught by the suite).
- New unit tests: server/test/wsJoin.test.ts (the credential decision
  table incl. the no-wire-name branch: resolved identity, both names
  unfit, client-sent name stands but the join stays unbadged) and
  client/src/roomState.test.ts. Gates after refactors: server 143
  (+7), client 279 (+12), desktop 70, typecheck, lint, browser e2e
  8/8, desktop e2e 3/3.

### 2026-10-14 — SEC7: first-admin bootstrap race (audit L4)

Seventh slice from the security audit, `security-fixes` branch.

**Finding, corrected by investigation**: L4 claimed two concurrent
sign-ups on a fresh install could both pass `countUsers() > 0` and
both mint admins. Half true. The registration-gate race IS reachable
(both in-flight sign-ups count 0 before either insert — a racer can
mint one stray plain account during setup minutes). The double-admin
half is NOT reachable on this stack, and provably so: the
count→stamp→insert chain runs on one synchronous `node:sqlite`
connection and only interleaves at macrotask boundaries (hash
completions), where the count is already current. A regression test
fired two concurrent bootstraps at the OLD count-then-stamp — one
admin, three runs running.

**Fix anyway — structural over incidental**: the stamp became an
atomic claim (`user.create.after`): one statement —
`UPDATE user SET role='admin' WHERE id = me AND NOT EXISTS (SELECT 1
FROM user WHERE role='admin')`. The invariant stops depending on
event-loop scheduling and better-auth's internal await chain; it holds
under any driver, any refactor. Admin-created users can never claim
(an admin exists — that's who's creating them); sessions read role
fresh from the table, so nothing downstream sees a stale value.

**Residual, accepted + documented**: the stray plain account from the
gate race. Low privilege (rooms only), cleanup-able by the operator
via the admin API, and only mintable in the setup-minutes window by
someone who already knows the fresh instance's URL. Closing it fully
would mean owning better-auth's insert (a transaction around a
library we don't control) — not worth the coupling for this harm.

**Tests**: auth.test.ts +1 — fresh app, two concurrent first
sign-ups, exactly one admin (assertions deliberately loose on WHICH
signup wins: 200/403 split is scheduling noise; one-admin is the
invariant). Gates: server 143 → 144, typecheck, lint (9
pre-existing). No client/desktop/protocol change. CONTEXT server row
+ gate counts updated. Audit follow-ups remaining: L5.

### 2026-10-14 — SEC8: CI actions pinned to commit SHAs (audit L5)

Eighth and final actioned slice from the security audit,
`security-fixes` branch.

**Finding**: every `uses:` in both workflows (release.yml, docs.yml)
rode mutable major tags — checkout@v4, setup-node@v4,
pnpm/action-setup@v4, docker/login-action@v3, docker/build-push-action@v6,
upload-pages-artifact@v3, deploy-pages@v4. A tag is a pointer anyone
with write access to the upstream repo can repoint; CI runs with the
repo's secrets (Docker Hub token, release write), so a repointed tag
is a supply-chain takeover that shows up as no diff at all.

**Fix**: all 14 uses pinned to full commit SHAs, each with the
readable version in a trailing comment. SHAs resolved authoritatively
via `git ls-remote` against each upstream (not from memory or a
blog post): checkout v4.4.0, pnpm/action-setup v4.3.0 (annotated tag —
pinned to the dereferenced commit b906affc, not the tag object),
setup-node v4.4.0, upload-pages-artifact v3.0.1, deploy-pages v4.0.5,
login-action v3.7.0, build-push-action v6.19.2. Both files gained a
short header comment stating the policy: bump SHA and version comment
together. Both YAMLs parse (3 + 2 jobs); zero `@vN` uses remain.

**Deliberate non-addition**: no Dependabot config for the
github-actions ecosystem — it targets main and opens update PRs on a
private repo where the maintainer may not want the noise. Cheap to
add later (`.github/dependabot.yml`, ecosystem: github-actions);
noted in the audit tracker as the optional follow-up.

No code paths touched; suites unaffected (server 144, client 279,
desktop 70 from the last full run stand).

### 2026-10-15 · 0.1.3: security release (audit M1–M3, L1–L5)

security-fixes merged to main (f7fbac0, --no-ff; only HISTORY.md
and CONTEXT.md conflicted — both append/claim lines, resolved by
union + measured numbers; all code auto-merged). Gates on the
merged tree: server 144/144, client 284/284, desktop 70/70,
typecheck PASS, lint PASS, browser e2e 8/8, desktop e2e 3/3 —
browser e2e initially failed 5/8 because invoking playwright
directly skips the root test:e2e build step (client/dist was the
pre-merge build, protocol v3 vs v4 server); the proper
`pnpm test:e2e` rebuild passes 8/8. All seven package.jsons bumped
0.1.2 → 0.1.3; curated notes at .github/release-notes/v0.1.3.md
lead with the security story (keyring vault, honest room names,
http confirm, atomic admin claim, consumer dedupe, hand-off
scoping, CI pinning) and fold in the maintainer UX commits.
Annotated tag v0.1.3 pushed → release pipeline (checks → Docker
Hub :0.1.3 + :latest → AppImage + sha256 on the GitHub release).

## 2026-10-17 · SESSION1: room socket lifetime keyed to identity, not fetch state

Maintainer report: Alice shares, Bob (a visitor) watches; Bob switches
browser tabs and back — the room connection resets and rejoins
("disruptive, like the app refreshes"). Switching OS windows was fine.

Root cause (two pieces touching, neither written as "restart on
focus"): better-auth's client refetches the session on tab refocus
(`visibilitychange` → visible; `refetchOnWindowFocus` defaults true,
5 s rate limit) — and a VISITOR's refetch flips the session atom's
`isPending` true mid-flight (`isPending: current.data === null` —
fetch start, session-atom.mjs). useRoomSocket had `isPending` in its
effect deps, so the flip ran the cleanup → the live room socket was
closed; the flip back minted a fresh one. Windows-vs-tabs asymmetry
explained: better-auth's focus manager listens to `visibilitychange`
only, and on Linux/Wayland switching apps doesn't change document
visibility — switching tabs does. Signed-in users never hit it
(`isPending` stays false when data exists, and the `stableData` /
`isJsonEqual` guard preserves `data` identity — the a3b59c1 user
memo holds for them); visitors hit it on every refocus >5 s apart.
Proven in the repo's own harness before the fix: a throwaway repro
test replaying the atom's exact sequence (visitor joined → isPending
true → socket #1 closed → false → socket #2 joined). Fix deletes the
repro, folds the scenario in inverted.

Fix in `useRoomSocket`: the session gate LATCHES. `hasResolvedSession`
captures the first `!isPending` per mount (adjust-state-during-render,
React's sanctioned pattern; false→true exactly once), the socket
effect gates and deps on the latch instead of raw `isPending`, and
connection lifetime keys to identity alone — `user`/`joinName` stay
in deps, so a mid-room sign-in/sign-out in another tab still rejoins
under the right name (pinned by test). The mount-time wait (L3's
stale-name guard, "waits for the session to resolve") is unchanged.
The latch lives in useRoomSocket, NOT useSessionUser: Navbar/Landing
want honest pending; connection-lifetime policy belongs to the room
socket. Other refetch triggers (online/offline flap, cross-tab
broadcast) ride the same latch for free.

Tests: useRoomSocket +2 — "ignores session-refetch pending flips once
resolved (visitor)" (the bug, inverted) and "rejoins under the stamped
name when the identity changes mid-room" (guards against
over-latching). Gates: client 284 → 286, typecheck PASS, lint PASS
(9 pre-existing, count unchanged), browser e2e 8/8; server/desktop
untouched. Follow-up (SESSION2, same session): disable better-auth's
focus refetch entirely — it is pure network chatter now that the
socket no longer cares.

## 2026-10-17 · SESSION2: better-auth's session focus refetch disabled

Follow-up to SESSION1 (same maintainer session, separate slice — one
topic per change). With the room socket latched to identity, better-
auth's default-on focus refetch (`refetchOnWindowFocus` — a
visibilitychange listener that GETs /get-session every time the tab
refocuses, 5 s rate limit) no longer breaks anything; it remains pure
network chatter for every visitor refocus app-wide, and the original
bug report traced through it. auth.ts now hands createAuthClient
`sessionOptions: { refetchOnWindowFocus: false }` (a shared
SESSION_OPTIONS constant — both construction branches, browser
picker-state and desktop-instance). Freshness is already covered: the
mount-time fetch on every navigation, better-auth's own refetch on
auth mutations ($sessionSignal), and the cross-tab BroadcastChannel
it posts on sign-in/sign-out (that path is unaffected — broadcast is
a separate trigger from focus). Accepted trade, documented at the
constant: a navbar could show a stale signed-in state until the next
navigation if a session expires while its tab sits in the background
— rare with 7-day tokens, and nothing room-facing depends on it.

Tests: new auth.test.ts (2) pins the wiring per branch via a fresh
module evaluation with a capturing createAuthClient fake (the
channel-capturing pattern from tokenStore/navigationGuard) — the flag
is library-read config, so the honest unit surface is what we hand
better-auth; behavioral proof is better-auth's own session-refresh
manager reading options.sessionOptions at construction. Gates:
client 286 → 288, typecheck PASS, lint PASS (9 pre-existing),
browser e2e 8/8 (admin pane signs in through a real browser — the
cookie/mutation paths, unaffected); server/desktop untouched.

### 2026-10-17 · 0.1.4: tab-refocus connection reset fixed

Two-slice release on main (d6171ca SESSION1 + ddb43d0 SESSION2,
reviewed and committed together): the visitor tab-refocus room
reset (see the SESSION1/SESSION2 entries above for the full root
cause). All seven package.jsons bumped 0.1.3 → 0.1.4 together
(root, server, client, desktop, shared, docs, e2e — vendored
relay-audio keeps its own); curated notes at
.github/release-notes/v0.1.4.md lead with the fix, note the
session-refetch tradeoff, and flag server as no-update (client-only
release, protocol unchanged). Gates on the release tree: server
144/144, client 288/288, desktop 70/70, typecheck PASS, lint PASS
(9 pre-existing), browser e2e 8/8, desktop e2e 3/3. Annotated tag
v0.1.4 pushed → release pipeline (checks → Docker Hub
rhianmoraes/amphitheater:0.1.4 + :latest → AppImage + sha256 on
the GitHub release).

## 2026-10-18 · ROOM1: room identity + TTL persist across restarts

Task 11's first slice (plan: `.scratch/ROOM-PERSISTENCE.md`, maintainer-
sanctioned scope change — deploys must stop killing rooms). What
persists is deliberately tiny: a `room` row (id, created_at, ttl_ms,
expires_at, occupied) in the **app db** via a new Drizzle migration.
Peers/rosters are NOT persisted (clients rejoin and re-announce;
names are server-stamped or localStorage) and media state CANNOT be
(mediasoup objects are processes) — both rebuild. The reconnect
machinery that makes restarts seamless for connected clients is ROOM2+
(protocol v5, grace/resume, client retry loop); this slice is
invisible to clients: after a restart the room id still resolves and
the 60-min TTL story holds.

Registry mechanics (`server/src/rooms.ts`): write-through mirror on
create / first-peer / empties / reap through an injectable
`RoomStore` (`server/src/db/roomStore.ts` — best-effort by design:
write failures report loudly, never throw; the in-memory registry
stays the source of truth while running). Restore at construction
from `initialRooms: store.list()`: rows occupied-at-shutdown re-arm
with a FRESH TTL window (occupied rooms' expiresAt is stale by
definition — a naive restore would reap the room the deploy was
supposed to spare); empty rows adopt with their stored expiry (a
restart never extends an empty room's life); expired-or-malformed
rows drop. Restored rooms don't fire onCreate — netHistory's boot
orphan sweep (`recoverOrphanedSessions`) now skips rooms the registry
still knows, so a restored room's metrics session row continues
instead of being grave-stamped at the last sample.

Plan correction recorded: the plan's `last_peer_left_at` nullable
column was ambiguous (a fresh never-joined room is also null → every
restart would grant it a fresh window = infinite life across restart
loops). The implemented `occupied` boolean says exactly what restore
needs: true at boot = occupied at shutdown; fresh rooms are honestly
false from creation.

Tests: server 144 → 161 — registry write-through lifecycle + restore
cases (re-arm, adopt-unchanged, drop expired/malformed, onRestore
report, adopt-past-maxRooms, re-armed rooms reap on the fresh clock)
in `test/rooms.test.ts`; real-`:memory:`-db store contract incl.
best-effort writes and boot-honest `list()` in `test/roomStore.test.ts`;
netHistory restored-room orphan-skip in `test/netHistory.test.ts`;
two-apps-over-one-file-db restart story (room survives graceful
restart; TTL-expired-while-down stays dead) in
`test/roomPersistence.test.ts`. Gates: typecheck PASS, lint PASS
(9 pre-existing, unchanged), browser e2e 8/8 (every boot runs the new
migration + write-through paths); client/desktop untouched.

Review follow-up (same session, pre-commit): maintainer found
createRegistry too big — decomposed into module-level `mintHexId` /
`roomFromRow` and registry-local `mirror()` (the write-through) and
`restorePersisted()` (the triage); strategy-pattern considered and
declined (three named branches is already the simplest true
expression). Behavior identical; restore now reads one boot instant
instead of a now() per row. Gates re-run: 161/161, typecheck, lint,
e2e 8/8. **Maintainer direction: the persistence release is 0.2.0**
(protocol v5 lands with it — ROOM2+); recorded here and in the plan.

## 2026-10-18 · ROOM2: protocol v5 — the wire learns about survival

Task 11's second slice: `PROTOCOL_VERSION` 4 → 5. Types, parsers,
constants — nothing behavioral yet (no endpoint sends a ping, no
client reconnects; ROOM3/ROOM4 switch those on). The bump IS the
slice: v4 clients meeting a v5 server get the clean upgrade error,
and the v4 PeerView (no `connected`) intentionally no longer parses.

- `shared/src/protocol.ts`: PeerView gains `connected: boolean`
  (false only during the server's grace window — never in
  peer-joined/welcome, which describe attached sockets; wsJoin's
  peerView stamps true, the one production construction site). New
  client frames `join.resumeToken?` (same presence rule as `token`:
  absent fine, present-but-not-string malformed) and `ping`; new
  server frames `welcome.resumeToken?` (absent = resuming
  unavailable, deliberately tolerant on the wire), `peer-disconnected`
  / `peer-reconnected` (grace-window presence flips), `pong`. Timing
  constants — one truth, both ends test against:
  PING_INTERVAL_MS 10 s, PONG_TIMEOUT_MS 15 s, SERVER_GRACE_MS 75 s,
  CLIENT_GIVE_UP_MS 60 s, with the deliberate asymmetry documented at
  the source: grace outlives give-up so a client still inside its own
  retry window always reclaims its peer.
- Ripple: every PeerView literal in tests gained `connected: true`
  (13 deep-equal fixtures across ws/roomSocket/roomState/
  useRoomSocket/RoomStatus); roomState's join fixture now pins v5.

Tests: server 161 → 166 (`test/protocolFrames.test.ts` pins the
client-frame parser edge cases — bare ping, unknown-field tolerance,
resumeToken round-trip/omission/non-string rejection); client 288 →
289 (roomSocket's parseServerMessage describe covers the v5 frames,
the welcome-with-token round-trip, and v5 strictness: a v4 PeerView
parses to null). Gates: typecheck PASS, lint PASS (9 pre-existing),
desktop 70/70, browser e2e 8/8 — after rebuilding shared+server+
client dists (the e2e webServer boots the BUILT server; a stale
client dist sent a v4 join and ate a protocol-mismatch, which is the
skew guard working exactly as designed). CONTEXT status line +
server section updated.

## 2026-10-18 · ROOM3: the server learns to wait — grace, resume, heartbeat

Task 11's third slice: a dropped socket no longer ends a peer, and a
shutting-down server says so. Client behavior is unchanged (ROOM4);
the machinery is server-side and wire-observable.

- `rooms.ts`: `RoomPeer.socket` is nullable; `resumeToken` (16 random
  bytes hex) minted at join and ROTATED on every re-attach — one
  re-attach per token; `disconnectedAt` stamps the grace anchor.
  New registry ops: `markDisconnected` (only detaches if the peer's
  CURRENT socket is the one that closed — the swap-race guard: a
  resume that re-attached a new socket must not be nulled by the old
  socket's late close event), `findResumable` (token match on a
  DETACHED peer of THAT room; an attached peer's token never resumes
  — duplicates/leaks get fresh joins), `reattach`, `getPeer`. A
  detached peer still counts as occupancy: the reaper never takes
  the room, and the seat freezes the TTL re-arm until grace expiry's
  removePeer runs it — pinned by unit test.
- `roomWs.ts`: close → `markDisconnected` + `peer-disconnected`
  fan-out + a grace timer whose expiry RE-CHECKS state (resumed →
  no-op; gone with the room → no-op; still detached → the old full
  teardown: media.removePeer + announceTeardown + peer-left).
  Heartbeat watchdog: any inbound frame stamps liveness; a joined
  peer silent past PONG_TIMEOUT_MS is terminated — half-open links
  get the same grace path as clean closes. Pre-join sockets stay the
  join timer's problem. `closeAllRoomSockets` (shutdown sweep:
  error `server-restarting`, close 4001) is registered as a
  `preClose` hook BEFORE the websocket plugin's own preClose, which
  would otherwise drain sockets with a generic 1000 — hook order is
  registration order. `index.ts` catches SIGTERM/SIGINT → app.close()
  so the sweep actually runs under docker stop (default SIGTERM
  handling kills instantly, frames never sent); a second signal
  hard-exits.
- `wsJoin.ts`: the resume road — a join with a token matching a
  detached seat re-attaches it: same peerId/name/badge, NEW token in
  the welcome, `peer-reconnected` fan-out (never peer-joined).
  Credentials/display name on the frame are ignored: a resume is a
  re-attach, not a new identity negotiation. Unknown/stale/attached
  tokens fall through to the fresh join. `welcome` now carries
  `resumeToken` on BOTH roads; the peers snapshot states
  `connected` per current roster truth (grace seats render false).
- `wsFrames.ts`: `ping` is a valid post-join frame (rate-counted like
  every frame) answered with `pong`.
- `wire.ts`: `sendFrame` tolerates null sockets (grace seats are in
  the roster with nothing to deliver to); `RESTART_CLOSE_CODE 4001`.
- Shared: `RoomErrorCode` gains `server-restarting`; client maps +
  en.json follow (ended-banner copy: "The server restarted — reload
  to rejoin. The room lives on." — honest copy until ROOM4 replaces
  the ended state with auto-reconnect).
- Semantics ripples in tests: ws.test's close tests assert the
  two-phase arc (peer-disconnected now, peer-left at expiry;
  peerCount holds the seat through grace); mediaSignaling shrinks
  grace so the sharer-left teardown still lands in-test; e2e's
  roster-shrink assertion inverted to seat-held (the browser-side
  survival flow is ROOM4's story).

Tests: server 166 → 180 — five registry units (detach/swap-race,
resumable lookup, rotation-once, occupancy-vs-reaper) + nine ws
integration tests (token handed out, resume into own seat incl.
name-ignoring + rotation + newcomer sees connected:true, in-grace
snapshot false, unknown-token fresh join, attached-token refusal,
ping→pong, silent-peer termination, pinging-peer survival across
watchdog sweeps, shutdown 4001 + server-restarting). Gates: typecheck
PASS, lint PASS (9 pre-existing), client 289, desktop 70, browser
e2e 8/8, desktop e2e 3/3. Two test-authoring lessons worth keeping:
the heartbeat witness must itself ping (a silent witness is
terminated by the same watchdog it's watching — healthy v5 clients
ping), and `nextFrameOf` filters the witness's own pongs. CONTEXT
status + Room concept updated.

## 2026-10-18 · ROOM4+ROOM5+ROOM4b: the client fights for its seat

Task 11's fourth slice (ROOM5's presence icons folded in, as the plan
blessed): a dropped connection is now an outage the client works, not
a page it surrenders. Server untouched except one parser list.

- `roomState.ts`: the joined view became a shared `JoinedView`
  snapshot, and `applyClosed` freezes it under a new `reconnecting`
  phase (mid-handshake drops reconnect with `joined: null`) — a close
  is no longer an obituary. `applyGaveUp` manufactures the one
  client-made ended verdict (`reconnect-timeout`); `applyPeerDisconnected`
  /`applyPeerReconnected` toggle `connected` on roster rows; `currentYou`
  holds the seat id through a blip so the watcher (and its consumers,
  alive server-side through grace) never blink out.
- `roomSocket.ts`: `connectToRoom` gains opts — `resumeToken` rides
  the join frame, injectable heartbeat (ping every PING_INTERVAL_MS
  once welcomed — never before: pre-join pings are invalid-state;
  ANY inbound frame stamps liveness; silence past PONG_TIMEOUT_MS
  fires `onUnresponsive` and closes — the loop is told BEFORE the
  close because a half-open socket's own close event can lag by
  TCP-timeout minutes) — plus dispatch for peer-disconnected/
  peer-reconnected/pong. `openRoomSession` is the retry loop: one
  attempt at a time under a generation counter (a superseded
  attempt's late close is inert), backoff 1 s → 2 s → 4 s → 8 s cap,
  CLIENT_GIVE_UP_MS (60 s, inside the server's 75 s grace — a client
  still trying always reclaims) from the FIRST drop, token from the
  latest welcome (rotated server-side per resume, memory-only here —
  a reload mints a fresh identity anyway). `server-restarting` is a
  head start, not a verdict: instant onReconnecting, no onRejected.
  Fatal verdicts stop the loop — reconnecting can't fix "room gone".
- `useRoomSocket.ts`: the loop lives inside the identity-keyed
  effect — the v0.1.4 session latch is untouched (deps gain a retry
  epoch only). Surfaces `reconnect: { secondsLeft }` (1 s ticker off
  the loop's deadline) and `retry()` (epoch bump → session remount,
  the manual second chance after give-up).
- `RoomLive.tsx`: `you` now reads `currentYou` — the share and the
  watched tiles ride out blips (server-side producers/consumers never
  died); only terminal ends stop the capture. The plan's shareClient
  re-publish path proved moot once ROOM3 kept transports through
  grace: there is nothing to re-publish.
- `RoomStatus.tsx`: reconnecting branch — amber banner (role=status,
  countdown, i18n) over the frozen room (dimmed, pointer-events-none)
  or over the connecting pulse when nothing froze; give-up copy
  carries a Try again button (verdict ends stay final). ROOM5 icons:
  Roster rows and ShareTile chips get WifiOff for grace-window peers
  (amber, aria-labelled; the self row never — own outages are the
  banner's story).
- Shared fix caught by the new tests: `ROOM_ERROR_CODES` (the error
  parser's acceptance list) never gained `server-restarting` in
  ROOM2 — clients silently DROPPED the sweep's goodbye frame; the
  type carried the code but the runtime list didn't. The controller
  test asserting "head start, not a verdict" is what exposed it.

ROOM4b (close-code honesty) — folded in after a maintainer test
session flagged the semantics: grace ghosts for deliberate leaves
("left and rejoined, old user still shows") and offline signals
that never fired. The close code is the one honest intent signal
the wire carries: browsers emit 1000/1001 ONLY for page-chosen
closes, so the server's close handler branches — 1000/1001 = a
deliberate leave, full teardown NOW (stale-close guarded), no ghost
row for a seat that chose to go; everything else (1006 transport
death, 1005 bare node-ws closes = unknown intent conservatively
waits, the watchdog's terminate, the sweep's 4001, the client's new
CLIENT_RETRY_CLOSE_CODE 4002) = a broken or rotating link → grace.
The client tags its recovery closes 4002 so its own watchdog
rotations never read as leaves.

Second round, same report: REAL window closes still ghosted —
because Chrome destroys the renderer without flushing ANY ws close
frame, so neither the browser's own 1001 nor our pagehide close(1000)
reaches the wire (Playwright's context.close() is politer than a
human clicking X, which is why e2e passed while manual tests
ghosted). The robust channel is the one built for page death:
`POST /api/rooms/:id/leave` — a keepalive fetch (the ONE send the
browser guarantees to flush during teardown) carrying the seat's
current resume token, fired from `pagehide` (!persisted — bfcache is
not a leave) via the session's `leave()`. The token is the authority
(128-bit per-join secret — no session, no cookie, no origin dance);
uniform 204 for every miss so a wrong token learns nothing. The
body parses via `parseLeaveReceipt` in shared/protocol.ts (review
round: wire shapes don't live in route handlers) — the join frame's
presence rule, absent-or-malformed is a miss, never a 500. The
cascade (`removePeerAndAnnounce`, now exported) is shared by grace
expiry, the deliberate-close branch, and the receipt route. App-side
`close()` also became 1000-by-definition (a close from the app is
always deliberate: unmount, leave, session teardown). Test-harness
find along the way: useRoomSocket.test.tsx never registered RTL
auto-cleanup (vitest without globals) — every test's hook leaked its
pagehide listener into the next, and the beacon fired N times for
one dispatch; `afterEach(cleanup)` is the fix. Heartbeat tuned to match the complaint that detection took
too long: PING_INTERVAL_MS 10 s → 5 s, PONG_TIMEOUT_MS 15 s → 8 s
(worst-case detection one interval + timeout ≈ 13 s; 2 frames/10 s
still « the 20/10 s limiter budget). Two diagnostics recorded for
future sessions: DevTools "Offline" (and same-host loopback)
frequently does NOT cut established WebSockets — the machinery
correctly reported nothing because nothing died (verify with a
killed server process or a Playwright setOffline probe); and node
ws's bare close() sends NO code (server sees 1005), where browsers
always send 1000/1001 — test helpers now close(1000) explicitly
and `severed()` (terminate) is the honest drop simulation.

Tests: client 289 → 321 — roomState (freeze/give-up/currentYou/peer
toggles, supersede idempotence), roomSocket (heartbeat: pings on
interval/never pre-join, watchdog closes + tells first + CLOSES WITH
4002, pongs reset; loop: token carry, backoff table, welcome resets
outage, give-up fires once then stays dead, server-restarting vs
fatal verdicts, close() cancels, stale closes inert, leave()
beacons the rotation-latest token + closes 1000), useRoomSocket
(freeze with countdown, mid-handshake null, wire toggles, give-up
via fake timers, manual retry remounts, pagehide beacons + ends the
session / bfcache keeps it), RoomStatus (banner over frozen room, banner over
pulse, give-up retry button, verdicts stay final, roster icon),
ShareTile (grace chip). Server 180 → 189 (close-code honesty: clean
1000 leaves now, 1001 Going Away leaves now, 4002 opens grace,
rejoin-after-leave shows one row; leave receipts tear the seat down
at once, and miss silently — wrong token, unknown room, no body). Gates: typecheck PASS, lint PASS
(9 pre-existing), desktop 70, browser e2e 8/8 (the room e2e's
parting assertion restored to count → 1 — close-code honesty proven
against a real browser), desktop e2e 3/3. CONTEXT status + Data/
realtime note; plan doc updated.

### ROOM6 — the deploy story proven end to end, and the last two survival gaps closed (task 11)

The e2e-and-docs slice grew teeth: writing an honest restart e2e
found two real bugs the unit suites couldn't see, both in the
fresh-join path only a true restart exercises (a blip never hits
either — resume keeps the peer id, grace keeps the plumbing).

- `shareClient.ts`: `startScreenShare`'s post-capture pipeline
  extracted into `publishTracks` and reused by a new `republish` on
  `ScreenShare` — a restart is a fresh join (new peer id, new
  transports server-side; tokens are memory-only by design), and the
  streamer's still-live capture track outlives the process that
  died. Old producers retire best-effort first (their stop-produce
  frames may land on the new server, where unknown ids are an
  idempotent no-op). TWO mediasoup-client facts found the hard way:
  (1) `Producer.close()` STOPS its track by default — the first
  republish retired the old producers and then failed with
  InvalidStateError: track ended; every produce now passes
  `stopTracks: false` (the share owns its tracks, not the
  producers). (2) The failure path closes the partially-built
  transport before rethrowing, like the original inline flow.
- `useScreenShare.ts`: `republish()` exposed (serialized via a tail
  promise — a double restart queues; a failure stops the capture and
  lands `failed`, never a ghost preview). `RoomLive.tsx`: an effect
  compares the seat id the share was published under with the
  current `you` — a change while sharing fires the republish; a blip
  never lands here (resume keeps the id).
- `useWatchedShares.ts`: the watcher's recv plumbing (device +
  transport) is server-identity-bound, but the you-change branch
  only unwound watch entries — consuming on the stale transport id
  answered unknown-transport and the returning tile never appeared.
  An identity change now resets the watcher (`close()` clears the
  caches; the watch loop re-arms from the producers snapshot). This
  was the design intent all along (RoomLive's comment said so); the
  restart e2e is what proved the implementation never matched it.
- `e2e/test/roomRestart.test.ts`: the suite's webServer can't be
  killed from inside a test, so this file owns its instance — port
  4320, its own mktemp DB shared by BOTH boots, SIGTERM like a
  docker stop, fresh process, same database. Asserts the whole
  motivation line: both sides show the banner during downtime, both
  people are back in the SAME room link after (ROOM1's persistence
  adopted by a live rejoin), and the stream returns on its own —
  re-published under the new identity, re-watched after the plumbing
  reset. Rig lessons recorded: init scripts ride page LOADS and the
  post-login flow is SPA routing (inject the synthetic capture before
  any goto); a leaked server on the port answers health for a dead
  child (fail fast on exitCode, always stopServer in finally — one
  leak poisoned three debug runs); the admin.json storageState
  applies to manual newContext() calls on any port (empty it
  explicitly for the instance's own admin).
- `e2e/test/room.test.ts`: offline-blip e2e via Playwright's
  `setOffline` (the honest rig; DevTools' toggle spares same-host
  sockets) — the guest banners, the admin's roster marks the seat
  (heartbeat: ≤8 s silence), and the SAME seat resumes when the link
  returns. The roster marker is an img alt, not text —
  `getByRole("img", { name: "Connection lost" })`.
- Docs de-"ephemeral"ed where the old claims turned false:
  overview's "restart gives you a clean slate" (rooms table now),
  docker's "rooms are in-memory by design; viewers just rejoin"
  (links survive redeploys, shares pick back up), usage's
  "connection lost, reload to rejoin" (the app reconnects on its
  own; leaving is instant and clean), index/what-is cards touched
  where they said restarts kill rooms — while keeping the honest
  ephemeral truth: empty rooms still get reaped, nothing is stored,
  nothing plays back.

Review round: the two share/connection effects left in RoomLive
moved into a dedicated `useShareSurvival` hook (the useRoomRenameSync
pattern — RoomLive stays a composition root), which also made the
logic unit-testable for the first time.
Tests: client 321 → 329 (republish mechanics: same stream re-published
under a new wire, old identity retired, stop tears down the live one,
failure stops the capture and rejects; useScreenShare republish
rides/fails/no-ops; watcher identity reset; useShareSurvival —
terminal end stops, blip keeps, fresh identity re-publishes, resume
never does, a stopped share forgets its seat). Browser e2e 8 → 10
(restart, offline blip). Gates: typecheck PASS, lint PASS (9
pre-existing), server 189, desktop 70, desktop e2e 3/3, docs build
PASS. CONTEXT status + plan doc updated. Privacy scrub: 0. Target
release: 0.2.0.

## 2026-10-18 · BUGFIX: a stopped share frees the server's send transport

User report: share → stop → share again answered "Already sharing —
stop the current share first." forever; only a page reload cleared
it (a reload is a new peer id, i.e. fresh media state — the tell
that the stuck state was server-side).

Root cause: `stopProduce` removed the peer's producers but left the
send WebRtcTransport registered in `peer.transports` — and nothing
else frees it while the peer stays connected (the protocol has no
close-transport frame; only `removePeer`/`closeRoom` close
transports). The next share's `create-transport {direction:"send"}`
tripped the `duplicate-direction` guard → `error already-shared`,
and "Try again" looped on the same stale bookkeeping. The client
was innocent: its `stop()` sends `stop-produce` per producer and
closes its local transport.

Fix (`server/src/media/produce.ts`): when the last producer stops,
close and drop the peer's send-direction transport. Only producers
ride a send transport, so producers-empty means the share is over;
recv transports never carry producers, so the viewer path is
untouched. The `duplicate-direction` guard stays meaningful for
genuine live double-shares and partial stops (one kind stopped, the
other still live).

Tests (+2 in `mediaSignaling.test.ts`, real worker): a fully
stopped share can start again (fresh transport id — the exact
repro; verified it times out on the pre-fix code), and a partial
stop still answers `already-shared`. Resume/republish unaffected by
construction: resume keeps producers (never producers-empty) and
republish runs under a fresh peer id.

Gates: server 189 → 191, typecheck PASS, lint PASS (pre-existing
warnings only). Known follow-up (NOT fixed here, maintainer's
call): a mid-pipeline produce failure (e.g. ortc rejects track two
after track one produced) never sends stop-produce for the
producers that did land — same stuck symptom via a rarer path; the
client's failure teardown would need to retire them.

## 2026-10-18 · BUGFIX follow-up: failed media pipelines can't strand state

The promised follow-up to the stopped-share fix, closing the rest of
the "already-shared until reload" class from the failure side — one
topic, three strands: a failed start must leave nothing behind and
must be retryable.

- **shareClient (`produceOver`)**: a produce failure mid-pipeline
  (video landed, audio refused) used to close only the LOCAL
  transport — the landed producer stayed server-side, so the next
  share answered already-shared forever. The failure path now
  retires what landed (`stop-produce` + producer close), which the
  previous slice's last-produce-frees-the-transport rule turns into
  a fully clean slate.
- **server `media/transport.ts`**: a pipeline that dies BEFORE its
  first produce can never say stop — no producer exists to stop, and
  the protocol has no close-transport frame. `createTransport` now
  REPLACES an unoccupied transport of the direction (send with zero
  producers, recv with zero consumers) instead of refusing it; an
  occupied one still answers `duplicate-direction` → already-shared,
  so the live double-share guard stands. This is also what makes a
  retried watch recoverable server-side.
- **watchClient**: a rejected `devicePromise`/`transportPromise` was
  cached for the connection's life — one failed setup (transient
  media-failed, a rate-limit window) and every future watch died
  until reload. Both caches now reset on rejection; the next watch
  rebuilds (the server replaces the empty transport the dead attempt
  left). The `currentRecv` side-chain learned a rejection handler —
  it used to spawn an unhandled rejection on every failed setup.

Tests: client +2 (produce failure retires landed producers, watcher
setup is retryable — both verified failing on pre-fix code), server
+3 (abandoned send replaced, abandoned recv replaced, occupied recv
still refuses; the old "second send transport" guard test now shares
first so it pins the OCCUPIED case). All four new/reworked
regression tests red on the old code, green on the new. Gates:
server 191 → 194, client 329 → 331, typecheck PASS, lint PASS
(pre-existing only).

Known residue (reported, unfixed): useScreenShare's stale-attempt
catch path still calls setShare on a CANCELLED attempt's rejection
(the then-path no-ops correctly) — reachable via cancel-during-
picker plus a late settle, it can stomp the next attempt's state.
Candidate for its own two-line slice.

### 0.2.0 released — the deploy story: rooms and streams survive restarts

All seven package.jsons bumped 0.1.4 → 0.2.0 together (root,
server, client, desktop, shared, docs, e2e — the vendored
relay-audio package keeps its own version); curated notes at
`.github/release-notes/v0.2.0.md`; annotated tag `v0.2.0` on the
release commit. The release carries the whole Task 11 ROOM series,
merged to main after review — ROOM1 `2f4460e` (room identity + TTL
persisted to SQLite; deploys stop killing rooms), ROOM2 `5d63d3e`
(protocol v5 — the wire learns about survival; desktop + server
must update together, old desktop is refused at the handshake),
ROOM3 `3867779` (server grace + resume + heartbeat — a drop is not
a leave), ROOM4/5/4b `7b76ad6` (client reconnect + survival: retry
loop with resume tokens and a 60 s countdown inside the server's
75 s grace, frozen-room banner, presence icons; close-code honesty
— 1000/1001 leave at once via the leave-receipt beacon, no grace
ghosts; heartbeat 5 s/8 s), ROOM6 `227b70a` (restart e2e +
offline-blip e2e, share re-publish under a fresh identity with
stopTracks:false, watcher plumbing reset, docs de-"ephemeral"ed) —
plus the maintainer's post-merge share-pipeline fixes on main:
`5525985` (a stopped share frees the send transport — the
already-shared-until-reload loop) and `d95f2fa` (failed pipelines
can't strand state or poison retries: produce failures retire what
landed, unoccupied transports are replaced not refused, watcher
setup is retryable). Gates measured on the release tree before
tagging: server 194/194, client 331/331, desktop 70/70, typecheck
PASS, lint PASS (9 pre-existing), browser e2e 10/10 (now including
the restart and offline-blip rigs), desktop e2e 3/3, docs build
PASS. CONTEXT version history + Task 11 closure updated with this
slice.

## 2026-10-18 · UX: per-tile stream stats + set-once pickers disabled, not hidden

Two maintainer asks, one client slice, no protocol/server changes.

**Tile stats.** Every watched tile gains a stream-stats toggle (the
Activity icon in the tile's control row; present whenever the share
can produce stats). Open → a top-right overlay panel polls once a
second and shows, per kind (video first, audio below when the sharer
sends screen audio): resolution, FPS, bitrate, jitter, packet loss,
codec — everything the browser's inbound-rtp report offers for free,
nothing it doesn't. Wiring: `watchClient`'s `ConsumerLike` gains
`getStats(): Promise<RTCStatsReport>` (the real mediasoup Consumer
already had it; fakes follow), `emit()` now attaches a `readStats()`
closure to each share — consumers captured at emit time, so a
re-consume swap (fresh emit) can never report a dead consumer's
successor. Parsing/diffing is pure in `media/streamStats.ts`
(`buildShareStatsView(previous, reports) → {view, next}`): bitrate is
bytes-diffed across polls (first poll honestly shows "—"), jitter
seconds→ms, loss = lost ÷ expected, malformed/missing fields degrade
to nulls and render as "—". `useTileStats` owns open state + the
1 s poll; the accumulator lives inside the effect so a rebuilt
readStats identity starts diffing from scratch instead of mixing
consumers. A rejected mid-poll read (consumer closing) keeps the
last good numbers — that tile is leaving anyway. Panel values are
formatted in the component (units are symbols, not prose); labels
via i18n (`room.live.watch.stats.*`).

**Pickers disabled, not hidden.** Quality and App-audio popovers now
render in every share phase; they sit `disabled` (dimmed,
pointer-dead) while a share is live or starting instead of
vanishing. The header keeps its shape, the current picks stay
visible, and the disable tells the truth: the choices are set-once,
mid-share they'd lie. `Popover` passes `disabled` through to its
trigger and styles it (`disabled:pointer-events-none
disabled:opacity-40`); `RoomHeader` computes `canPick` from
idle/failed.

Tests: client 331 → 340. New: `streamStats.test` (parse both kinds,
bitrate diff incl. reset/stall → unknown, sparse report → nulls,
sub-decimal rounding), watchClient (share exposes both kinds'
consumer stats), ShareTile (no button without a source; open →
resolution/FPS/codec render, "—" bitrate until the second poll's
diff, toggle closes), Popover (disabled trigger never opens).
Reworked: RoomStatus's mid-share assertions flipped from "gone" to
"disabled", plus the idle-side enabled guard. Gates: client 340/340,
typecheck PASS, lint PASS (same 9 pre-existing warnings).

## 2026-10-18 · STATS2: declared fps target on the wire + TileStatsPanel

Follow-up to the tile-stats slice, maintainer asks: show the TARGET
fps (not just the measured one), and get the formatting helpers out
of ShareTile.

**Why a protocol change:** the target isn't in RTP stats — it's the
sharer's profile ideal, known only at produce time. So it travels as
metadata: `ProduceMessage` and `ProducerView`/`NewProducerMessage`
gain an OPTIONAL `targetFps` (validated absent-or-positive-finite;
parsers reconstruct known fields only, so old peers just don't see
it — additive, NO protocol version bump). Sharer:
`shareClient`'s video produce frame carries
`profile.capture.frameRate.ideal`. Server: `MediaPeer.producers`
stores `PeerProducer { producer, targetFps? }` (produce op thread +
welcome snapshot `listProducers` + new-producer fan-out). Viewer:
watcher entries carry it; `WatchedShare.targetFps` reaches the tile.

**Panel:** FPS cell renders "29.8 / 30" — current over target, the
target dimmed; "—" alone when the share declared nothing (audio
sections never carry the row's target; resolution/fps rows are
video-only). And all stats formatting/section markup moved out of
ShareTile into `TileStatsPanel.tsx`: public surface is ONE component
(`{ view, targetFps? }`); internals are per-kind row builders
(`videoRows`/`audioRows` + shared `commonRows`) feeding a dumb
section renderer — ShareTile keeps only the toggle + hook.

Tests: client 340 → 347 (TileStatsPanel direct: formatting, target
dimming, sparse "—" degradation; ShareTile forwards targetFps;
watcher carries it; shareClient declares it on video produces only;
parser pins incl. malformed targetFps rejections), server 194 → 196
(protocolFrames produce round-trip + rejections; mediaSignaling:
new-producer fan-out carries it, welcome snapshot carries it). E2E:
the media-pipeline test now hovers the tile, opens the stats panel,
and asserts "/ 60" (the pre-picked 720p60) on a real pipeline.
Gates: client 347/347, server 196/196, e2e 10/10, typecheck PASS,
lint PASS (same 9 pre-existing).

### 0.2.1 released — per-tile stream stats; pickers disabled, not hidden

All seven package.jsons bumped 0.2.0 → 0.2.1 together (root,
server, client, desktop, shared, docs, e2e — the vendored
relay-audio package keeps its own version); curated notes at
`.github/release-notes/v0.2.1.md`; annotated tag `v0.2.1` on the
release commit. The release carries one client slice, `6a81add`
(both HISTORY entries above live in that commit): the per-tile
stream-stats panel (pure parse/diff in `streamStats.ts`, 1 s poll
in `useTileStats`, `TileStatsPanel` render; the sharer's declared
fps target carried on produce/producer-view frames as OPTIONAL
metadata — additive, no protocol bump) and the set-once pickers
(Quality/App-audio) rendering disabled instead of hidden mid-share.
Gates measured on the release tree before tagging: server 196/196,
client 347/347, desktop 70/70, typecheck PASS, lint PASS (9
pre-existing), browser e2e 10/10, desktop e2e 3/3, docs build
PASS. CONTEXT version history + gate counts updated with this
slice.

### 2026-10-20 — navbar right side goes mobile-first (hamburger panel below sm)

Maintainer request: the navbar's right-side items (identity, admin,
settings, log in/out) cram on phones. New
`client/src/components/NavbarMenu.tsx` owns the entire right side,
mobile-first by construction: the BASE layout is the phone — a
hamburger opens a non-modal panel (identity block + Admin/Settings/
auth rows) — and `sm:` is the desktop enhancement that swaps in the
classic inline row. Both lists are built from the same item
components (`VisitorChip`/`Identity` moved out of Navbar.tsx;
`AuthAction` pill for desktop vs `PanelAuthRow` for touch), so a new
item lands in both at once. Navbar.tsx slims to header + brand +
`<NavbarMenu />`; its tests are untouched and green.

Panel dismissal mirrors the room Popover's `usePopoverDismiss`
(outside pointerdown + Escape → close) but stays local as
`usePanelDismiss`: pages→components would be the wrong import
direction, and the navbar panel also closes on row navigation —
the room popover has no such need. (Both files note it: if a shared
primitive is ever wanted, promote to a dependency then.)

Two behavior notes: the rename input spans the panel on phones
(`w-full sm:w-36`), and Escape inside it now cancels only the edit
(stopPropagation) — closing the panel is a second press. Admins
regain `/admin` on mobile: the old inline admin link was
`hidden sm:flex`, so phones simply lost it; now it rides in the
panel.

No new dependencies. One i18n key (`navbar.menu`). AGENTS.md §10
gains the mobile-first rule the change was asked to codify: base
styles are the phone layout, `sm:`+ variants are enhancements, UI
must work at ~360 px before desktop polish, and overflow goes
behind a toggle — never `hidden` on small screens (hidden = feature
lost). Tests: new `NavbarMenu.test.tsx` (9 — panel open/close,
visitor/admin/account rows, sign-out, navigate-closes, Escape,
outside-click, inline row). Gates: client 347 → 356/356, typecheck
PASS, lint PASS (same 9 pre-existing warnings).

## 2026-10-21 · BUGFIX: BackLink — back affordances never push

The reported bug: Settings → About → "Settings" → "Back" ping-ponged
forever between the two pages; home was unreachable via the back
buttons and the history stack grew on every lap.

Root cause was semantic, not local: the app had TWO back affordances
with different semantics. Settings' back was history-aware
(`navigate(-1)` when `location.key !== "default"`, else fall through
to `to="/"`); About's "← Settings" was a plain `<Link to="/settings">`
— a forward PUSH dressed as a back. A pushed back adds a history
entry, so the next history-back lands on About again: a cycle in the
back-edge graph. Any push-labeled-as-back anywhere can ping-pong
against any history-aware back it can reach.

Decision (also in CONTEXT.md's client row): back is a history
operation, never a navigation — a back affordance must never create a
history entry. Made structural, not per-page discipline: ONE shared
`client/src/components/BackLink.tsx` (`to` = fixed-parent fallback,
`label` = caller-translated string; history-back when app history
exists behind the current entry, deep-link first entry falls through
to the Link's own push toward the parent). Both pages now use it;
pages must not roll their own back links. Deep-link edge cases hold:
/about deep-linked pushes /settings, whose back correctly returns to
/about; /settings deep-linked pushes home (unchanged).

Why not the one-liner (`<Link to="/settings" replace>`): a replace
mints a fresh location key, so a deep-linked /about → /settings would
see key ≠ "default" and `navigate(-1)` with nothing behind it —
exits the site. And it leaves the class of bug armed for the next
page.

Tests: new `BackLink.test.tsx` (3 — history-back, deep-link fallback,
and the settings→about→back→back repro); AboutPage.test gains the
real-page guard (with-history back lands on the distinct previous
entry, proving history-back not push; a buggy push renders the
pushed-settings stub and fails). SettingsPage's existing back tests
pass unchanged through the component. No new deps, no i18n changes.
Gates: client 356 → 360/360, typecheck PASS, lint PASS (same
pre-existing warnings).

### 0.2.2 released — mobile-first navbar; back affordances never push

All seven package.jsons bumped 0.2.1 → 0.2.2 together (root,
server, client, desktop, shared, docs, e2e — the vendored
relay-audio package keeps its own version); curated notes at
`.github/release-notes/v0.2.2.md`; annotated tag `v0.2.2` on the
release commit. The release carries two client slices, both with
their HISTORY entries above: `116c902` the mobile-first navbar
right side (`NavbarMenu` owns the whole right side — base layout
is the phone with the hamburger panel, `sm:` swaps in the classic
inline row; admins regain `/admin` on mobile) and `3366bb6`
BackLink (back is a history operation, never a navigation — one
shared component replaces both pages' back links, killing the
Settings ↔ About push-ping-pong; deep-link first entry falls
back to a fixed-parent push). No wire or protocol changes;
server untouched. Gates measured on the release tree before
tagging: server 196/196, client 360/360, desktop 70/70,
typecheck PASS, lint PASS (9 pre-existing), browser e2e 10/10,
desktop e2e 3/3, docs build PASS. CONTEXT version history + gate
counts updated with this release (and its stale v0.1.1
"next session" pointer dropped — long since done).

## 2026-10-23 · Security refresh: Node 24.22.1 pin + prod dep updates

Web-researched current Node/npm security state, then one slice:

- **Dockerfile**: base image pinned `node:24-slim` →
  `node:24.22.1-slim` (both stages). The floating tag made the
  security floor unknowable; 24.22.1 is the 2026-10-21 Node
  security release (Brotli decoder RCE CVE-2026-111497, two TLS
  hostname-verification bypasses CVE-2026-105483/CVE-2026-106069,
  dns.resolve NUL truncation CVE-2026-105482 + c-ares/OpenSSL/
  undici/ca-cert updates incl. the eMudhra intermediate-CA
  compromise). CONTEXT Deployment section updated to match.
  Bump the pin deliberately on future Node security releases.
- **Prod deps** (was the only `pnpm audit --prod` finding, now
  clean): fastify 5.12.5 → 5.12.7 (GHSA-389g-gv7q-r4x8 low,
  header validation bypass — the one finding), better-auth
  1.7.7 → 1.7.12 (1.7.7 already contained the critical magic-link
  fix CVE-2026-110862; app uses no magic link/OAuth, so it was
  never exposed — routine bump), @fastify/cors/static/websocket
  patches. pnpm 12's `update` also rewrote the manifest ranges
  to the new minimums (still caret — semantics unchanged, floor
  now visible in the manifests).
- Local dev Node was 24.21.0 (nvm) — maintainer to `nvm install
  24` for the same fixes; CI `node-version: 24` already floats
  to latest 24.x per run.
- Cleared, no action: axios CISA alert (not installed — unmet
  optional peer of docs-side Algolia only), keyv/Shai-Hulud,
  @asyncapi, tensorlake (none in tree).
- Known, deliberately deferred: dev-only audit findings
  (tinypool criticals + vitest <4.1.11, vite ≤8.3.2, dompurify
  docs chain) — fixing tinypool means vitest 3→4, its own slice.

Gates: typecheck PASS, lint PASS (pre-existing warnings only),
tests PASS (server 196/196 in the visible tail; recursive run
exit 0).

## 2026-10-23 · Dev-dep security refresh: vitest 5, vite 8.3.5, zod + dompurify transitive

The deferred half of the security refresh (own slice, maintainer-
directed). Full audit 31 → 11 findings; prod stays clean.

- **vitest 3 → 5** (server + desktop devDeps, `^5.0.5`): fixes the
  two tinypool CRITICALs (GHSA-5gmw-xhrv-c9v3, GHSA-85c8-ppgw-ccpr)
  + vitest/@vitest/mocker advisories (GHSA-82fw-gwwq-j7x9,
  GHSA-qxg6-89mg-rqv8), and collapses the lockfile to one vitest
  major + one vite major (712 lockfile lines lighter — vite 7
  paths via old vitest are gone). Client already ran vitest 5;
  now the workspace matches. All gates re-run under 5: server
  196/196, desktop 70/70, client 360/360.
- **vite 8.3.2 → 8.3.5** (client, within range — manifest min
  bumped by pnpm update as before): the ≤8.3.2 advisories
  (incl. high GHSA-587h-7wmj-h5pm) clear.
- **zod 4.6.5 → 4.6.7** (transitive via better-auth/core, range
  ^4.5.4 admits it): HIGH GHSA-mrhx-c7xc-m3w5 (memory exhaustion
  validating oversized collections) — surfaced mid-slice in the
  audit DB; prod audit clean again.
- **dompurify 3.4.16 → 3.4.17** (transitive via mermaid ^3.3.3
  range): CRITICAL GHSA-cg2g-xh64-v4q7 + high GHSA-mrv2-3pqr-j5jr
  clear. Docs build verified (10s, clean).
- **Accepted, unfixable in-range (docs-chain, dev-only, never
  shipped)**: vite 5.4.21 + esbuild 0.21.5 via vitepress (1.6.4
  IS the latest stable — no patched vite 5 exists; fix = docs
  toolchain switch, not worth it while vitepress 2 is unreleased)
  and katex 0.16.x via mermaid 11 (needs 0.18.2; mermaid 12 is a
  major the plugin doesn't target). Also ip-address (low, via
  root generate-license-file 4.2.5 = latest) — licenses-script
  tooling only.
- Remaining audit: 11 findings, 10 docs-chain + 1 root tool, all
  low/moderate/high but none reachable in production.

Gates: typecheck PASS, lint PASS (pre-existing warnings only),
tests PASS (196/70/360), docs build PASS, `pnpm audit --prod`
clean.

## 2026-10-23 · v0.2.3 released: the security refresh

Two slices (see today's earlier entries): `a4d204e` (Node
24.22.1 pin + prod deps) and `194c98e` (dev chain + transitive
zod/dompurify). Tagged v0.2.3; pipeline: checks → Docker Hub
`rhianmoraes/amphitheater:0.2.3` + `:latest` → GitHub Release
with the AppImage + checksum, curated notes in
`.github/release-notes/v0.2.3.md`. No wire or protocol changes —
desktop is version alignment only. Gates on the release tree:
typecheck/lint/unit green (196/360/70), `pnpm audit --prod`
clean; e2e not re-run (no wire or client-flow changes — last
green on the v0.2.2 tree).

## 2026-10-25 · UX: tile controls reachable on touch — always visible below sm

The reported bug: on phones the per-tile controls (volume
mute/slider, pin, fullscreen, PiP, stats) never appeared at all.

Root cause was the D5 reveal mechanism itself: the overlay was
`opacity-0 pointer-events-none` until `group-hover` OR
`focus-within`. Touch has no hover, and the first tap lands on the
`<video>` (it fills the tile and owns double-tap-fullscreen), so
`focus-within` could never fire — a tap cannot focus a button it
cannot hit. Both reveal paths were pointer/keyboard-shaped; neither
exists on touch. Worst case was audio: a browser that refuses
unmuted autoplay falls back to a muted tile whose unmute button was
permanently unreachable (AGENTS rule 10 violated — hidden on mobile
= lost on mobile).

Fix (maintainer picked "always visible below sm" over tap-to-toggle
and pointer-coarse CSS): a mobile-first split in `ShareTile.tsx`.
Below `sm` the overlay is visible and tappable, and the row WRAPS
instead of clipping — a 2-column phone grid gives tiles ~165 px
while the full row is ~230 px, so nowrap would have re-hidden the
mute button on exactly the reported layout. From `sm` up the old
contract is untouched (invisible + click-through at rest, revealed
by tile-hover or focus-within; unprefixed `group-hover`/`focus-within`
utilities still win the cascade over the `sm:` retractions, so
desktop pixels are unchanged). The name chip parks top-left below
`sm` (stats panel owns top-right) so the always-on controls own the
bottom corner, and returns to bottom-left from `sm` up.

Tests: the reveal-contract test became two-breakpoint and asserts
class TOKENS (`split(/\s+/)` — substring asserts would let
`sm:opacity-0` stand in for `opacity-0`); new chip-corner test.
Client suite 361. Typecheck + lint green (pre-existing warnings
only). No wire, protocol, i18n, or desktop changes.

## 2026-10-25 · v0.2.4 released: tile controls reachable on touch

Single-slice release carrying today's UX fix above (`682cd2a`).
All seven package.jsons bumped together (root, server, client,
desktop, shared, docs, e2e — the vendored relay-audio package
keeps its own version); curated notes at
`.github/release-notes/v0.2.4.md`; tag v0.2.4 on the release
commit — the pipeline (checks → Docker Hub
`rhianmoraes/amphitheater:0.2.4` + `:latest` → GitHub Release
with the AppImage + checksum) does the publishing. No wire or
protocol changes; the server image is version alignment only.

Gates on the release tree before tagging: server 196/196, client
361/361, desktop 70/70, typecheck PASS, lint PASS (pre-existing
warnings only); e2e not re-run — the change is class tokens on
one component, zero flow edits, and desktop-viewport rendering is
cascade-identical to v0.2.3 (last e2e green: v0.2.2 tree).

## 2026-10-29 · UX: multi-pin spotlight — several shares share the stage

The ask: pinning was single-share only; the maintainer wanted any
number of shares pinnable at once, the pinned set sharing the stage
equally while the unpinned rest minimize to the strip.

Change is `ShareTiles.tsx` alone (+ tests): `pinnedId: PeerId | null`
became `pinnedIds: PeerId[]`; `pinnedShares`/`rest` are now DERIVED
filters against the live shares (the no-stale-pin invariant,
pluralized — a pinned sharer stopping drops just that pin and the
survivors keep the stage; no effect-driven cleansing). The stage
renders the pinned set in a squarest grid (`tileGrid()` reused
unchanged — equal space per pin; one pin renders exactly as before,
the old spotlight is just the N=1 case). Strip markup/rules
untouched (SelfTile rides it, never pinnable; side at ≥900px stage /
bottom below via the container query). `ShareTile.tsx` and
`tileLayout.ts` untouched — the per-tile `pinned` prop +
`onTogglePin` callback were already multi-pin-shaped. Viewer-local,
in-memory (resets on reload, same as the single pin always did); no
wire, protocol, i18n, or desktop changes (the existing pin/unpin
keys are count-agnostic).

Decisions (maintainer approved the plan defaults): stage keeps
share/roster order; no cap on simultaneous pins (pinning everything
is just the grid again); no reload persistence. Plan:
`.scratch/MULTI-PIN.md`.

Tests +4 client (ShareTiles): two pins → equal 2-column stage with
the unpinned third in the strip; unpin one of several → the rest
stay staged; a stopped share drops only its own pin; every share
pinned → no strip without a self stream. The two existing single-pin
tests now ride a shared `pinButtonFor` helper. Client 365 (was 361).

Docs: usage.md pin paragraph pluralized; screensharing.md,
what-is, README one-liners. CONTEXT client row updated. Gates:
server 196, client 365, desktop 70, typecheck + lint green
(pre-existing warnings only); e2e not re-run — one component's
layout branch, zero flow edits.

## 2026-10-29 · UX: compact controls on minimized strip tiles

Follow-up to the multi-pin slice, maintainer report: strip tiles
rendered the FULL control row — mute + 96px volume slider + pin +
fullscreen + PiP + stats ≈ 240px of buttons inside a ~224px-wide
(w-56 side rail) tile; from sm up the row is `sm:flex-nowrap`, so
desktop strip controls overflowed their tile, and below sm the
always-visible wrapped row ate most of a ~144px-tall video.

Fix: `ShareTile` gained `variant: "stage" | "strip"` (default
stage). Strip tiles carry the essentials only — mute, pin, PiP
(~100px, one line at every size the strip renders); the volume
slider, fullscreen BUTTON, and stats toggle wait until the share is
pinned. Nothing is truly lost: double-click still fullscreens the
tiny tile (pointer path), mute covers rail audio, and pinning
restores the full row (the keyboard paths ride stage tiles).
Stage/grid tiles render exactly as before; strip tiles get their
control row on ONE line below sm too (no more wrapping).

Tests +1 client (ShareTile): strip variant renders mute/Unpin/PiP
in that exact order, no slider, no fullscreen button, no stats
button even with a readStats share; ShareTiles' multi-pin test
also asserts the strip tile carries no volume slider while the
stage does. Client 366. Docs: usage.md Pin paragraph notes the
compact strip set; CONTEXT client row updated. No wire, protocol,
i18n, or desktop changes (the pin/unpin/mute/PiP keys are reused).

Gates: server 196, client 366, desktop 70, typecheck + lint green
(pre-existing warnings only); e2e not re-run — control-set branch
on one component, zero flow edits.

## 2026-10-29 · v0.2.5 released: multi-pin spotlight + compact strip controls

Two-slice client release carrying today's UX pair above
(`d1f1e58`, `ec7e97d`). All seven package.jsons bumped together
(root, server, client, desktop, shared, docs, e2e — the vendored
relay-audio package keeps its own version); curated notes at
`.github/release-notes/v0.2.5.md`; tag v0.2.5 on the release
commit — the pipeline (checks → Docker Hub
`rhianmoraes/amphitheater:0.2.5` + `:latest` → GitHub Release
with the AppImage + checksum) does the publishing. No wire or
protocol changes; the server image is version alignment only.

Gates on the release tree before tagging: server 196/196, client
366/366, desktop 70/70, typecheck PASS, lint PASS (pre-existing
warnings only); e2e not re-run — both slices are tile-layout
branches in one component family, zero flow edits, and the e2e
suite touches no tile controls (last green: v0.2.2 tree).

## 2026-11-01 · UX: pre-share dialog replaces the header pickers

Maintainer report, two forgettable steps in the old flow: quality
and app audio lived in header popovers set BEFORE Share, so the
default (1080p30, no audio choice revisit) silently rode along when
you forgot them — switching to 1080p60 or remembering the audio
pick required planning ahead of the moment you actually share.

Fix: clicking **Share your screen** (or **Try again**) now opens a
pre-share dialog (`ShareDialog.tsx`) — quality select plus, on the
Linux desktop shell only (unchanged `apps !== null` gate), the
app-audio picker — and the capture starts at **Start sharing**.
Native `<dialog>` on the ConfirmDialog pattern (showModal, Escape
= cancel event, backdrop; a backdrop click closes like Cancel — the
panel visuals sit on an inner div so the dialog's own padding never
masquerades as backdrop, and the dialog itself paints bg-transparent:
the UA's canvas default is white and showed through the panel's
rounded corners). The picks still persist on change
through the same `useStoredValue` hooks (persist-on-change kept
deliberately: state ownership doesn't move, cancel just doesn't
start); the confirm calls the existing `onStart` closure, which
reads the latest persisted picks. Set-once is now BY CONSTRUCTION:
the dialog opens only from idle/failed (mid-share the button is
Stop sharing), so the v0.2.1 disabled-not-hidden popover rule and
its `canPick` logic are deleted with the popovers themselves. The
header keeps roster + share button only; `Popover` stays for the
roster (comment updated).

Audio picker restyle (asked for): the mode radios and app-row
checkboxes are native inputs (sr-only, still keyboard/AT live)
driving sibling visuals — dark track (neutral-600/neutral-900),
amber when checked (radio = 5px `border-primary` ring, fixed
size + border-box so no layout shift; checkbox = filled primary
+ lucide Check), hover + focus ring via `peer-*`. Radio labels
are `whitespace-nowrap` (one line, the ROW wraps whole labels);
app names `truncate`. Quality stays a native select (already
dark-styled; maintainer's call).

New i18n keys: `room.live.share.dialog.title/confirm` ("Share
your screen" / "Start sharing" — the confirm is deliberately NOT
"Share your screen": the trigger stays visible behind the modal
backdrop, same-name buttons would collide in AT/tests).

Tests +6 client (ShareDialog: confirm/cancel/Escape/backdrop click,
quality change, desktop section present/browser section absent), RoomStatus
reworked for the dialog (opens from Share and Try again, starts on
confirm, no picker path mid-share, audio section gating). e2e room
+ roomRestart: every Share-your-screen click gains the
Start-sharing confirm; the quality pick moved into the dialog —
re-run with the release: browser 10/10, desktop 3/3.
docs/usage.md share section + header paragraph rewritten for the
dialog; CONTEXT client row updated. No wire, protocol,
server, or desktop changes.

Gates: client 372 (+6), server/desktop untouched, typecheck +
lint green (pre-existing warnings only).

## 2026-11-01 · v0.2.6 released: pre-share dialog

Single-slice client release carrying today's slice above
(`600d679`). All seven package.jsons bumped together (root,
server, client, desktop, shared, docs, e2e — the vendored
relay-audio package keeps its own version); curated notes at
`.github/release-notes/v0.2.6.md`; tag v0.2.6 on the release
commit — the pipeline (checks → Docker Hub
`rhianmoraes/amphitheater:0.2.6` + `:latest` → GitHub Release
with the AppImage + checksum) does the publishing. No wire or
protocol changes; the server image is version alignment only.

Gates on the release tree before tagging: server 196/196, client
372/372, desktop 70/70, typecheck PASS, lint PASS (pre-existing
warnings only). E2e RE-RUN with this release — the slice edits
the share flow the suites drive: browser 10/10, desktop 3/3 (the
e2e updates themselves: every Share-your-screen click gains a
Start-sharing confirm; the quality pick moved into the dialog).
HISTORY slice entry + CONTEXT status/gate counts updated.

## 2026-11-01 · Task 12 AL0+AL1: Audio Layer plan approved; the bridge contract split

Third same-session investigation (Windows build → auto-update → "web
app + tiny native tray daemon") accepted as Task 12; plan at
`.scratch/AUDIO-LAYER.md` (AL series). AL0 rulings baked into the
plan: pairing dialog is Deny/Allow only (Allow = allowlist, revocable);
port 58823 (drawn from /dev/urandom — maintainer asked that the
default NOT be an LLM-picked number — verified unregistered);
auto-start off; binaries on GitHub Releases (license-gated like the
AppImage); `amphi-layer://` scheme deferred; one WS client at a
time; Rust approved as `layer/` (own Cargo workspace, outside pnpm);
Task 7 stays deprioritized; AL4 ships `install:layer:linux`
mirroring `install:desktop:linux`.

AL1 (the slice): split the per-app audio surface out of
`DesktopBridge` into `AppAudioBridge` (`shared/src/desktop.ts`) —
getAudioApps/refreshAudioApps/onAudioApps/startShareAudio/
stopShareAudio/setAudioDataHandler keep their docs; `DesktopBridge
extends AppAudioBridge` now holds only shell-only identity, token
vault, and notices. Client audio code takes the narrow type:
`useAppAudioChoice`'s `pull()` and `desktopAudio`'s
`DesktopAudioDeps.bridge` accept `AppAudioBridge` (a full
DesktopBridge still satisfies them). Pure type-level, zero runtime
change — this is the seam the Audio Layer's WS bridge (AL2)
implements. Tests: unchanged suites are the gate (types-only
refactor, typecheck is the test).

Gates: client 372/372, server 196/196, desktop 70/70, typecheck +
lint green (pre-existing warnings only).

## 2026-11-01 · Task 12 AL2: the layer client — protocol, bridge,
probe, connect UX

The browser half of the Audio Layer, complete against a stub (no
daemon exists yet; AL3 builds it). `@amphi/shared/layer` (new
module + `./layer` export; shared gained the DOM lib for the frame
codec's TextEncoder/TextDecoder — the emitted .d.ts stays DOM-free):
port 58823 const, subprotocol `amphi-audio-v1`, URL builders, strict
message parsers (unknown fields ignored, wrong shapes rejected),
/health body parser, and the binary PCM codec — [u32 channels][u32
sampleRate][u16 idLen][id, NUL-padded so the payload starts 4-aligned
ABSOLUTE][f32 LE]. (The tests caught the classic alignment bug: padding
the id to its own length lands "42" at offset 14.)

`client/src/layer/`: `probe.ts` (permissions.query('loopback-network')
→ granted/prompt/denied, TypeError → unsupported; /health fetch with
targetAddressSpace:'loopback', every failure reads absent),
`layerBridge.ts` (connection state machine idle→probing→connecting→
connected | absent | denied | protocol-mismatch | failed; the daemon
as an AppAudioBridge — sources grouped per-pid, refresh correlated to
the next push, select mapping, frames-only-while-sharing enforced
client-side too), `useLayerAudio.ts` (one connection per room mount;
auto-connect ONLY on remembered intent (amphi.layer storage key) AND
granted-or-exempt loopback — 'prompt' never fires from page load, the
dialog's Connect button is the LNA gesture; first connect remembered).

UI: useAppAudioChoice now takes the bridge (capability gate, not
platform === "linux") — a layer connecting mid-room flips the picker
on; ShareDialog gains the LayerConnect section (connect button /
connecting / not-detected / blocked / outdated / retry copy) exactly
when no bridge is live; threaded RoomLive → RoomStatus → JoinedRoom →
RoomHeader → ShareDialog; shell keeps precedence (Linux shell bridge
first, layer offer only when no shell audio). FakeWebSocket grew
subprotocol + binary receive; +35 client tests (codec, parsers, probe
states, full bridge flows incl. timeout/drop/mismatch/gating, hook
policy, dialog copy). Settings row deferred to AL5 (pairs with the
install UX).

Gates: client 407/407 (+35), server 196/196, desktop 70/70,
typecheck + lint green (pre-existing warnings only), e2e re-run with
the dialog change: browser 10/10, desktop 3/3. AL1's commit:
c56eeed.

Review feedback same day: the one-file connection was too long and
nested — split along its seams into `layerSocket.ts` (the wire:
socket mechanics, hello/welcome/timeout, text/binary parsing →
LayerSocketEvents; close() silent, drops always report — which let
the connection drop its old "not-after-mismatch" state special
case), `layerAppFeed.ts` (the picker's data side: per-pid grouping,
subscriptions, refresh correlation), and `layerBridge.ts` reduced to
the state machine + a dumb event dispatcher + the frame gate
(380 → 254 lines, no nesting). shared/src/layer.ts parsers
restructured the same way: one parser per message, the exported
functions are dispatch tables. Public APIs unchanged — all 41 layer
tests pass untouched.

## Task 12 AL3 — the daemon core (Rust) — implemented 2026-11-01

`layer/` Cargo workspace (rust-toolchain.toml pins 1.98.1; clippy
unwrap/expect denied outside tests; fmt clean), no pnpm involvement:

- `layer/core` (library): `protocol.rs` mirrors shared/src/layer.ts
  constants + messages + the binary PCM codec (encode in production,
  decode shipped beside it so the pair can't drift);
  `tests/fixtures/protocol-v1.json` + `tests/protocol_golden.rs` pin
  parity with the AL2 parser tests (accepts/rejects lifted verbatim —
  serde strictness matches the TS parsers, incl. rejecting
  `ids: null`); `engine.rs` (Engine trait mirroring engine.h, mock
  engine with a test-side handle); `allowlist.rs` (origin normalize +
  JSON file persistence, atomic tmp+rename); `pairing.rs` (the
  decision seam — AL3 ships DenyNewOrigins, the headless policy;
  AL4's tray dialog plugs in here); `audio.rs` (AudioCore: engine
  lifetime, selection normalization — wire strings → engine u32s,
  "all" resolved against the live snapshot, tap flag); `session.rs`
  (one client's protocol loop; hello cross-checked against the gated
  origin; Drop guard = untap + free the registry slot, whichever way
  the session ends); `server.rs` (axum: one loopback listener,
  /health with CORS only for allowlisted origins, WS endpoint with
  subprotocol check + origin gate + single-client rule — a second
  tab completes the upgrade, gets the busy error, and closes).
  `tests/layer_server.rs`: 14 integration tests over a real server
  and a real WS client — pairing decisions, origin/subprotocol
  refusal, spoofed-hello refusal, CORS gate, busy, idle-frames
  policy, select all/ids/bad, engine pushes + refresh, garbage
  dropped without dying, revoke-kills-capture, session-end-untaps.
- `layer/app` (binary): headless wiring — stdout logging (tracing),
  XDG state dir, `--port/--allow-origin/--state-dir/--engine mock`,
  SIGTERM/Ctrl-C graceful stop. `engine_ffi.rs`: the `extern "C"`
  shim over the vendored engines (panic-free trampolines calling the
  sink directly — no marshalling thread), Linux /proc/<pid>/comm
  name resolution (the same grouping instinct as the shell wrapper).
  `build.rs` compiles vendor C++ behind the `engine` cargo feature
  (pkg-config libpipewire-0.3 on Linux) — the default build needs no
  system deps and runs the mock engine.
- `layer/vendor/relay-engines/`: upstream engines copied verbatim +
  our engine_ffi.{h,cpp} + ATTRIBUTION.md (rule 5: binaries inherit
  the publication gate).
- `layer/dev-client.mjs`: browser stand-in for manual smoke — raw WS
  handshake with a real Origin header (Node's undici WebSocket sends
  none, which the origin gate correctly refuses) + masked text
  frames. Smoke vs the release binary: health CORS both ways,
  hello/welcome/sources/select/refresh/close, refusal logs.

Test-caught issues along the way: a double-await harness bug
(consumed snapshot twice) masquerading as a daemon bug; Node's
`writeUInt8` defaulting offset to 0 (both header bytes on byte 0 —
tungstenite read an unmasked empty binary frame). Also axum over
hand-rolled HTTP: the plan named tokio-tungstenite (still the WS
layer under axum); axum owns /health + upgrade sharing one listener
without handmade HTTP parsing (rule 3).

Maintainer review note: CLI parsing moved from the hand-rolled
parse loop to clap 4 derive (with its `env` feature absorbing
AMPHI_LAYER_PORT) — rule 3's standard tool; --engine became a
validated enum (auto|mock).

Gates: cargo test 28/28 (10 unit + 14 integration + 4 goldens),
clippy 0 warnings across the workspace (with and without the engine
feature), rustfmt clean, release binary builds + smoke OK. Real
engine verified same day (maintainer installed pipewire-devel):
build.rs needed manifest-relative vendor paths (build.rs CWD is the
crate dir, not the workspace root); trampolines moved to edition-2024
explicit unsafe blocks + let-else (never panic across "C" — a daemon
degrades, it doesn't die); dev-client learned RFC 6455 extended
lengths (real source lists exceed 125 bytes). Smoke vs the real
PipeWire stack on Fedora 44: live sources enumerated (Spotify, wine
apps, Discord's VoiceEngine), select-all → tapping=true (real taps),
refresh, untap on deselect, clean close. Pipewire dependency
documented in layer/README.md (Fedora pipewire-devel, Debian
libpipewire-0.3-dev, Arch pipewire).

Known gap observed in the real-engine smoke, for the AL4 review:
the daemon lists the host app's own streams (the server's
"amphitheater" node shows up as a tappable app) — protocol v1 has
no exclusions field and the daemon has no tagOwnStreams equivalent;
the client picker will offer the instance's own audio back to users
until filtered (daemon-side skip-by-own-pid is the cheap fix).

## 2026-11-02 — Task 12 AL4: tray, pairing dialog, autostart, Windows cross-build

Slice 4 of the Audio Layer plan (`.scratch/AUDIO-LAYER.md` §8.4):
the daemon grows its face — the §5.4 tray — and its Windows build.

**Core (layer/core):**
- `status.rs`: `ServerState` (Idle/Pending/Connected/Capturing/
  Faulted) + `StatusSink` — one tokio watch channel fed at every
  transition; the tray subscribes, tests assert. Gotcha caught by
  tests: a watch channel with **zero receivers is closed** and
  silently drops sends — the sink keeps a receiver alive internally
  (`set_works_before_anyone_subscribes` pins it).
- Session lifecycle sets the states: Connected on register,
  Capturing (with selected app names, capped at 4) on select,
  Connected on deselect, Idle on session end (CaptureGuard drop);
  pairing denial restores Idle; engine errors → Faulted.
- Own-stream filtering (the AL3 review gap): sources whose pid is
  the daemon's are invisible everywhere — snapshot, pushes,
  select-all (`is_own_process`). The daemon no longer offers its
  own tap nodes back as tappable apps.
- `ServerHandle::allowed_origins()` + `subscribe()` for the tray.

**App (layer/app):**
- Tray backends, chosen per plan §9 "whichever builds cleanest":
  **ksni (StatusNotifier over D-Bus, pure Rust) on Linux — no GTK
  build deps at all** — and tray-icon/muda (Win32) on Windows with
  a PeekMessage pump thread. One shared model: `tray.rs` (snapshot,
  menu spec, tooltip, sharing row with live duration), platform
  files only render it. Menu per §5.4: header, sharing row, Allowed
  sites ▸ per-site Remove, Start with system (checkable), Open
  logs…, About, Quit. `--no-tray` runs headless. ksni spawn failure
  (no SNI host — stock GNOME) logs and degrades; watcher-offline
  keeps waiting for re-registration.
- `dialogs.rs`: the pairing policy is now `DialogPolicy` — sets
  Pending, then asks: zenity (GNOME) / kdialog (KDE) on Linux
  (exec'd, origin as argv — no shell), TaskDialogIndirect with real
  Allow/Deny buttons on Windows (MessageBoxW fallback without the
  comctl32 v6 context; clippy caught a dangling-pointer bug in the
  first version — wide strings must outlive the pointers into
  them). No dialog tool → deny + log (AL3 headless behavior). Also
  About (carries the rule-5 "unreleased, don't distribute" notice)
  and Open logs (xdg-open/notepad on state-dir/layer.log).
- Logging: stdout + file tee (`layer.log` beside the allowlist) —
  rule 6 unchanged, but an autostarted daemon now leaves a trail
  and Open logs has something to open.
- `autostart.rs`: XDG autostart .desktop (Linux) / HKCU Run key
  (windows-registry crate) — idempotent, default off (AL0 ruling 3).
- Icons: `tools/gen-tray-icons.py` (pure stdlib) generates
  `icons.rs` (5 RGBA states: dim/full/live-dot/?/!) + the menu PNG.

**Client:** two-phase connect timeout — the pairing window (socket
held pre-open while a human reads the dialog) defaults to 120s; the
welcome timeout stays 4s once open. `useLayerAudio` exposes
`disconnect`, the connecting note says where to look for the prompt
and offers Stop connecting. (One i18n casualty repaired: the
en.json rebuild briefly ate room.admin.confirm.cancel — restored,
diff is now the two layer keys only.)

**Packaging:** `install/install-linux.sh` mirrors install-appimage.sh
(~/.local/opt payload, ~/.local/bin link, menu entry + icon);
root script `install:layer:linux` builds with the real engine then
installs. README documents tray behavior + the Windows cross-build.

**Windows cross-build:** cargo-xwin (`x86_64-pc-windows-msvc`)
builds the full binary incl. the Win32 tray — 3.9 MB .exe, clippy
clean for the target. The real WASAPI engine cross still needs
clang-cl (`dnf install clang`) — the one remaining manual step,
documented.

**Gates:** cargo 33 tests (13 core-lib, 17 integration incl. state
lifecycle / pending-knock visibility / own-stream invisibility,
3 app) + 4 goldens; clippy 0 on linux and windows targets; rustfmt
clean; client 411/411 + typecheck + oxlint clean. Live smoke on the
maintainer's machine (SNI host present — tray registered): pairing
dialog with exact §5.4 copy; dismissed → Deny + 403; human Allow →
persisted allowlist + full real-engine session (live PipeWire
sources, select-all tapping, clean close).

Post-slice addendum (same day, maintainer installed clang): the
WASAPI engine cross attempt caught a real build.rs bug — cfg
attributes there describe the HOST, not the cargo target, so a
Linux→Windows build was compiling pipewire_engine.cpp; engine
selection now reads CARGO_CFG_TARGET_OS. The cross compiler
(clang-cl) and archiver (llvm-lib) are set by build.rs when host ≠
target — no env vars. With `dnf install llvm` in place the chain is verified end to end:
3.8 MB PE32+ .exe, WASAPI engine + FFI linked, clippy clean for the
target. Runtime (tray, WASAPI capture, LNA prompt) stays a
CAPTURE-CHECKLIST VM row; packaging note for AL5: the .exe is a
console-subsystem binary — autostart will flash a console window
until it gets the windows-subsystem treatment in the release pass.

Simplifications noted for review: "not seen today" info on allowed
sites (we don't track last-seen — connected-now marker only); the
sharing row's duration updates on transitions, not on a timer
(Windows menu is static between refreshes); no CI job — the repo has
no push CI (docs.yml self-notes it rides the publishing decision);
layer artifacts join release.yml at AL5 as planned.

## 2026-11-02 — Task 12 AL4 revision: one brand icon, status as text

Maintainer direction after the first tray pass: the tray icon is
the Amphitheater logo, always — no state variants. State is one
text line (menu row under the header + tooltip tail): "Not
sharing — waiting for a site" / "Asking about origin …" /
"Connected to origin — nothing playing" / "Sharing: apps → origin,
for N min" / "Audio engine problem: …". The old separate sharing
row is gone — its duration folded into the status line. Pending
still pulses ksni NeedsAttention (host-rendered, our glyph
untouched) so a pairing ask is noticeable.

- `tools/gen-tray-icons.py` rewritten: decodes the canonical
  `desktop/build/icon.png` (512px RGBA, electron-builder's own
  source — so tray = favicon = desktop app) with a pure-stdlib PNG
  decoder (zlib + unfilter), box-averages to 64px for the Rust
  embed (HiDPI Windows areas) and 32px for the installer's
  .desktop icon. The 5 hand-drawn glyphs are gone; `icons.rs` is
  pure data (`APP_ICON`), the `TrayImage` type lives in tray.rs.
- linux.rs: `icon_pixmap` is the constant logo; windows.rs builds
  the icon once and never swaps it (refresh diffs now touch only
  tooltip + menu).
- Both menu builders show the status line as a disabled row.

Gates re-run: cargo 5/5 suites, clippy 0 (linux + windows
targets), fmt clean, engine-feature release builds on both
targets, tray registers live.

Worth noting: the decoder script's first two bugs were found by
its own round-trip run — chunk type sliced 1 byte vs 4-byte
comparison, and one mangled expression in the PNG writer. The
generated 32px PNG re-decodes correctly.

## 2026-11-02 — Task 12 AL5: one version number, Settings row, release pipeline, docs

**The one-version ruling (maintainer, mid-slice):** compatibility is
the protocol number — nothing else. The planned welcome-vs-min-daemon
semver advisory was built for an hour and then deleted; a second
number that can drift against the first is a design bug. What the
number now does:

- The WS subprotocol is *derived* from it
  (`layerSubprotocol()` / `layer_subprotocol()`), not a second
  constant.
- A version-mismatched client still gets its upgrade completed — the
  daemon echoes the client's own subprotocol (browsers refuse an
  un-echoed one), sends one `unsupported-protocol` frame naming the
  daemon's number, closes. No origin gate first: pairing a client
  we're about to drop would just confuse the user with a dialog.
- The client turns the numbers into states:
  `daemon-outdated` ("download the latest version") and
  `client-outdated` ("reload this page") — the share dialog
  narrates both. A foreign subprotocol is still a plain 400.
- Golden fixtures + parser tests grew the fourth daemon message;
  two new integration tests pin the mismatch round-trip (echo,
  frame, close) and the foreign-protocol refusal. Core's
  dev-dependencies now own `rt-multi-thread` — the AL4 tests had
  silently borrowed the feature from the app crate via workspace
  feature unification, and a `-p core` run fell over.
- Copy ruling (maintainer): **no releases link** in the client —
  "download the latest version" as text, nothing clickable.

**Settings gets its Audio Layer row** (browser only — the desktop
shell has its own audio path): a diagnostic card, probe on mount
(running / not installed or not running + re-check) and a Test
connection button that connects, reads the welcome, and **hangs up
immediately** — the single-client rule means a Settings page must
never hold the slot a room needs. Refused origins land on failed
with tray-menu guidance; the LNA-denied and both outdated states
carry their own lines. 5 tests, fake-probe + fake-socket seams,
creation-only deps per the useLayerAudio pattern.

**Release pipeline:** a fourth `layer` job (needs checks + appimage
— the appimage job creates the release, layer uploads into it):
pinned rust-toolchain@v1 SHA, apt pipewire headers + clang + llvm,
pinned cargo-xwin 0.23.1, full rust gates, both engine builds
(Linux native, Windows cross), tar + zip + sha256s uploaded as
sign-in-only assets — same rule-5 license posture as the AppImage.

**Docs:** `docs/audio-layer.md` (what/why, diagram, pairing,
privacy notes, one-version paragraph) + sidebar under Desktop.

Gates: cargo 36+4 (two new mismatch tests), clippy 0 both targets,
fmt clean, client 417 + typecheck + oxlint at baseline, docs build
clean, live dev-client smoke OK, both engine release builds.

## 2026-11-02 · v0.3.0 released: Amphitheater Audio Layer (Task 12)

Maintainer-directed release of the AL series (AL1–AL5: `c56eeed`,
`d58547b`, `d98464a`, `5839fd2`, `3e4a688`): per-app audio for
plain browsers via the Rust loopback tray daemon (`layer/`) —
AppAudioBridge contract in shared, browser client protocol +
connect UX + Settings diagnostic card, pairing/allowlist, tray +
autostart, Windows cross-build, docs page, and the release
pipeline's fourth job. All seven package.jsons bumped together
(root, server, client, desktop, shared, docs, e2e — the vendored
relay-audio keeps its own); the layer's Cargo version stays its
own 0.1.0 (AL5's one-version ruling: the layer protocol number —
1 — is the only compatibility signal; release asset names come
from the git tag). Curated notes at
`.github/release-notes/v0.3.0.md`; tag v0.3.0 on the release
commit — the pipeline runs checks → Docker Hub
`rhianmoraes/amphitheater:0.3.0` + `:latest` → GitHub Release
with the AppImage + checksum → layer binaries (linux tar.gz,
windows zip, sha256s) uploaded into the same release. First
release carrying layer assets — sign-in-only, same rule-5 license
posture as the AppImage. No main-wire or server changes; the
Docker image is version alignment only (the client↔layer
protocol is localhost). Task 12 closed.

Gates on the release tree before tagging: server 196/196, client
417/417, desktop 70/70, typecheck PASS, lint PASS (pre-existing
warnings only), layer cargo fmt + clippy (`-D warnings`) clean,
cargo test green (13 core + 19 integration + 1 app + 4 goldens).
Browser e2e 10/10 and desktop e2e 3/3 re-run with this release —
the share dialog gained the layer picker and connect states, but
the plain-browser path the suites drive is unchanged (no suite
edits needed). Dependencies unchanged since the v0.2.3
audit-clean tree (the AL series added no npm deps — only the
`./layer` export map entry and the root `install:layer:linux`
script). CONTEXT status + gate counts updated; AL5's "review
pending" is cleared by this release.

## 2026-11-02 — Windows .exe made self-contained (static CRT)

First real Windows test machine (maintainer's) reported the classic
trio — MSVCP140 / VCRUNTIME140 / VCRUNTIME140_1 not found: the
cross-linked .exe dynamically referenced the MSVC CRT and the
machine has no VC++ redistributable. Fix: `layer/.cargo/config.toml`
sets `+crt-static` for the msvc target (Rust links libcmt), and
build.rs sets `static_crt(true)` so clang-cl compiles the engine
with /MT — both halves agree. `/IGNORE:4099` silences the missing-
PDB noise every static-CRT cross link emits. Import table verified
clean (kernel32/user32/ole32/mmdevapi/comctl32 only — no CRT DLLs);
size 3.79 → 3.94 MB. The release pipeline inherits this via the
config file — no workflow change needed.

## 2026-11-02 — Windows pairing dialog: TaskDialog → MessageBoxW

Second Windows test finding: "The procedure entry point
TaskDialogIndirect could not be located in … the exe" — the process
died at load. TaskDialogIndirect exists only in comctl32 v6, and
Windows only loads v6 for binaries with a common-controls manifest;
a manifest-less Rust exe binds v5 at startup and the loader kills
it before main() runs. That also indicts the AL4 design: the
MessageBoxW fallback was a *runtime* fallback for what is a
*load-time* failure — unreachable by construction.

Fix: dialogs.rs asks with MessageBoxW outright (Yes = Allow, with a
plain-words line saying so; icon MB_ICONWARNING). Import table now
binds comctl32 only for muda's v5-era subclass helpers
(SetWindowSubclass et al.) — safe. Follow-up slice when the dialog
polish is wanted: embed an application manifest (and the exe icon)
via the `winresource` crate — standard tool, works from Linux —
then TaskDialog's labeled Allow/Deny buttons can return.

## 2026-11-02 — Server CSP was blocking the layer probe entirely

Third Windows-test finding, and the first cross-cutting one: the
page's own CSP refused the daemon probe before it left the browser
("Connecting to http://127.0.0.1:58823/health violates
default-src 'self'"). Helmet's defaults ship no connect-src, so
`default-src 'self'` caught the loopback fetch — and would have
caught the WebSocket next. Not Windows-specific: this is the first
time the probe ran from a real served page at all (Node dev-client
smokes never see CSP; vitest fakes bypass it) — Linux Chrome would
fail identically. The whole browser half of the layer had only ever
been proven under test seams.

Fix (server/src/app.ts): helmet registered with explicit
directives — helmet's real defaults spread via
`contentSecurityPolicy.getDefaultDirectives()` (the @fastify/helmet
types don't re-export the helper; one commented cast), then
`connect-src 'self' http://127.0.0.1:58823 ws://127.0.0.1:58823`
(built from LAYER_DEFAULT_PORT — no drift), and
`upgrade-insecure-requests` REMOVED: it rewrites plain-HTTP
subresource URLs to https before connect-src matches, and the
daemon is HTTP-only on loopback with no spec carve-out. The app
ships no http subresources, so the removal costs nothing.
`server/test/csp.test.ts` pins both properties (2 tests, live
header verified by curl). Note: a daemon on a custom
AMPHI_LAYER_PORT won't match the CSP entry — default-port
deployments only, documented here.

Implication for the test pass: the fix must be DEPLOYED wherever
the page is served before the browser probe can pass; the daemon
zip needs no rebuild.

## 2026-11-02 · v0.3.0 layer job failure: MSVC STL needs clang ≥ 19; fix rides 0.3.1

First v0.3.0 tag run (`41390337136`): checks, docker, and appimage
green — Docker Hub `0.3.0` + `:latest` pushed, GitHub Release
opened with the AppImage — but the layer job died on the Windows
cross build: `STL1000: Unexpected compiler version, expected Clang
19.0.0 or newer`. The MSVC STL headers cargo-xwin fetches set a
clang floor noble's default clang (18.1.3) doesn't meet; the
maintainer's Fedora (clang 22) builds fine, which is how AL3/AL5
verified locally what CI couldn't. Known ecosystem break (flutter,
aws-lc, actions/runner-images#12487 hit the same assert with MSVC
14.44).

Fix, validated end to end in an ubuntu:24.04 container replica of
the job (both engine builds green — on a tree that already carried
the Windows first-run fixes above): the layer job pins
`runs-on: ubuntu-24.04` (ubuntu-latest is announced to flip to
26.04 in Nov 2026 — move deliberately, not mid-release) and
installs `clang-tools-19` + `llvm-19` (`clang-cl-19` ships in
clang-tools-19, not clang-19; `llvm-lib-19`/`llvm-rc-19` in
llvm-19 — the rc compiles the exe's embedded version/icon/manifest
via winresource), all symlinked to the plain names build.rs and
winresource invoke. This subsumes `c20a1d5`'s separate llvm-rc
step — both would `ln -s` llvm-rc and the second fails the job
under Actions' `bash -e`; one engine-deps block, three symlinks.
Local Fedora builds unaffected.

Maintainer call: no re-tag — v0.3.0 stands incomplete (no layer
binaries on the release; its server image predates the CSP
loopback allowance, so the browser probe can't pass against it) —
and 0.3.1 ships the fix together with `b803985` (static CRT,
MessageBoxW), `1f7ab6f` (CSP), and the maintainer's follow-up
changes. Layer users go straight to 0.3.1; the live v0.3.0 release
notes get a superseded pointer so nobody hunts for assets that
aren't there.

## 2026-11-02 — Windows exe hygiene: VERSIONINFO + icon + manifest embedded (unsigned-smart slice)

Report: Defender/Chrome unhappy on download/extract/run of the
layer's Windows zip. Diagnosis against the shipped artifact: the exe
was maximally anonymous — no Authenticode signature (every release a
brand-new zero-reputation hash), no `.rsrc` at all (no version info,
no manifest, no icon — objdump confirmed), console-subsystem Rust
binary cross-compiled from CI that opens a WebSocket listener and
captures WASAPI audio: the canonical unsigned-Rust false-positive
profile (rust-lang#88297, Wacatac.B!ml and friends; Chrome Safe
Browsing flags the zip on the same zero reputation). Fix menu agreed
with the maintainer: B (this slice — embed resources, free) now,
A (Authenticode signing; Azure Artifact Signing ~$9.99/mo
recommended — Trusted Signing's GA rename, works from Linux CI via
REST) pending decision, C (docs/audio-layer.md Windows-warning
paragraph) still available as its own slice.

B, maintainer-approved field values: CompanyName `rhian-cs` (handle,
not product name — trademark search pending), FileDescription /
ProductName `Amphitheater Audio Layer`, LegalCopyright `© 2026
rhian-cs`, FileVersion/ProductVersion from layer Cargo (0.1.0 —
protocol number stays the only compatibility signal; display
metadata only), icon = brand logo, manifest = standard boilerplate.

Implementation: one new build-dependency, `winresource` 0.1
(maintained winres fork; standard tool for the job, speaks llvm-rc
for the msvc cross — host-compiled like cc, deliberately NOT
target-gated). `app/build.rs` gains `embed_windows_resources()`:
VERSIONINFO fields + `icons/app.ico` + `app.manifest`, target-gated
on CARGO_CFG_TARGET_OS. `app.manifest`: asInvoker (never elevates),
PerMonitorV2, supportedOS Win7→11, and the comctl32-v6 dependency —
which dialogs.rs documents as the exact reason TaskDialog was cut in
AL4 ("the fallback was unreachable… Labeled Allow/Deny buttons
return with an embedded manifest slice"): with this manifest a
TaskDialog restore becomes possible (NOT done in this slice; pairing
dialog still MessageBoxW). Icon: `tools/gen-tray-icons.py` extended
— box_average generalized to fixed-point area averaging (non-
power-of-two sizes 24/48; byte-identical on exact folds, proven by
regenerating: icons.rs identical after cargo fmt — rustfmt re-wraps
the array, the generator emits raw rows — and app-32.png untouched),
plus an ICO writer (PNG-compressed entries, 16/24/32/48/64/128/256;
PIL-style all-PNG, Vista+ loader-legal, validated with icotool).

CI (release.yml layer job): llvm-rc provisioning. llvm-rc ships in
the `llvm-19` package (verified via Debian's llvm-19 filelist,
Ubuntu inherits); this slice's commit carries a self-contained
step (install llvm-19, symlink `llvm-rc-19` →
`/usr/local/bin/llvm-rc`), and the in-flight engine-deps block
symlinks it alongside clang-cl/llvm-lib — idempotent together,
order-independent. Local Fedora cross build needs nothing new
(clang provides /usr/bin/llvm-rc).

Verified end to end on this machine (cargo xwin build, engine
feature): exe grows ~40 KB, `.rsrc` present and structurally parsed
— 7 × RT_ICON (ascending PNG frames), RT_GROUP_ICON (104 B = 6 +
7×14), VERSION (608 B), MANIFEST (1 967 B); `© 2026 rhian-cs`
survives llvm-rc in UTF-16; asInvoker/PerMonitorV2/supportedOS
strings embedded. Gates: layer fmt --check, clippy -D warnings,
cargo test all green (13 core + 19 integration + 1 app + 4 goldens);
icons.rs/app-32.png byte-identical (area-average faithfulness
proof). No main-wire/server/client changes; layer stays 0.1.0,
packages stay 0.3.0.

## 2026-11-02 — Windows exe: console → GUI subsystem (no black terminal)

Maintainer report: on Windows the daemon opened a black console
window instead of just living in the tray. Cause: nothing asked for
the GUI subsystem — Rust binaries default to console, so Explorer
double-clicks and the autostart Run key each allocate a terminal
that stays open for the process's life (launching from a real
terminal masked it — the exe attaches to that terminal). The
VERSIONINFO/manifest slice cannot fix this: a manifest cannot
change the PE subsystem.

Fix: `#![cfg_attr(target_os = "windows", windows_subsystem =
"windows")]` at the top of `layer/app/src/main.rs` — Linux builds
unaffected; the tray is the whole Windows surface. `Tee::flush`
hardened to match `Tee::write` (stdout flush error ignored): with
no console, stdout is a dead sink and a propagated error would mask
the layer.log flush — the log file is explicitly kept (maintainer
requirement; stdout tee stays for Linux).

Trade-offs, accepted by direction: `layer.exe --help`/`--version`
print nothing on Windows (GUI processes don't inherit the parent
console — CLI use stays a Linux/dev concern); the pre-logging fatal
eprintln! paths (state dir, runtime build) are invisible on Windows
GUI; ctrl_c() never fires without a console — tray Quit is the exit
path there (`--no-tray` on Windows now has no in-band exit;
headless remains a Linux thing).

Verified: `file` on the xwin-built exe flips `(console)` → `(GUI)`
(static CRT + embedded resources intact, 9 sections); gates green —
layer fmt --check, clippy --workspace --all-targets -D warnings,
cargo test --workspace (1 app + 13 core + 19 integration + 4
goldens). No wire or protocol changes; layer stays 0.1.0.

## 2026-11-02 · v0.3.1 released: the Audio Layer, working

Maintainer-directed release of everything since the v0.3.0 tag
(`b803985`, `1f7ab6f`, `c20a1d5`, `60547a8`, `1652698`): Windows
first-run fixes (static CRT — no VC++ redistributable; MessageBoxW
pairing), the server CSP loopback allowance (without it the
release's own server blocked the layer probe), exe hygiene
(VERSIONINFO/brand icon/manifest via winresource), the GUI
subsystem (no console window), and the layer-job clang-19 CI fix.
v0.3.0 left untouched (maintainer call) — it stands as the
AppImage-only release; layer users go to 0.3.1.

All seven package.jsons at 0.3.1; layer Cargo stays its own 0.1.0
(the protocol number governs); curated notes at
`.github/release-notes/v0.3.1.md`; tag v0.3.1 on the release
commit — the pipeline runs its full four jobs, the layer job on
the fixed ubuntu-24.04/clang-19 combo, first time it carries the
layer binaries for real.

Gates on the release tree: server 198/198, client 417/417,
desktop 70/70, typecheck + lint PASS (pre-existing warnings
only), layer cargo fmt/clippy/test green, browser e2e 10/10 and
desktop e2e 3/3 re-run (the CSP header rides every page the
suites load). Full CI pre-flight in an ubuntu:24.04 container:
both engine builds green, the .exe verified GUI-subsystem with a
populated .rsrc. The Docker image is required for layer users
this time (CSP fix); no npm dependency changes since the v0.2.3
audit-clean tree.

## 2026-11-02 · v0.3.1 addendum: the packaging lesson; assets completed manually

The v0.3.1 tag run (`41497391896`): the clang-19 fix held —
gates, both engine builds green — but the job died one step later,
in Package and upload: `(cd dist/windows && zip -qr "../$windows"
.)` wrote the zip into dist/ while the tarball lands in CWD, so
the CWD sha256sum on the zip failed under bash -e. That block had
never executed before — the layer job's first-ever run (v0.3.0)
died at the build step — and the ubuntu:24.04 container
pre-flight replicated the builds, not the packaging. Fixed on
main: `zip -qjr "$windows" dist/windows` (flat archive, written
in CWD, matching the tarball; the full packaging block verified
verbatim locally with dummy payloads before trusting it).

Completion (maintainer call, Route B — no tag surgery): both
targets built on the maintainer's Fedora machine from the tag's
tree (layer/ identical to `630fbfa`), packaged with the fixed
block, exe re-verified (GUI subsystem, populated .rsrc), and the
four layer assets uploaded into the existing v0.3.1 release via
`gh release upload`. The v0.3.1 tag keeps the broken line as
history; main carries the fix. Release complete: AppImage + sha,
layer tar.gz/zip + shas.

Pre-flight lesson recorded: replicate the whole job script —
compile steps and packaging alike — not just the compiles.

## 2026-11-02 · layer shares were video-only: the feeder never got the bridge

Found live against the deployed instance (the maintainer paired
the origin via `--allow-origin` and shared Spotify — video came
through, audio didn't). Root cause: the picker and the feeder
used different bridges. `RoomLive` built the picker from the
connected layer (`useAppAudioChoice(shellAudio ?? layer.bridge)`),
but at Start time only `audio.selection` rode down to
`startScreenShare`, whose default feeder was
`createDesktopAudioTrack(deps.audio!)` with no bridge — and the
feeder's fallback is `desktopBridge()`, the **Electron** bridge,
`undefined` in a plain browser. Early `return null`, the one
unlogged failure path in a module whose policy is "loudly
logged": zero `[desktop-audio]` console lines, no `Capturing` in
the tray log (the daemon never saw a `select` — the feeder owns
sending it), share proceeded video-only by design.

Fix (one slice, all client): the bridge now threads the whole
way — `RoomLive` names `audioBridge` once (picker AND start),
`useScreenShare`/`startScreenShare` deps carry
`bridge?: AppAudioBridge` (new `ScreenShareStartDeps` type;
pure passthrough otherwise), and the default feeder builds as
`createDesktopAudioTrack(selection, { bridge })`.
`createDesktopAudioTrack` now warns on a selection with no
bridge instead of returning silently. Tests: the threading
pinned at the seam that broke (shareClient: default feeder
receives `{ audio, bridge }`, never built without a selection —
desktopAudio mocked), the passthrough in useScreenShare, and the
no-bridge warn in desktopAudio (the old test asserted the
silence). Client suite 420/420 (3 new), typecheck + lint green
(pre-existing warnings only). No wire, protocol, or server
changes; all packages stay 0.3.1.

Parked for the layer redesign (maintainer call — two known
warts, untouched here): (1) the `/health` CORS gate makes
first-contact pairing unreachable from browsers (probe needs the
allowlist the pairing dialog would populate — chicken-and-egg;
`--allow-origin`/allowlist.json is the only working pair path);
(2) every tab auto-connects the single-client daemon on room
entry (remembered intent), so a viewer tab can win the slot and
the sharer's picker silently disappears — the layer slot should
be held by the share flow, not room visits.

## 2026-11-02 · layer connect is click-only; the busy refusal gets a name and a retry

The second parked wart, closed (maintainer direction): every tab
auto-connected the layer on room entry (remembered intent + granted
permission), so tabs raced for the daemon's single client slot — a
viewer tab loading first would silently win it and the sharer's
picker would vanish. Connecting now happens ONLY inside the share
flow: `useLayerAudio` lost the auto-connect and the
remembered-intent storage entirely (mount = permission read for
copy, unmount = hang up); opening the pre-share dialog kicks an
idle layer (the Share/Try-again click IS the LNA gesture — a
kick-once ref, so a cancelled connect isn't re-kicked by re-render);
the dialog's Connect button remains the post-cancel entry.

The daemon's single-client refusal is now a first-class state:
`layer busy: another client is connected` (matched verbatim as
`LAYER_BUSY_MESSAGE`, pinned in the protocol golden fixture and
mirrored Rust/TS — the literal predates this change and the
installed 0.1.0 daemon already sends it, so no daemon rebuild is
needed and no protocol bump) maps to a new `busy` connection state:
the bridge closes its side silently (the refusal's own close is not
a "dropped" failure) and the dialog names it — "already connected
in another tab or window" — with a retry. `absent` and `denied`
gained retry buttons too (click-only connecting removed the de
facto page-load re-probe; a daemon started late is one click away
again), and the Settings card reports busy with a retry.

Gates: client 424/424 (5 new: busy mapping + retry-from-busy in the
bridge, open-kick/cancel-still-works/busy-retry/absent-retry in the
dialog, busy in the card; the three remembered-intent hook tests
deleted with the feature), typecheck + oxlint green (pre-existing
warnings only), layer cargo fmt/clippy/test green (goldens 4→5, the
busy integration test tightened to the exact literal). No wire or
protocol changes; all packages stay 0.3.1, layer Cargo 0.1.0.

Still parked from the redesign list: the `/health` CORS-gate
chicken-and-egg for first-contact pairing (`--allow-origin` /
allowlist.json remains the only working pair path).

## 2026-11-02 · pairing redesigned: hand-added origins, no network prompts

The last parked wart, closed (maintainer direction): pairing is now
ALWAYS the human's call, made locally. The tray's Allowed sites
submenu gained **Add site…** — one input dialog (zenity --entry /
kdialog on Linux; on Windows a classic dialog built from an
in-memory DLGTEMPLATE, because MessageBoxW has no input flavor and
TaskDialog needs a manifest — the AL4 lesson), the paste is parsed
by `origin_from_url` (new in core, unit-tested: full URLs and bare
origins, http/https only, no userinfo, IPv6 bracketed; malformed →
error dialog, nothing saved) and allowed (persisted, idempotent).
No user ever needs --allow-origin/allowlist.json again — the flag
stays as the headless/automation path.

The network side: `/health` is now CORS-open to any origin (the
body was already tenant-proof — name + versions; presence leaked
via the WS port anyway) so the probe distinguishes "not installed"
from "not allowed"; an unknown origin's WS completes the upgrade,
is told the pinned `LAYER_NOT_ALLOWED_MESSAGE` ("origin not
allowed" — mirrored in shared/src/layer.ts, golden-pinned, exactly
the LAYER_BUSY_MESSAGE pattern) and closed — busy-style, so the
client names the state instead of guessing at a dead socket. The
client's new `not-allowed` state says "add it from the tray, then
try again" with a retry, in both the share dialog and the Settings
card.

Deleted outright (no dead code): the pairing machinery —
`PairingPolicy` trait, `DialogPolicy`, `pairing.rs`, the `Pending`
tray state, the minutes-long pairing-window timeout (the socket's
one `connectTimeoutMs` now backstops open AND welcome), and every
"if the daemon shows a pairing prompt…" sentence (dialog, Settings
card, docs). The third-party dialog-spam surface dies with it: a
site you visit can at worst cause a log line and a refused socket.

Gates: layer fmt/clippy/test green (lib 15 with the two parser
tests, integration 18 — the pairing-policy and pending-knock tests
replaced by the not-allowed-refusal and manual-add-persists rows;
goldens 6 with the new literal) and the app cross-checked clean on
x86_64-pc-windows-msvc (Win32_UI_Controls feature dropped —
everything the dialogs need lives in WindowsAndMessaging). Client
428/428 (not-allowed mapping + retry in the bridge, dialog and
card rows, the pairing-window test reworked as the connect clock),
typecheck + oxlint green. No protocol change: the wire is
byte-identical, all packages stay 0.3.1, layer Cargo stays 0.1.0
— the installed 0.1.0 daemon already sends the exact refusal this
build pins; a daemon rebuild is only needed for the tray's Add
site… itself.

## 2026-11-02 · Windows first-click fallout: deaf tray pump, CWD state dir, dialog via PowerShell

First real click-test of the Windows tray (during the pairing-
redesign test pass) exposed that the AL4 tray had never actually
worked there — the icon rendered, nothing responded, Quit included.

**The pump peeked but never dispatched.** tray-icon on Windows
needs its creating thread to run a Win32 message loop; ours called
PeekMessageW(PM_REMOVE) + TranslateMessage and no DispatchMessageW
— every click was removed from the queue and dropped before the
window procedure could see it (a stranger's restic-ui hit the
identical bug). One-line fix. Cargo check never catches this: it's
runtime-only, and the Linux backend (ksni/D-Bus, no message loop)
is what every local test exercised.

**The state dir was the CWD on Windows.** default_state_dir parsed
XDG_DATA_HOME/HOME by hand; HOME doesn't exist on Windows, so the
allowlist and layer.log landed in `.\amphitheater-audio-layer`
relative to wherever the exe launched — confirmed in the live log.
Replaced with the `dirs` crate (the standard tool, one new
dependency, this entry is its justification): XDG on Linux
(unchanged), `%APPDATA%\amphitheater-audio-layer` on Windows.

**The hand-rolled DLGTEMPLATE input dialog is deleted** (rule 3 was
right; ~200 lines → ~90). Windows Add site… now shells out to
PowerShell showing the VB runtime's InputBox — the exact twin of
the Linux zenity/kdialog design (constant strings, PS-quoted; no
injection surface, `-NoProfile -STA`, CREATE_NO_WINDOW so no
console flashes). Notices (bad paste, About) stay MessageBoxW.
Survey that ruled out alternatives: native-dialog and rfd have no
input dialogs; tfd is a reimplementation; the inputbox crate uses
this same PowerShell trick under the hood but its Linux backend
drops kdialog — ours keeps it. Known papercut to watch in testing:
a spawned dialog can open behind the browser (the inputbox crate
forces TopMost for that reason); VB InputBox generally fronts —
if not, the PS one-liner grows into a six-line WinForms form.

Gates: layer fmt/clippy/test green, x86_64-pc-windows-msvc check
green. Linux behavior byte-identical (zenity path untouched, state
dir unchanged). Windows re-test needed: rebuild the exe, taskkill
the old instance, run — then Quit/Add site…/Open logs all live,
and state moves to %APPDATA% (re-add the site once, or copy the
old `.\amphitheater-audio-layer\allowlist.json` there).

## 2026-11-02 · add-site Windows, round 2: visible dialog, logged flow

The pump fix brought every menu item back (maintainer-verified:
Quit, Open logs — and the state dir landed in %APPDATA% as
intended). Add site… stayed silent: no dialog, and the log said
nothing — because the whole dialog path only logged at debug/warn,
so a PowerShell failure was invisible (rule 6 violated: a silent
flow is an undebuggable flow).

Two changes. First, instrumentation: the Add-site flow now narrates
every hop at info — request received (proves dispatch), dialog
tool spawned, dialog answered (stdout byte count) / exited-with-
stderr / failed-to-spawn / nothing-entered, then the parse verdict
and the allow result; unrecognized menu ids warn instead of
vanishing; Open logs and About log too. Whatever breaks next, the
log says where.

Second, the dialog itself: the VB InputBox one-liner is replaced
by add-site.ps1 — a static WinForms form embedded with
include_str! and run whole as the -Command argument (the
inputbox-crate pattern): TopMost so it cannot open behind the
browser (a leading suspect for "nothing happened"), Accept/
CancelButton semantics via DialogResult so there are no event
handlers to wire, no quoting at all because nothing crosses the
process boundary (the prompt text lives in the script; the Linux
zenity text stays a const — noted as a mirror pair). Suspects for
the original silence remain on the table until the next Windows
run distinguishes them: PowerShell erroring out (now visible in
the log via stderr) vs. a dialog opening unseen (now impossible:
TopMost) vs. dispatch (now proven/refuted by the first log line).

Gates: fmt/clippy/test green, x86_64-pc-windows-msvc check green.

## 2026-11-02 · v0.3.2 released: the Audio Layer's behavior pass

Maintainer-directed release of everything since the v0.3.1 tag:
`cae3c97` (CI layer-packaging fix — the v0.3.1 addendum lesson,
now on the first tag run that will actually execute the block),
`7c4e3c3` (install-linux.sh root resolution), `8b4a7aa` (layer
shares were video-only — the audio bridge threads to the feeder,
the client fix), `3c5dfe0` (share-flow-only connect; the busy
refusal named, with retry), and `ed69424` (pairing redesigned:
hand-added tray origins, network pairing deleted) with the
Windows tray fixes that redesign's click-test surfaced (pump
dispatch, `dirs` state dir, add-site.ps1 TopMost + full info
logging).

All seven package.jsons at 0.3.2; layer Cargo stays its own
0.1.0 (protocol still 1, byte-identical wire). Curated notes at
`.github/release-notes/v0.3.2.md`; tag v0.3.2 on the release
commit — the pipeline's four jobs run, the layer packaging block
for real for the first time.

Gates on the release tree: server 198/198, client 428/428,
desktop 70/70, typecheck + lint PASS (pre-existing warnings
only), layer cargo fmt/clippy/test green (1 app + 15 core + 18
integration + 6 goldens), browser e2e 10/10 and desktop e2e 3/3
re-run (the share-flow suites exercise the bridged feeder path).
No server changes — the Docker image is version alignment only;
dependencies unchanged since the v0.2.3 audit-clean tree.

## 2026-11-02 · autostart removed — Defender's !ml verdict on persistence

Trigger: Defender quarantined the layer exe on the maintainer's
test VM (Trojan:Win32/Bearfoos.B!ml), affected items naming both
the Downloads exe and the HKCU Run key the autostart toggle had
written — unsigned + zero-reputation hash + registered persistence
is the canonical !ml false-positive bundle. Maintainer decision
(expectations set first): remove the feature outright. A real
behavior change, not evasion — the daemon registers no persistence
at all now — but NOT a fix: signing + the Microsoft FP submission
remain the actual remedies, and future unsigned releases can still
trip !ml. UX cost accepted: the tray daemon is hand-started; power
users can drop their own shell:startup shortcut or XDG .desktop
entry.

Removed: app/src/autostart.rs (Run key + XDG desktop entry),
ToggleAutostart from TrayCommand and both tray menu backends,
Snapshot.autostart, the windows-registry dependency (autostart was
its only user), the README's Start-with-system bullet, and the
CONTEXT AL3/AL4 mentions. No protocol/client/server change.
Leftover user state is not migrated: anyone who had enabled
autostart keeps the Run key / .desktop (still pointing at the exe
path — it keeps booting the daemon); delete by hand if unwanted
(reg delete "HKCU\Software\Microsoft\Windows\CurrentVersion\Run"
 /v amphitheater-audio-layer, or
~/.config/autostart/amphitheater-audio-layer.desktop). The
affected population is the maintainer's own machines.

## 2026-11-02 · layer release: Windows ships the bare exe, zip dropped

Maintainer decision, follow-up to the exe-hygiene slice: the layer
job's Windows asset is now the exe itself
(`amphitheater-layer-<version>-x86_64-windows.exe`) plus its
sha256 — no zip wrapper. The SmartScreen/Chrome flags (see the
exe-hygiene entry above) hit the archive; a bare asset is one less
wrapper to reputation-check and one step fewer for the user.
`release.yml` "Package and upload" loses `dist/windows` staging and
the `zip -qjr` line (and its v0.3.1 path lesson comment — the exe
is now `cp`'d to CWD under the versioned name, same shape as the
tarball). Consequence accepted: the layer README no longer ships
with the Windows asset (it rode inside the zip); Linux keeps it in
the tar.gz, and docs/audio-layer.md remains the real documentation.
CONTEXT.md Release-pipeline section updated to match. Historical
release notes (v0.3.0/v0.3.1) intentionally still name their zips.
No rebuild needed; the change takes effect with the next tag.

## 2026-11-02 · v0.3.3 released: layer hygiene — no persistence, bare Windows asset

Maintainer-directed release of everything since the v0.3.2 tag:
`c187b56` (autostart removed outright — Defender's !ml verdict
on the unsigned + zero-reputation + Run-key bundle; the daemon
registers no persistence now) and `b6689ef` (the layer job's
Windows asset is the bare versioned exe + sha256; the zip
wrapper dropped after the SmartScreen/Chrome flags). No
protocol, client, server, or desktop change; the first tag run
to ship the bare-exe asset shape.

All seven package.jsons at 0.3.3; layer Cargo stays its own
0.1.0 (protocol still 1). Curated notes at
`.github/release-notes/v0.3.3.md`; tag v0.3.3 on the release
commit.

Gates on the release tree: typecheck + lint PASS (pre-existing
warnings only), server 198/198, client 428/428, desktop 70/70,
layer fmt + clippy -D warnings + tests green (15 core + 18
integration + 6 goldens = 39; the app crate's lone suite was
autostart's, deleted with the module). No e2e re-run — a
version-bump-only tree with no TS-side change since v0.3.2
(last e2e: browser 10/10, desktop 3/3 on the v0.3.2 tree). No
server changes — the Docker image is version alignment only;
dependencies unchanged.

## 2026-11-02 — Windows saw no playing apps: the local exe was a featureless gate build

Trigger: after the v0.3.3 tree, the maintainer's Windows machine
listed NO app as playing audio — the picker permanently at "No
apps are playing audio right now" while everything else (tray,
connect, welcome) worked. Not a code regression: the whole
detection chain audits clean (WASAPI EnumThreadMain → FFI
trampolines → AudioCore → server/session → client appFeed →
picker) and the v0.3.2→v0.3.3 diff touches none of it.

Root cause: the exe that had been copied to the machine was the
local cross-build at layer/target/x86_64-pc-windows-msvc/release/,
whose mtime is the c187b56 commit minute — that commit's gate
("the xwin cross-build compiles") ran WITHOUT --features engine
and silently overwrote the previously-good engine exe in the
shared target dir. A featureless build embeds the "built without
the `engine` feature — using the mock engine" warning (the string
is cfg'd out when the feature is on — strings told the two exes
apart) and runs MockEngine, whose default state is an EMPTY
source list: the daemon starts, connects, welcomes, and reports
zero sources forever. Exactly the symptom; nothing on the
machine to blame.

Verification + fix: rebuilt with the CI-shaped command (cargo
xwin build --release -p amphitheater-layer-app --features engine
--target x86_64-pc-windows-msvc — 14 WASAPI strings, 0
mock-fallback strings, size in the CI build's profile); the
v0.3.3 CI asset was pulled and checked too — real engine,
innocent. Either exe fixes the machine. One-glance confirmation
on a suspect install: %APPDATA%\amphitheater-audio-layer\layer.log
carries the mock warning at startup.

Lesson: a featureless compile-gate build is a working daemon with
a dead engine — a target/ artifact is not a trustworthy exe. Any
exe meant for a machine gets --features engine (the CI command
shape) or is copied out to a versioned dist path before a later
gate can clobber it.
## 2026-11-02 · layer menu icon gets the full-size brand logo

The Linux layer installer staged only the 32px tray derivative
(app-32.png) as the menu icon, so GNOME's app grid upscaled it
blurry — the desktop app's installer stages the canonical 512
logo, and the layer's entry had no full-size fallback.
install-linux.sh now stages BOTH sizes under the same hicolor
name (`amphitheater-audio-layer.png`: 32x32 from app-32.png,
512x512 copied from desktop/build/icon.png — the canonical
source gen-tray-icons.py already derives everything from, so no
new generated file to keep in sync), and picks up the desktop
installer's gtk-update-icon-cache guard (stale cache = GTK skips
unlisted icons). Missing-logo warning mirrors the missing-icon
one; menu behavior unchanged otherwise. Re-ran the script on this
machine (binary re-stage is a content no-op, running daemon kept
its inode); app-grid icon verified 512. Note for reviewers: the
desktop app itself was uninstalled from this machine earlier the
same session — unrelated to this change, script-only fix stands
alone.

## 2026-11-03 · layer: the origin gate answers before the version-mismatch talk

Audit finding (full Audio Layer security audit, this session): the
session endpoint completed the WS upgrade and sent the
`unsupported-protocol` talking refusal BEFORE the origin gate — the
one place a stranger got a structured, daemon-specific answer other
than the deliberately CORS-open /health body. Marginal leak ≈ zero
(health already tells everyone name+version+protocol), but it broke
the gate's clean invariant and produced a messaging bug: a stale
page from a not-yet-allowed origin heard "update the layer" when
the real state was "site not added in the tray".

session_endpoint now checks in this order: subprotocol family
(400, unchanged) → Origin present (403) → allowlist → version. The
not-allowed talking refusal is unchanged for offers that speak our
number; a mismatched offer from a not-allowlisted origin is a plain
403 (that frame was undeliverable anyway — the browser fails
subprotocol negotiation before reading it); the mismatch talk now
fires only for allowlisted origins, behavior-identical to before
for every gated client. No wire change, no protocol bump — old
daemons and pages interop across every intermediate state.

Tests: the v99 test now pre-allows its origin (it was silently
testing the ungated path); new test pins ungated mismatch → no
upgrade. This is audit fix 1 of 3; next: send timeout on the
session loop, then the bounded frame lane (memory-DoS fix).

## 2026-11-03 · layer: a parked send times out — the session loop can always observe control

Audit fix 2 of 3 (the memory-DoS series): every daemon→client WS
send now funnels through one 5s timeout (SEND_TIMEOUT in
session.rs — send_ws/send_text). A send parks indefinitely when
the peer stops reading (frozen tab, wedged TCP), and while parked
the session loop can neither drain frames nor observe control —
the single-client slot was held forever with nothing watching it.
The timeout converts a park into a failure the loop already knew
how to treat: teardown, untap, slot freed (CaptureGuard).

Prerequisite for fix 3 (the bounded frame lane): a reaped
session's StopAndClose can only be observed once the loop
un-parks, which is exactly what this timeout does. Alone it
already bounds each stall incident to ~5s of audio instead of
forever.

Test: a_client_that_never_reads_is_torn_down — flood big frames
at a client that is never read; teardown is observed daemon-side
(taps clear, a second client takes the slot). Lesson: the close
can't be asserted from the wedged client — READING it un-parks
the send and cancels the timeout; until_engine/connect_allowed are
the observation points (until_engine grew a budget variant for
this).

## 2026-11-03 · layer: bounded frame lane — a stalled reader is dropped and reaped

Audit fix 3 of 3, the memory-DoS fix. The dispatcher→session
channel was unbounded: engine callbacks must never block (they
cross the C/FFI boundary), so only the session loop's socket.send
applied backpressure — a client that stopped reading (frozen tab,
or an allowlisted-but-hostile site: connect, select-all, stop
reading) parked that send while the channel absorbed 384KB/s per
tapped source forever (~5GB/h at a few apps).

Registry now runs two lanes: control (capacity 16, try_send —
sources pushes/errors/stops; a loop too wedged to drain it is
SEND_TIMEOUT's territory) and frames (capacity 256 ≈ 1s at the
PipeWire quantum, try_send, lossy — live audio tolerates drops,
not queueing). send_frame tracks sustained fullness: a lane full
for REAP_AFTER (1s) reaps the session — one explanation to the
client (CLIENT_STALLED_MESSAGE, deliberately NOT a refusal literal
— a resumed tab reads "failed" with retry) then StopAndClose,
which the loop observes once the parked send times out (fix 2's
role in this design). Worst-case memory is the lane capacity by
construction. The session loop selects biased: control first, so a
stop is never stuck behind a frame flood. The engine→dispatcher
lane stays unbounded by design — its consumer's only work is a
try_send, so it never parks and can't accumulate (now documented
where the next reader will look).

No wire change, no protocol bump, no client change. Unit tests pin
the lane policy (brief fullness drops silently; sustained reaps
exactly once; a recovered reader restarts the clock); the
never-reads teardown test covers the end-to-end path through the
new lanes.

## 2026-11-03 · DR1 — release pipeline drops the AppImage; layer creates the release

First slice of the desktop removal series (plan at
`.scratch/DESKTOP-REMOVAL.md`, branch `desktop-removal`; series
decision: host mode parked on `auto-hosted`, bearer/clean-break
defaults per plan §2). CI-only: no code, no types, no suites touched.

`.github/workflows/release.yml`: the `appimage` job is deleted
(its filtered desktop-closure install went with it — `checks`
always ran the full install and is unchanged). Release creation,
which that job owned, moves into `layer`: a new "Create the
GitHub release" step between the layer gates and packaging — the
create is idempotent (`gh release view` first; an existing
release is left exactly as it is), keeps the curated-notes-wins
rule (`.github/release-notes/<tag>.md` over `--generate-notes`)
and the v0.1.0 flags-as-separate-words lesson, and runs WITHOUT
working-directory so the notes path resolves from the repo root
(every other layer step runs in `layer/` — a relative notes path
there would have silently missed the file and fallen back to
generated notes). `layer` now `needs: checks` only; its
permissions comment reads "gh release create + upload".

One deliberate ordering change: the release object now appears
only after the layer gates (fmt/clippy/test) pass — previously
appimage created it in parallel, so a red layer could leave an
empty release behind; now a red layer means no release at all
(Docker may already have pushed by then, same exposure as the
old appimage-after-docker ordering — noted, accepted).

Header prose updated (three jobs; the upstream-license sentence
now names only the layer's vendored engines as the public-flip
gate — the desktop build is leaving). CONTEXT Deployment
paragraph rewritten to match (layer creates the release; the
"desktop drives the artifact name" clause dropped with the
artifact); CONTEXT status gains the series line. YAML validated
by parse; the next tag run is the live proof.

Next: DR2 (delete the `desktop/` package + workspace/scripts/
e2e-desktop wiring + the layer icon-source move).

## 2026-11-03 · DR2 — the desktop package is deleted

Second slice of the desktop removal (plan in local scratch). The
entire `desktop/` Electron shell leaves the repo: main/preload/
protocol/CSP/navigation-guard/devFallback/pwNodeProps, the
relay-derived `src/relay/` (displayCapture, appAudio + ATTRIBUTION)
and the vendored `vendor/relay-audio/` runtime with its committed
`dist/` + guard test, tokenStore (audit L1's safeStorage vault),
audioBridge, the 12-file test suite (70 tests), electron-builder
config, install script, THIRD_PARTY_NOTICES.txt, and the 512 build
icon. The pnpm workspace is now Relay-derived-free; the license
gate moves to the layer binaries alone (their vendored engines).

The layer's icon generator depended on the doomed package
(`SOURCE = layer.parent / "desktop" / "build" / "icon.png"`), so
the 512 source moved FIRST, to `layer/brand/icon-512.png` — the
generator re-pointed, regenerated, and cargo-fmt'd: the committed
artifacts (`icons.rs` pixel data, `app-32.png`, `app.ico`) are
byte-identical, only the generated header line now names the new
source. The regenerated-before-formatting diff also confirmed the
script's rustfmt dependence (the house regen recipe is "run the
script, then cargo fmt" — CONTEXT says so and it matters).

Wiring pruned: workspace `desktop` entry + `electron` allowBuilds +
`electron-winstaller` ignored-deps; root scripts `dev:desktop`,
`dist:linux`, `install:desktop:linux`, `test:e2e:desktop` (the
`licenses` script drops its desktop half — server only now); e2e's
`playwright.desktop.config.ts` + `desktop.e2e.ts` + `e2e:desktop`
script + `electron`/plain-`playwright` devDeps (browser tests only
ever imported `@playwright/test`); the `.gitignore` vendored-dist
negation + `desktop/release/` rules. Fresh install regenerates the
lockfile (−214 packages). The client still compiles untouched by
design — its desktop branches never fire in a browser (the bridge
is `undefined`); they die in DR3–DR5. `e2e/webServer.ts` comment
updated (it booted both suites once).

Gates (DR2 tree): typecheck PASS, lint PASS (warnings pre-existing),
server 198 + client 428 green, browser e2e 10/10. CONTEXT: desktop
row deleted, shape paragraph + Instance/Host-mode concepts +
hard-limits line + brand-assets + attribution + Running&developing
updated, DR status line extended (Task 10 host mode PARKED — the
built HM slices live on `auto-hosted` as the archive).

Next: DR3 — client instance/auth model collapses to browser-always
(the auth join token dies; the ROOM4 resume token stays).

## 2026-11-03 · DR3 — the client instance/auth model collapses to browser-always

Third slice of the desktop removal. The client stops being two
clients: every desktop-only branch around "which server do I talk
to" is deleted, and the browser path — same-origin always — becomes
the only path. (Plan regroup, noted for review: the instance UI
deletion moved from DR4 into this slice — the model and its
renderers are one topic; DR4 keeps the remaining shell-isms:
About notices, the shell version line, the boot log, leftover
i18n.)

`src/instance.ts` (383 → 47 lines): same-origin plumbing only —
`apiFetch` (byte-identical passthrough, exact-arity pinned) and
`wsUrlFor` (ws/wss mirrors the page). Gone: normalizeInstanceUrl,
the audit-L2 insecure-origin predicate, the instance/MRU storage
(`amphi.instance`, `amphi.instances` — no migration, the keys just
stop being read; browsers never wrote them), the safeStorage token
vault + L1 legacy migration + `amphi.authToken.*`, the health
probe/verdict, `connectInstance`, and `httpUrlFor` (the leave
beacon inlines its relative path — a function returning its
argument verbatim was noise).

Join identity: `useRoomSocket` no longer awaits a vault token —
the async-IIFE-before-socket structure dissolved with it — and
`connectToRoom`/`openRoomSession` lost the auth `token` parameter;
the join frame never carries it. **The ROOM4 resume token is
untouched** (it rides `opts`/welcome rotation, a different
mechanism entirely — the one trap this slice existed to avoid).
`auth.ts` is single-branch: no baseURL hack, no customFetchImpl
threading, no post-signOut token drop. `displayName.ts` loses
per-instance namespacing — the historical bare `amphi.displayName`
key is the only key (browser storage is origin-scoped already).

UI: the first-run/offline picker gate in `App.tsx`, the picker and
chooser components, and ChangeInstanceButton are deleted; the
Landing's foreign-link notice stays (a browser can still paste a
foreign link — it just can't act in-page; the Add-instance button
and the probeFailed notice went), the unreachable-error rows are
plain copy everywhere; Settings renders the layer card
unconditionally (its `!desktop` guard was the last desktop toggle
there); Navbar/RoomHeader derive origin from `window.location`.

i18n: 31 keys pruned (the `picker` namespace + 4 stragglers —
typed keys mean typecheck vets every survivor). Tests: instance
suite rewritten to the same-origin surface (Request passthrough
needs an absolute URL under undici — relative URLs never parse in
a Request there), auth suite single-branch, roomSocket's L3
bearer test and token argument gone at every call site, Landing's
desktop describes replaced by one browser error test, Settings'
chooser describe deleted, displayName's per-instance describe
deleted. 45 client tests went with the model.

Gates (DR3 tree): typecheck PASS, lint PASS (warnings
pre-existing), server 198 + client 383 green, browser e2e 10/10
(the authed room flow exercises the cookie join end to end).
CONTEXT: client row (picker sentence, vault-await, apiFetch
description), Instance concept, Testing paragraph, gate counts,
DR status line.

Next: DR4 — About's desktop notices + version line, credits
cleanup, main.tsx boot log, comment touch-ups.

## 2026-11-03 · DR4 — About goes web-only; the last shell-isms leave the UI

Fourth slice of the desktop removal, small by design (the instance
UI moved into DR3 at review). The About page loses every
bridge-shaped surface: the `getDesktopNotices` fetch + its
details section, the `about.versionDesktop` two-line (the page
always shows the plain version), and the curated-credits block —
which took `client/src/about/credits.ts` with it: both entries
(Electron & Chromium, Relay-derived modules) were `desktopOnly`,
so with the shell gone the layer had zero web-side entries and
the file was the dead weight it described. `main.tsx` drops the
shell boot log. i18n: `about.versionDesktop` + `about.notices`
pruned. Comment touch-ups: joinInput (the foreign notice has no
in-page action anymore), ShareControls/RoomHeader ("app audio",
not "desktop app audio" — the picker is bridge-generic).

Tests: the desktop About case (shell version, bridge notices,
curated credits) deleted; the web case lost its now-impossible
absence assertions ("no shell text" can't fail when the code
can't render it) and just pins version + fetched licenses.
Client 383 → 382.

Gates (DR4 tree): typecheck PASS, lint PASS (warnings
pre-existing), server 198 + client 382 green, browser e2e 10/10.
CONTEXT: attribution section (curated layer + notices bridge
gone), DR status line, gate counts.

Next: DR5 — per-app audio: the layer becomes the only bridge
(`media/desktopAudio.ts` and RoomLive's shell sourcing die,
`desktop.ts` itself finally goes).

## 2026-11-03 · DR5 — per-app audio is layer-only; the client forgets shells exist

Fifth slice of the desktop removal. `RoomLive` sources
`layer.bridge` alone (the `shellAudio ?? layer.bridge` precedence
and `platform === "linux"` check are gone), `defaultCapture`
requests `audio: true` unconditionally (the video-only-shell
branch died with its reason — Electron's getDisplayMedia had no
screen audio on Linux), and `src/desktop.ts` + `desktop.test.ts`
+ `testing/fakeDesktopBridge.ts` are deleted: no client code
reads `window.amphiDesktop` anymore.

**Plan divergence, flagged for review:** the plan said "delete
`media/desktopAudio.ts`", but that file was never the shell's
adapter — it is the generic PCM→worklet feeder the *layer* path
reuses by design (layerBridge.ts surfaces as an AppAudioBridge so
"useAppAudioChoice and the feeder work unchanged in a plain
browser"). Literal deletion would have broken layer audio.
Instead it was renamed `media/appAudio.ts` with `createAppAudioTrack`
(+ `AppAudioTrack`/`AppAudioDeps`, log tags `[app-audio]`), the
bridge parameter made required, and the `desktopBridge()` fallback
deleted — which is what the plan's line *meant*: nothing
shell-shaped remains. The "selection without a bridge" wiring-bug
guard moved to shareClient (now `deps.audio && deps.bridge` builds
the feeder, else a loud video-only warn — the loudness survives).

The feeder's fake in its own test slimmed from a full DesktopBridge
to the AppAudioBridge surface (the layer's shape). shareClient
tests: mock re-pointed at `./appAudio`, the shell defaultCapture
case deleted (audio is always true now), and a new
selection-without-bridge warn case pins the moved guard.
ShareAudioPicker/useAppAudioChoice comments re-pointed at the
layer ("the layer's boot enumeration", "a connected Audio Layer").
The upstream attribution header on the feeder survives the rename
verbatim (derived from the predecessor's createDesktopAudioTrack —
rule 5). Client 382 → 380.

Gates (DR5 tree): typecheck PASS, lint PASS (warnings
pre-existing), server 198 + client 380 green, browser e2e 10/10.
CONTEXT: share-dialog copy (picker gate = layer), DR status line,
gate counts.

Next: DR6 — the server contract (bearer plugin, set-auth-token,
DESKTOP_ALLOWED_ORIGINS + CORS, the join-token path) + shared
`JoinMessage.token`.

## 2026-11-03 · DR6 — the server contract dies: cookie-only auth, one origin model

Sixth slice of the desktop removal, cross-package by design (one
topic: the auth contract the shell needed). Better Auth loses the
`bearer()` plugin (no non-cookie client exists); trustedOrigins
keeps only the dev Vite origins + env extras. `routes/auth.ts`
forwards Better Auth's response verbatim again — the M2
set-auth-token gate (the audit finding that had it stripped for
non-handoff origins) dies with the header that justified it: the
plugin no longer emits the header at all. `origins.ts` loses
DESKTOP_ALLOWED_ORIGINS and isTokenHandoffOrigin; CORS loses the
desktop origins + exposedHeaders (nothing cross-origin needs to
read a response header anymore — pinned by test so a future plugin
can't silently reintroduce exposure); the ws origin gate loses its
app://shell branch; `wsJoin.ts`'s identityHeadersFor collapses to
the cookie road and the resolver type tightens to `{ cookie }`;
shared `JoinMessage.token` is deleted (parser included) — protocol
STAYS v5 per the plan's decision: the field was optional and
browser-unused in practice, no bump, no skew handling.

A probe pinned better-auth's actual behavior before tests claimed
it: better-auth's origin check does NOT 403 the app://shell scheme
(a sign-in POST with real credentials returns 200 + session
cookie). The retirement is therefore pinned where it is real —
CORS gives app://shell no grant, the ws origin gate refuses the
upgrade (1008, replacing the old "admits app://shell" test), and
no sign-in ever carries set-auth-token. `.env.example` loses its
"desktop origin ships in code" sentence.

Tests: bearerAuth.test.ts deleted with its subject (10 tests —
the whole bearer chain + M2 gate table); cors.test.ts rewritten
around the Vite origins + the three retirement pins above;
wsJoin's unit table goes cookie-only; ws.test.ts's account joins
ride the session cookie (joinRoom helper: `{ cookie?, resumeToken?
}` opts replace the positional token), the stale-credential case
becomes a stale cookie, and the two-frames test keeps its real-DB
async gap through the cookie road. Server 198 → 188.

Gates (DR6 tree): typecheck PASS (all packages), lint PASS
(warnings pre-existing), server 188 + client 380 green, browser
e2e 10/10 (the admin pane exercises the cookie path end to end).
CONTEXT: status banner (3f gone), server row (auth family + ws
seam), DR status line, gate counts.

Next: DR7 — shared contract burial (desktop.ts → appaudio.ts,
DesktopBridge deleted, exports map re-point).

## 2026-11-03 · DR7 — shared contract burial: desktop.ts → appaudio.ts

Seventh slice, pure mechanics (typecheck-proven rename).
`shared/src/desktop.ts` is now `shared/src/appaudio.ts`; the
exports map entry follows (`./desktop` → `./appaudio`, dist paths
included); stale `dist/desktop.*` removed. `DesktopBridge` and its
`declare global` `window.amphiDesktop` typing are deleted — nothing
has imported the type since DR5, and nothing reads the window flag
either; the file keeps only the provider-agnostic surface:
`AppAudioBridge` + `DesktopAudioApp/Selection/Frame` (names kept —
they are the layer's wire vocabulary; renaming types would be
churn without a design win, and DR7 is the mechanics slice).
Headers/comments rewritten to say "the Amphitheater Audio Layer
implements this; the Electron shell once did" instead of
describing a live preload bridge. All 16 importers re-pointed
(the plan's list of four was stale — every media/* and layer/*
audio file imports the module). `shared/src/layer.ts`'s internal
import + its history note follow. No wire, no Rust change; layer
untouched.

Gates (DR7 tree): typecheck PASS, lint PASS (warnings
pre-existing), server 188 + client 380 green, browser e2e 10/10.
CONTEXT: AL1 line, shared row, DR status line.

Next: DR8 — docs site, README, capture checklist, CONTEXT final
rewrite, HISTORY series entry, AGENTS.md rule 5/9 wording
proposal.

## 2026-11-03 · DR8 — the records catch up: docs, README, and the series closes

Eighth and final slice of the desktop removal — prose only, no
code. `docs/desktop.md` is deleted; the nav's "Desktop" group
becomes "Extras" holding the Audio Layer alone. usage.md re-anchors
on the layer: the browser asks for capture (no shell aside), the
app-audio choice appears "when the Audio Layer daemon is
connected", and the tip block sells the layer, linking its page.
audio-layer.md's intro stops calling itself "the browser-side twin
of the desktop app's per-app audio" — it IS the per-app audio
path, with the retired shell as a parenthetical. architecture/
overview.md loses the mermaid desktop node and gains "the browser
is the client" (the layer is the one optional native companion);
screensharing.md's "In the desktop app" section becomes "In the
Audio Layer". README: the Linux-desktop bullet becomes a per-app
audio (Linux, via the layer) bullet, dev:desktop and the
@amphi/desktop filter mention are gone. The manual capture
checklist loses its 5a/5b/5c/AppImage sections — the Task 8
real-host deploy row buried among them was rescued into its own
section (it tests the Docker deployment, not the desktop).
CONTEXT: docs list (Extras), DR status line (series COMPLETE,
v0.4.0 pending), SPA sentence (DR1–DR8, no "pending DR3–DR7"),
mic rule ("browser or layer"), /api/health purpose (About card,
not a desktop handshake), publishing gate (Docker image + layer
artifacts, not AppImage downloads). Release-history mentions of
AppImages stay — they're what shipped, history is history.

AGENTS.md: maintainer approved the proposal in review — rule 9's
"no default desktop instance" clause is struck (the app it guarded
against no longer exists); rule 5 unchanged (the vendored
Relay-derived modules live on).

Gates: docs build PASS (dead-link check included), root build +
typecheck PASS, workspace tests untouched by prose (server 188,
client 380 from DR7 tree). Series landed as eight commits on
`desktop-removal`: DR1 c4fea2f · DR2 18e6583 · DR3 d1357cd ·
DR4 80c59c2 · DR5 109e737 · DR6 2437bc5 · DR7 1d408d4 · DR8 (this).

Next: tag v0.4.0 with curated notes (plan §6).

## 2026-11-03 · App-audio picker is checkboxes-only — the mode radios are gone

Maintainer-directed UX slice, one change. The pre-share dialog's
app-audio section for Audio Layer users drops the "No audio" /
"All apps" / "Choose apps" radios — the checklist IS the choice
now: checked apps are tapped, unchecked aren't, nothing checked
is no app audio (`resolveAudioSelection` maps an empty resolve to
`{ mode: "none" }`, so no feeder/AudioContext spins up and the
layer's frame lane detaches — exactly the old "No audio"
behavior, expressed by unchecking everything).

Shape: `ShareAudioMode` deleted; `ModeRadios` deleted;
`ShareAudioPickerProps` loses mode/onModeChange; the app list
renders unconditionally under the legend (still Refresh + the
"enumerating…" empty seat). `amphi.shareAudio` moves to v2
`{ picked }` — the migration carries checks forward ONLY from a
v1 "pick" choice; "none"/"all" had no durable checks (and "all"
has no checkbox equivalent — snapshotting current apps at
migration time is impossible from storage), so they start fresh.
No v0 bare form ever existed under this key (born v1 on the
layer), so the chain's first step throws → fallback. The layer
protocol is untouched: `select` mode "all" stays legal on the
wire (the daemon accepts it; this client just never sends it
anymore). i18n keys `room.live.share.audio.none/all/pick`
removed (typed keys made the removal a compile matter). Docs
untouched — usage.md and audio-layer.md already described
checkbox picking. Tests: shareAudio suite rewritten for the new
signature (+ migration case: pick carries, none/all drop),
ShareDialog/RoomStatus fixtures de-moded; client 380 green,
typecheck + lint green, prettier clean. No new dependencies.

## 2026-11-03 · v0.4.0 — the desktop-app discontinuation release

Version slice per plan §6: all six package.jsons move 0.3.3 →
0.4.0 together (root, server, client, shared, e2e, docs; the
lockfile records no workspace-own versions, so no churn there);
layer Cargo stays its own 0.1.0. Curated notes at
`.github/release-notes/v0.4.0.md` (wins over --generate-notes):
discontinued, AppImages keep working against servers ≤ v0.3.x and
are refused flat by v0.4.0 (origin gate + token hand-off gone),
per-app audio lives in the layer (unchanged, 0.1.0), Docker and
browser users unaffected, protocol still v5 — verified
PROTOCOL_VERSION = 5 in shared before claiming it in prose.
Server health's version line now reads 0.4.0 (pkg.version).

The release carries everything since the v0.3.3 tag: the DR
series above plus the post-DR share-dialog pair — `9ac1b13` the
app-audio picker goes checkboxes-only (entry above; the notes
gained its bullet) and `faeb679` the app-audio legend and Refresh
adopt the quality-label typography (cosmetic rider, no entry of
its own — folded here). Both are browser-side; wire, server, and
layer protocol ride unchanged.

The tag + push are the maintainer's action (rule 8): first tag
after DR1 validates the re-pointed pipeline (layer job owns the
GitHub Release, AppImage job gone).

## 2026-11-04 · v0.4.0 docker fix — the tag moves, not the number

The v0.4.0 run's docker job died 11 s in: `COPY desktop/package.json
desktop/` — DR2 deleted the package, but the DR series never touched
the Dockerfile (DR1 re-pointed the workflow, DR8 the docs; the
Dockerfile fell between the slices). Nothing broken published: the
build fails before push, so Docker Hub simply has no 0.4.0 (latest
stayed 0.3.3); checks and the layer job were green, and the GitHub
Release with its four assets stands.

Fix (maintainer-directed: repair v0.4.0 itself, no 0.4.1 — the
broken-tag-stands precedent is waived by the maintainer's call): the
Dockerfile drops the desktop COPY (e2e's manifest still rides for
workspace validation, comments updated); .dockerignore drops
desktop/release + desktop/vendor and its stale comment. Release
upload becomes idempotent — `gh release upload --clobber` — because
the re-run uploads the same four asset names into the existing
release (create was idempotent, upload wasn't; the overwritten
assets are functionally identical, layer source unchanged). Verified
locally before pushing: the image builds end-to-end and boots
(health reports 0.4.0, SPA serves, the secret guard refuses
secretless).

The v0.4.0 tag force-moves onto this commit; 65c4920 stands in
history as the original release commit.

## 2026-11-07 · layer connect: the LNA prompt is a click, never an ambush

The pre-share dialog's open auto-kicked an idle layer connect (the
share click's gesture was borrowed to satisfy Chrome LNA's
gesture requirement), so the local-network-access prompt fired the
instant Share your screen was clicked — mid quality-picking.
Maintainer-directed redesign: the Connect button is the only
gesture, and the whole prompt lifecycle is handled honestly.

- ShareDialog: the kick effect is deleted — the dialog opens with
  quality plus the Connect offer and never touches the daemon.
- LayerConnect: the probing copy is split — with the permission
  not granted it tells the user to accept the pending prompt
  (`layer.promptPending`); granted (and the WS phase past the
  probe) keep the plain Connecting note. The stale pairing-window
  comment died with its subject.
- layerBridge: the probe dep receives the permission state, and
  probeLayer's timeout is chosen by it (probe.ts:
  SILENT_PROBE_TIMEOUT_MS 1.5 s granted / PENDING_PROMPT_PROBE_
  TIMEOUT_MS 90 s otherwise — 1.5 s is shorter than a human
  reading a prompt). After an absent probe the permission is
  re-queried: a prompt denied mid-flight reads `denied`
  (site-settings remediation copy), never the misleading
  `absent` of a dead port.
- Firefox, verified against MDN's LNA page + bug 1989920:
  Firefox 150+ answers the same `loopback-network` query as
  Chrome, so the whole machinery works there unchanged;
  Firefox 147–149 (ETP strict since 147, rollout in 149) gate
  loopback with a prompt their Permissions API can't see —
  "unsupported", which now carries the promptPending copy while
  probing, the 90 s clock, and a hedged absent copy
  (`absentPromptHint`) because a decline is indistinguishable
  from a silent port there. probe.ts's "Firefox has no prompt
  machinery" docblock was wrong and is rewritten.
- docs/audio-layer.md reworded (the connect is the button, not
  the dialog's open); CONTEXT's client row follows. No wire,
  protocol, or daemon change. Client 386 green, typecheck + lint
  green (pre-existing warnings only).

## 2026-11-07 · granted users skip the Connect button; button renamed

Maintainer direction with the intent made explicit: the enemy
isn't the single-client race, it's the sus permission pop-up for
people who don't want the layer at all — while returning users
keep the convenience.

- ShareDialog: a granted-gated kick is back. A granted loopback
  permission can't prompt, so the dialog's open connects silently
  — one click per open (Stop connecting stays stopped via the
  kickedRef guard). Every other permission may hold a prompt
  behind it and stays behind the Connect click; a quality-only
  share remains one click on Start sharing, prompt-free.
- The button is "Connect to the Desktop Audio Layer" now
  (maintainer rename). The rest of the layer copy still says
  "Audio Layer" — left alone pending a maintainer call on
  sweeping it.
- docs/audio-layer.md + CONTEXT's client row follow. Client 388
  green, typecheck + lint green; no wire or protocol change.
- Cosmetic, maintainer-requested: the connect offer's "App audio"
  legend now matches the picker's — mb-1.5 spacing under it plus
  the dialog's section-heading typography; one legend key, one
  look.

## 2026-11-08 · v0.4.1 released: the layer connect prompt is a click

Single-slice release carrying the connect-UX work above (`4bd5c15`
— both 2026-11-07 entries plus the legend cosmetic). All six
package.jsons bumped together (root, server, client, shared, e2e,
docs; the lockfile records no workspace-own versions, so no
churn); layer Cargo stays its own 0.1.0. Curated notes at
`.github/release-notes/v0.4.1.md` (wins over --generate-notes).
PROTOCOL_VERSION still 5, layer protocol still 1; server health
reads pkg.version → 0.4.1. Records and versions only — no code
change. (The "no 0.4.1" in the v0.4.0 docker-fix entry was a
waiver for moving that tag, not a moratorium on the number.)

Gates measured on the release tree before tagging: server 188/188,
client 388/388, typecheck PASS, lint PASS (pre-existing warnings
only); e2e not re-run — a version-strings-and-records commit,
last green 10/10 on `4bd5c15`, this release's only code.

The tag + push are the maintainer's action (rule 8).

## 2026-11-30 · chat moves into scope (Task 13, CHAT0)

Maintainer direction: Amphitheater gets an ephemeral room text chat.
Chat was a binding non-goal in three places — rule 9, CONTEXT's
non-goals list, the docs' "Not a meeting tool" line — so the move is
recorded before any code exists (rule 3). Bookkeeping-only slice, on
branch `chat` (worktree `../chat`, cut from `5c7a8be`).

- Rule 9 and CONTEXT's non-goals list lose "chat"; recording,
  reactions and TURN stay out. CONTEXT's status line and the TASKS.md
  Task 13 stub point at the plan.
- Plan at `.scratch/CHAT.md` (CHAT0–5). Decisions taken with it:
  the protocol bumps to v6 (a new client→server frame is breaking
  against an older server, which would kick a new client on its
  first message); the panel docks right and shrinks the stage
  (Google Meet's in-call chat is the reference); Shift+Enter is a
  newline; 500 characters per message; the client keeps the newest
  10,000 messages and marks the top of the log once older ones were
  dropped.
- The user-facing docs still say "no chat" until CHAT5 ships the
  feature — docs never advertise what doesn't exist.
- Gates on the untouched worktree before any edit: typecheck PASS,
  lint PASS (pre-existing warnings only), server 188/188, client
  388/388. No code in this slice.

## 2026-11-30 · CHAT1 — the chat wire + server relay, protocol v6

The first code of Task 13: a `chat` frame goes up, `chat-sent` comes
back down to everyone in the room, author included — the echo is the
ack, there is no optimistic send. Design at `.scratch/CHAT.md` §3.1–3.2.

- `shared/protocol.ts`: `ChatMessage`, `ChatSentMessage`, both
  parsers, and `isValidChatText` + `MAX_CHAT_LENGTH = 500` — the
  display-name rule with a newline exemption (500 UTF-16 units = the
  textarea's `maxLength` unit, trimmed, `\n` the only control
  character; the client will turn tabs into spaces before sending, so
  a paste never costs a connection). `PROTOCOL_VERSION` 5 → 6: a v6
  client on a v5 server would be kicked on its first message, so the
  mismatch now surfaces at join as a clean upgrade error.
- Server: `handleFrame` admits `chat` (gate → limiter → dispatch
  ping → chat → media → rename); `relayChat` reads the sender's
  current name + visitor flag from the registry at relay time (a
  snapshot — renames never rewrite history), stamps `sentAt` from the
  connection's injectable clock, fans out to all. A seat that is
  already gone (a leave receipt removed it while the dying page's
  socket still had a frame in flight) is refused `invalid-state`
  instead of crashing. Debug log with metadata only — never the text.
- Fix while there: `isMediaClientMessage` was a deny-list ("anything
  but join and rename") that would have let `chat` fall into the
  media switch and vanish silently; it is now an allow-list by type.
- CONTEXT's `shared/` row said `PROTOCOL_VERSION = 3`; corrected to 6,
  with the chat frames recorded in the `server/` row too.

Tests: 17 new — parser pins (`protocolFrames.test.ts`: round-trip,
line breaks, the 500 boundary in units and emoji, blank / padded /
control characters, the `chat-sent` shape) and real-socket flows
(`ws.test.ts`: relay to author + witness with a frozen clock, exactly
one frame back and the socket still open, a rename shows on the next
message, account vs visitor stamps, oversize → invalid-message, chat
before join, the shared limiter at 21 frames, a gone seat →
invalid-state). Gates: server 205/205, client 388/388, typecheck
PASS, lint PASS (pre-existing warnings only). One gate catch: an
explicit generic on `nextFrameOf` passed vitest but failed tsc —
fixed before landing.

## 2026-11-30 · CHAT2 — chat plumbing on the client, no UI yet

The frames CHAT1 put on the wire now have somewhere to land: the
socket layer translates `chat-sent` into a log and sends `chat`, and
the hook exposes both. Nothing renders yet — CHAT3/4.

- `roomSocket.ts`: `onChat` handler, `chat(text)` on `RoomSocket`,
  and the retry loop's proxy (generation-guarded like every handler,
  so a superseded attempt's late frame never lands).
  `normalizeChatText` sits right before the wire on purpose: a frame
  the server refuses is FATAL (close 1008), so the client never sends
  one — CR/CRLF → LF, tab → space, every other C0 control character
  and DEL dropped (exactly `isValidChatText`'s refusal, mirrored),
  trimmed. What still fails is blank or over the cap, dropped locally.
- `roomState.ts`: `ChatLog = { entries, isCropped }`; `applyChatMessage`
  appends with `key = last.key + 1` — keys count across the cap where
  indices would not — drops the oldest past `MAX_CHAT_ENTRIES`
  (10,000) and latches `isCropped`; only a reset clears it.
- `useRoomSocket.ts`: `chatLog` state resets beside `setProducers([])`
  (room/identity change, manual retry) and deliberately NOT in
  `onJoined` — a resume blip keeps the reader's log. `RoomSession`
  gains `chatLog` and `chat`.
- The three `protocolVersion: 5` test fixtures now point at the
  constant (the bump left them green only because the client never
  compares).

Tests, 16 new: the reducer (arrival order, monotonic keys across an
injected cap, latch semantics, the 10,000 default, purity), the
socket (chat only while OPEN; the normalization table — tab,
CR/CRLF, NUL/BEL/ESC all become wire-legal; blank and over-cap
dropped locally; malformed `chat-sent` ignored; retry-loop
passthrough; a stale attempt's frame dropped), and the hook (collect
+ send, survives the reconnecting phase, resets on retry() and on a
room change). Gates: client 404/404, server 205/205, typecheck PASS,
lint PASS (pre-existing warnings only; the control-character regex
carries an oxlint disable, as the house does for intentional ones).

## 2026-11-30 · CHAT3 — the chat panel components, not yet mounted

The UI that a `ChatLog` renders into, built and tested but mounted
nowhere yet (CHAT4 threads it into the header and the two shells).

- `chatTime.ts`: the pure `formatChatTime(sentAt, now, locale)` —
  same local day → "2:32 PM"; another day this year → "Nov 30, 2:32
  PM"; another year → "Nov 30, 2025, 2:32 PM". Intl in the UI's
  language (§7 Q7): German reads "30. Nov., 14:32".
- `ChatEntryRow.tsx`: name with the roster's tags — `(visitor)` when
  the server says so, `(you)` on own lines — a `<time>` right-aligned,
  the text below in `whitespace-pre-wrap break-words`. Plain text:
  React escapes it, nothing is markup or linkified.
- `ChatPanel.tsx`: the shared body — a `role="log"` + `aria-live`
  list that follows the bottom only while the reader is within 40 px
  of it (a reader who scrolled up is never yanked down), the cropped
  marker as the first row once `isCropped` ("…keeps the last 10,000.",
  the cap formatted with `Intl` in the UI language), the empty-state
  line, and `ChatComposer`. "Now" comes from a `useSyncExternalStore`
  snapshot of local midnight — stable for the day, so no thrash and no
  midnight timer; reading `Date.now()` in render is impure, and the
  linter rightly said so (gate catch).
- `ChatComposer.tsx`: `<textarea rows={1} maxLength={500}>` + a Send
  button disabled on a blank draft. Enter sends and clears;
  Shift+Enter is the browser's newline; an Enter during IME
  composition does not send (`isComposing`, and Safari's `keyCode`
  229 — it fires compositionend first). The raw draft goes to
  `onSend`; normalization stays the socket's job (CHAT2).
- `en.json` `room.live.chat.*`: `title`, `placeholder`, `send`,
  `empty`, `cropped` — the five this slice uses; `label`, `unread`,
  `close` land with their consumers in CHAT4.

Tests, 21 new: `chatTime` (today / another day / another year, the
midnight boundary to the minute, German), `ChatPanel` (row content
and tags, plain text with the line break intact, date escalation,
the marker absent → present with the cap → localized, the empty
state, stick-to-bottom: follows, lets go when the reader scrolls up,
re-follows within 40 px — scroll metrics mocked on the element),
`ChatComposer` (Enter sends + clears, Shift+Enter does not, IME Enter
does not, blank never sends, the button's enabled state, the cap).
One testing-library note: this RTL version normalizes the DOM side
of `getByText` but not the matcher, so an expected string containing
`\n` never matches — assert `textContent` for exact line breaks.
Gates: client 425/425, server 205/205, typecheck PASS, lint PASS
(pre-existing warnings only).

## 2026-11-30 · CHAT4 — the mount: a toggle in the header, a dock or a sheet

The chat is reachable: a toggle beside the roster, open while the tab
lives, a red badge for the unseen, and the panel as a dock beside the
stage on desktop or a ~90% sheet on phones — both shells in this one
slice, so no interim commit hid the button on phones (rule 10).

- `useRoomChat.ts` (at the `RoomLive` level, so it outlives the
  `JoinedRoom` remount every reconnect blip brings): `RoomChat` =
  `log`, `you`, `isOpen`, `unseenCount`, `toggle`, `close`, `send`.
  Unseen is DERIVED, never counted in an effect: the newest entry's
  key minus the key latched when the panel last closed. Open means
  seen — even in a background tab — so arrivals while open never
  count; a seen key newer than the log's newest (the session reset
  the log) reads as zero. `send` is the session's `chat`.
- `RoomHeader.tsx`: `ChatButton` on the `Popover` button's look (its
  class string is now the exported `POPOVER_BUTTON_CLASS`),
  `aria-expanded`, a `bg-red-600` badge capped at 99+ while the
  accessible name says the exact count ("Chat — 150 unread") — the
  badge is `aria-hidden`, the name is the truth. Beside the roster.
- `useMediaQuery.ts` (beside `useStoredValue`): `matchMedia` +
  `useSyncExternalStore`, one `MediaQueryList` per query cached for
  the page's life. `JoinedRoom` asks it one question, `(min-width:
  640px)` — Tailwind's `sm` — and mounts `ChatDock` or `ChatSheet`.
  The shell is chosen by the query, never hidden with CSS: a shown
  modal `<dialog>` makes the rest of the page inert even at
  `display: none`. Crossing the breakpoint while open swaps shells;
  the state is the owner's.
- `ChatDock.tsx`: an `<aside aria-label="Room chat">` beside the
  stage, `w-80` capped at 45vw (the stage keeps half the width at
  640 px), title-only header — no X (§7 Q11): the button or Escape
  closes, an outside click never does. The stage + dock row wraps
  the existing stage `div` untouched.
- `ChatSheet.tsx`: the native `<dialog>` on the ShareDialog pattern
  (showModal on mount, `cancel` prevented and funneled to `close`,
  backdrop click = target === currentTarget), `90vw × 90dvh`, X with
  `aria-label` "Close chat". `p-0` with an inner flex column, so
  no padding zone masquerades as backdrop and the dialog keeps the UA
  `display: none` until opened.
- i18n: `room.live.chat.{label, unread, close}`.

**Q13 measured — the 10,000-row log in a real browser.** Harness: a
temporary Vite page rendering `ChatPanel` with N synthetic rows,
`flushSync` around the render, two `requestAnimationFrame`s to the
next frame, driven by the repo's Playwright Chromium 153 headless on
this machine; nothing of it is committed. First run, as CHAT3 had
left it: an append at the cap cost **~1,560 ms** (1,000 rows: ~100 ms;
mounting 10,000: ~2.1 s) — fifty times past the plan's ~30 ms bar
and its "tens of milliseconds" estimate. Two causes, both per row
per render: (1) `formatChatTime` built a fresh `Intl.DateTimeFormat`
per call — `toLocaleTimeString` is ~46 µs a call against ~0.7 µs
with a cached formatter, twenty thousand times per append; (2) every
row was an un-memoized component, so each append re-rendered all
10,000. Fixes: formatters cached per locale + options in
`chatTime.ts`, and `ChatEntryRow` under `memo` (entries keep their
identity across appends — the log only adds and crops — so a new
message renders exactly one row). After, production build:

| rows  | mount (one-off) | append at the cap, main thread | next frame |
| ----- | --------------- | ----------------------------- | ---------- |
| 1,000 | ~146 ms         | ~0.7 ms (max 0.9)             | ~33 ms     |
| 5,000 | ~450 ms         | —                             | —          |
| 10,000| ~650 ms         | **~4 ms (max 15 over 20)**    | ~70 ms     |

Heap ≈ 50 MB and 60k DOM nodes at the cap (6 per row), as the plan
estimated. Dev mode runs the same append at ~63 ms (dev React,
unminified) — 15× slower, and the reason to measure the build. The
one-off cost is mounting a log already at the cap when the panel
opens (~650 ms; negligible below a thousand rows). Verdict: the plain
keyed list stays — no `@tanstack/react-virtual`, no new dependency.

Tests, 27 new: `useMediaQuery` (reads the match, follows the query
live — a store change lands in a microtask, so `act` wraps the fake's
`setMatches` — resubscribes on a new query, unsubscribes on unmount),
`useRoomChat` (counts only while closed, a message present at start
is unseen, open clears and arrivals while open never count, counting
resumes from where it closed, a reset log isn't swallowed by an older
seen key, toggle closes), `RoomHeader` (closed / open / badged / 99+
with the exact name / 99 is the last number spelled out / the header
never renders the log), `ChatSheet` (opens itself as a modal on
mount, X / Escape-as-cancel / backdrop close, a content click does
not), `RoomStatus` shells (closed: no dock or sheet; desktop: an
`aside` beside the stage, no X, no dialog; phone: a dialog with an
X, no dock; crossing the breakpoint swaps shells with the log
intact; a draft from the dock reaches `send`; the dock closes on
Escape; the frozen room under the banner keeps the toggle). The
existing e2e suite (10/10) still passes against the new header and
layout, and a throwaway Playwright script drove a real two-peer room
through Enter-to-send, the badge, both shells, and Escape at 1280 /
900 / 640 / 359 — the screenshots read as designed (640: dock at
45vw, stage keeps the rest). Two e2e traps for CHAT5: a manual
`browser.newContext()` inherits the project's storageState unless
handed an empty one, and a deep-linked guest joins without a "Join"
click.

Gates: client 452/452, server 205/205, e2e 10/10, typecheck PASS,
lint PASS (pre-existing warnings only).

## 2026-11-30 · CHAT5 — the e2e that caught the badge, and the docs that say "chat"

The closing slice: the chat across the served build with a real
browser, and the first user-facing text to mention it. The e2e earned
its keep before it passed — it found a bug every unit test had
smiled at.

**The bug.** Two pages, the guest types while the admin's chat is
shut, and the admin's toggle should read "Chat — 1 unread". It read
"Chat". The frame had arrived (watched on the websocket), the log had
the row (the dock showed it once opened) — only the count was wrong.
`applyChatMessage` numbers keys from 0, and `useRoomChat` derived the
unseen as *newest key − key latched at the last close*, with 0 as its
"nothing seen". The first message of a session was keyed 0 and read
as already seen; three messages badged "2". The unit fixtures were
hand-keyed from 1, so they never met the real fold's first key; the
CHAT4 screenshot with "3" messages was read as a badge of 3 when it
said 2. Re-basing keys to 1 only moved the collision — after a reset
a fresh first message is keyed like the one just read.

**The fix.** Latch the newest *entry object* at close, not its key:
entries are immutable, the fold never rewrites one, and a reset mints
new objects even for a replayed key — identity cannot collide. A
latched entry that has since been cropped away means everything left
is newer: all unseen, which is the truth. `entries.lastIndexOf(seen)`
is a pointer scan, microseconds at the 10,000 cap, per `RoomLive`
render — not per frame. CHAT2's fold is untouched. The regression
test builds its log through the real `applyChatMessage`, fresh and
after a reset; the fixtures that hand-key now keep identity across
appends the way the fold does (a per-key ledger), with `freshLog` for
resets, and a crop case joined.

**The e2e** (`room.test.ts`, "a chat message badges a closed chat,
the reply lands, and a phone gets the sheet"): guest types, Enter
sends, the echo is the ack — the row is the guest's own, `(visitor)
(you)`; the admin's toggle is collapsed, named "Chat — 1 unread",
badged "1"; opening mounts the dock (no dialog, no X) with the row,
and the name is plain "Chat" again; the admin's reply lands in the
guest's open panel under "E2E Admin" with no visitor tag. A
360×740 context joins: its log starts EMPTY — chat is never replayed
to a late joiner, by spec, and the first draft of this test assumed
otherwise — opens the sheet (a dialog at 324×666, 90% of the
viewport, no dock), receives a message live, closes from the X, wears
"Chat — 1 unread" for a message that arrived shut, reopens, and
closes from a tap on the backdrop. Two e2e traps worth remembering: a
manual `browser.newContext()` inherits the project's storageState
unless handed an empty one (the admin would be "guest" too), and
`pkill -f` from a harness shell matches the shell itself.

**Docs.** `usage.md` gains a **Chat** section (where it sits, Enter /
Shift+Enter, 500 chars of plain text, the badge and its 99+ cap with
the exact count for screen readers, ephemeral by design — reload
empties it, late joiners see nothing earlier, 10,000 kept per tab
with one honest marker, the server logs that a message went through
and never what it said — and a "not a backchannel" tip: no direct
messages, everyone in the room reads everything). The "Not a meeting
tool — no chat" line in `what-is-amphitheater.md` now says what it
always meant: no hand-raise, no grids of faces, no scheduled
anything — the chat is a side channel for "look at the top-left",
gone when the room is. A README bullet. The docs never advertised the
feature before this slice; now that it exists, they do.

Gates: client 454/454, server 205/205, e2e 11/11, typecheck PASS,
lint PASS (pre-existing warnings only).

## 2026-11-30 · CHAT6 — the dock resizes by its edge

Maintainer's ask after the review pass: make the chat expandable by
drag. The desktop dock gains a window splitter on its inner edge; the
phone sheet stays at 90% — nothing to drag on a 360 px screen.

- `chatDockWidth.ts` (pure): floor 240 px, ceiling 45% of the
  viewport — the same cap the fixed dock's CSS had, so the default
  (320) looks exactly as before at every width and the stage always
  keeps the majority; arrow keys move the edge 16 px.
- The width lives in `useRoomChat` beside `isOpen` (in memory, like
  it), so it survives the dock unmounting on close AND `JoinedRoom`'s
  remount on a reconnect blip. `RoomChat` gains `dockWidth`,
  `dockMaxWidth`, `resizeDock`. The ask is clamped when made and
  again in render, against the viewport NOW — a window shrink narrows
  the dock rather than overflowing it, and growing back restores the
  ask. That needs the viewport live: `useViewportWidth`
  (`useSyncExternalStore` on `resize`, the `useMediaQuery` sibling).
  The CSS cap (`max-w-[45vw]`) is gone; the DOM and the ARIA values
  read the same number.
- `ChatDock.tsx`: the column wrapper carries `style.width`; the
  splitter (`role="separator"`, `aria-orientation="vertical"`,
  focusable, `aria-valuenow/min/max`) straddles the inner edge OUTSIDE
  the overflow-clipping box, so its hit area isn't cut; pointer
  capture so the pointer may leave the strip mid-drag; left widens,
  right narrows. Drag state is React state, and the body's
  `cursor: col-resize` + `user-select: none` live in an effect with a
  cleanup — an unmount mid-drag restores them. jsdom has no
  `setPointerCapture`: optional-called. `preventDefault` on
  pointerdown keeps the press from stealing focus or selecting text;
  keyboards Tab to it. ArrowLeft/Right resize by the step; Escape
  still closes. A hairline grip lights on hover, focus, and drag
  (`group-data-dragging`).

Tests, 15 new: `chatDockWidth` (3), `useViewportWidth` (3),
`ChatDock` (7: the aside at the owner's width with the splitter
announcing it, follows the width, a drag reports left-widens /
right-narrows and the body styles come and go, a cancelled pointer
ends the drag, a move without a press is nothing, arrow keys, Escape
still closes), `useRoomChat` (+2: default and bounds; a viewport
shrink narrows live and growing back restores). Component tests need
`import "../../i18n"` — without it `t()` returns the key and no role
query by name finds the element. The e2e (`room.test.ts`, "the chat
dock widens by its splitter") is the only proof the dock ACTUALLY gets
wider — jsdom has no layout: drag −160 → 480, +80 → 400, ArrowLeft →
416, ArrowRight → 400, a sweep of −1200 stops at 576 with
`aria-valuenow` 576 / `valuemax` 576 / `valuemin` 240. Screenshots at
the ceiling and the floor read as designed (rows legible at 240).

Gates: client 469/469, server 205/205, e2e 12/12, typecheck PASS,
lint PASS (pre-existing warnings only).

## 2026-11-30 · MS1: share ids on the wire — protocol v7 (multi-share 1/5)

First slice of the multi-share series (plan `.scratch/MULTI-SHARE.md`,
branch `multi-share`, worktree `multi-share/`). Maintainer rulings
that shaped it, same day: one send transport PER STREAM (over one per
peer — the independent-pipeline argument won), a cap of five streams
per sharer, app audio by client-side union select (the Audio Layer's
wire is untouched — protocol stays 1, Cargo stays 0.1.0), Stop lives
on each own tile, no overlapping app audio. Implementing, not yet
reviewed — nothing here counts as landed.

Why a wire change at all: a share was an implicit "the video + audio
producers of one peer". Two streams from one peer need an identity of
their own on both the produce path and every viewer.

- `shared/protocol.ts` → v7. `create-transport` is a union now: a
  send carries `shareId`, a recv never does (the parser rejects either
  rule broken — a shareless send must not arrive as a silently
  shareless transport). `ProducerView` and `new-producer` require
  `shareId` (welcome snapshot + fan-out). `isShareId` pins the id to
  1–64 of `[A-Za-z0-9_-]`: client-chosen, fanned out to every peer and
  into log lines. New constants: `MAX_SHARES_PER_PEER = 5`, and
  `share-limit-reached` joins the request-scoped media codes (honest
  copy over "stop the current share first").
- Server rules (`media/transport.ts`, `produce.ts`, `roomState.ts`):
  a share is the set of producers under one `shareId`, LIVE while it
  has at least one. Send create: refused while that share is live
  (`already-shared`), refused past the cap (`share-limit-reached`),
  and every EMPTY send transport is swept on the way in — only one
  start is in flight per client, so an empty one is an abandoned
  pipeline that could otherwise strand a transport per failed start.
  Produce: one track per kind PER SHARE (scoped to the transport's
  share). Stop: the last producer of a share retires THAT share's
  transport, siblings keep theirs. The two directions have different
  rules now, so each has its own gate; `openTransport` looks the peer
  up again after the awaits (the old code held a pre-await reference).
  `PeerTransport`/`PeerProducer` are unions/plain with the id, so the
  op layer never needs an assertion. Logs: `share started` / `share
  stopped` carry `shareId` (rule 6).
- Client pipeline (`shareClient.ts`): each stream mints a
  `crypto.randomUUID()` at start, rides it on the send create, and
  reuses it on republish — viewers' tiles will key on it, so a
  restart re-publishes under the SAME id.
- **The limiter had to move.** The sliding window was 20 frames per
  10 s, counted media frames and pings, and crossing it is FATAL (the
  socket closes). A start is five frames and a stop two, so the cap
  of five could not be used: the fifth start inside ten seconds got
  the sharer kicked. `RATE_LIMIT_MAX_MESSAGES` 20 → 100, with the
  arithmetic on the constant; a flood is still bounded at ten frames
  a second. `ws.test.ts` now reads the constant instead of a literal
  20 (it would have kept passing at the wrong number).
- Incidental, flagged for veto: `roomSocket.ts`'s `new-producer`
  mapping built the `ProducerView` by hand and DROPPED `targetFps` —
  a share arriving live showed no declared target in its stats panel
  while the welcome snapshot's did. Rewriting that mapping knowingly
  dropping a field was not an option; the frame is now carried whole
  and the handler test pins it. One line + one assertion to revert if
  the maintainer prefers it as its own slice.
- Tests: server 188 → 206 — `protocolFrames` (v7 parser pins incl.
  malformed shapes), `mediaSignaling` (two streams side by side with
  stopping one sparing the other; per-share kind uniqueness; a sixth
  stream refused by name and a stopped one freeing the slot; the
  existing share tests carry ids), new `produce.test.ts` +
  `transport.test.ts` for what a socket can't observe (per-share
  transport retirement, the empty-transport sweep, the cap, recv
  rules unchanged). Client fixtures carry `shareId`; `shareClient.test`
  pins the id on the frame and across a republish.

Gates on the branch: typecheck + lint green (pre-existing warnings
only), server 206/206, client 388/388, e2e 10/10 (the synthetic-canvas
pipeline and the restart republish, both over v7 in a real browser).

What this slice does NOT do yet, on purpose: the UI can still start
only one stream (MS3b), and `watchClient` still groups tiles by
`peerId` (MS2) — so with one stream the app behaves exactly as before.
Versions: no package.json moves (release-time); `PROTOCOL_VERSION` 6
means old clients get the clean upgrade error.

## 2026-11-30 · MS2: a tile per share — viewers group by stream

Second slice of multi-share (MS1 is `e3ae5b3`). Until now a viewer's
tile WAS a sharer: `watchClient` grouped consumers by `peerId`, so a
second stream from the same peer would have merged into the first
tile's video track (one video element, last consumer wins). With the
`shareId` MS1 put on every producer view, the grouping key becomes
the pair (sharer, share) — nothing else moves.

- `watchClient.ts`: `WatchedShare` gains a REQUIRED `shareId`; `emit()`
  groups through a nested map (sharer → share → consumers) rather
  than a composite key, so no delimiter trick is load-bearing. A
  sharer's tiles stay adjacent in arrival order. `readStats()` is
  built per group as before — pinned by test that one stream's
  closure never reaches its sibling's consumers.
- `ShareTiles.tsx`: React keys and the pin list are per `shareId`. The
  name chip and the `connected` flag stay per PEER on purpose — two
  tiles of one sharer show the same name, and a wobbled link marks
  both. Pinning one of a sharer's two streams puts THAT stream on the
  stage and the other in the strip; when a pinned stream stops, its
  sibling does not inherit the stage just for sharing a sharer.
- Tests: client 388 → 395. `watchClient.test` (two streams from one
  sharer, each with its own video + audio; a video without audio is
  its own tile; per-tile stats isolation; unwatching one stream
  leaves the other standing and sends stop-consume for exactly its
  two consumers). `ShareTiles.test` (two tiles under one name with no
  duplicate-key warning; pin one of two; a stopped stream drops only
  its own pin). Every hand-built `WatchedShare` fixture gained an id
  — required, so the compiler found them all (21 in `ShareTile.test`,
  2 in `RoomStatus.test`).

Gates on the branch: typecheck + lint green (pre-existing warnings
only), server 206/206, client 395/395, e2e 10/10.

Not yet: the UI can still start only one stream (MS3b), so in the
running app every sharer still has exactly one tile — this slice is
the viewer half waiting for the sharer half.

## 2026-11-30 · MS3a: the sharer's hook goes plural — UI unchanged

Third slice of multi-share (MS1 `e3ae5b3`, MS2 `fab897f`). The sharer
side still ran one `ScreenShareState`; `useScreenShare` held one
pipeline in a ref and one phase in state. It is now `useScreenShares`
(the old hook and its suite are gone): a Map of live pipelines keyed
by `shareId` is the source of truth, `shares: LiveShare[]` mirrors it
for render in start order, and the attempt and the failure are their
own state. Nothing the user can do changes yet — the controls still
read one view, and the UI can still start only one stream.

- `useScreenShares.ts`: `start()` is allowed while streams are live
  and ignored while an attempt is in flight (ONE at a time, Cancel +
  30 s watchdog as before). Every end — `stop(shareId)`, `stopAll`,
  the browser's stop bar, a failed republish — leaves through the
  pipeline's `onEnded`, the one exit (`retire`). `republish()` walks
  the live streams sequentially, one pipeline at a time; a share
  that fails is stopped (idempotently — shareClient already stopped
  it) and lands the first code while its siblings still get their
  turn. `failure` outlives a stream stopping and clears only when
  the next attempt begins.
- `toShareState(session)` derives the single view the controls take
  (MS3b retires it): attempt → starting, failure → failed (Try
  again, even beside a live stream), first stream → sharing, else
  idle. `RoomLive` derives it and threads `sharing.shares` as
  `selfStreams` through `RoomStatus` → `JoinedRoom` → `ShareTiles`,
  which renders one veiled `SelfTile` per own stream, keyed by
  `shareId`. The header's Stop calls `stopAll` for now.
- `useShareSurvival` takes the collection: a terminal end stops ALL,
  a fresh identity calls the collection's `republish` (which iterates
  itself), and the seat resets when the LAST stream stops — a second
  stream under the same seat never re-publishes, and one of two
  stopping keeps the seat for the survivor.
- Tightened, flagged: a STALE attempt's rejection is now dropped
  whole. The old hook stopped a late success but still landed a late
  failure (even `capture-cancelled` after the watchdog, which would
  have wiped the failed state to idle). Cancel and the watchdog say
  the last word — otherwise a red line would appear over a start the
  user already abandoned, beside a live stream.
- Tests: client 395 → 408. `useScreenShares.test.tsx` ports the eleven
  single-share cases and adds eight under "several streams from one
  sharer": a second start while live (own ids, first stays), stopping
  one leaves the other, cancelling attempt 2 leaves share 1 (late
  settle stopped), an ended track on share 1 leaves share 2, a failed
  second attempt lands the code with the first still live, unmount
  stops every stream, a stale failure is not news, republish walks
  in order and one failure doesn't strand the rest — plus
  `toShareState`'s ordering. `useShareSurvival.test` (+2),
  `ShareTiles.test` (two own tiles, no key collision),
  `RoomStatus.test` (the red line beside a live tile).
- Lint: the unmount cleanup calls `stopAll()` + `releaseAttempt()`
  instead of reading `ref.current` directly (oxlint's exhaustive-deps
  heuristic); `settleAttempt` became a stable callback so the deps are
  honest. Pre-existing warning on `ShareControls.tsx:14`
  (`only-export-components`) verified present on the HEAD blob.

Gates on the branch: typecheck + lint green (pre-existing warnings
only), server 206/206, client 408/408, e2e 10/10.

Not yet: MS3b — `ShareControls` reads the collection ("Share more
screens" at ≥ 1 live, disabled at the cap with number-free copy),
`SelfTile` gets its always-visible top-right Stop, the ordinal label,
and the two-share e2e.

## 2026-11-30 · MS3b: the visible feature — Share more screens, a Stop per tile

Fourth slice of multi-share (MS1 `e3ae5b3`, MS2 `fab897f`, MS3a
`fe27d33`). The first slice a user can see: one sharer may now run
up to MAX_SHARES_PER_PEER streams from the UI. The header's button
never says Stop any more — each of the sharer's own tiles carries its
own Stop — and every start opens the pre-share dialog afresh, so each
stream picks its own quality (and, from MS4, its own app audio).

- `useScreenShares.ts`: the MS3a bridge (`ScreenShareState` +
  `toShareState`) is retired for `ShareSessionView` (the session's
  `attempting`/`failure`/`shares`) + `ShareControl` + `toShareControl`,
  the button's rule IN ORDER: attempt → Cancel (the escape hatch,
  always first), the cap (≥ 5 live) → disabled "Stream limit
  reached", failure → Try again (even beside a live stream), live →
  "Share more screens", else "Share your screen". The cap outranks a
  failure on record: if five read live here, the server's count is
  the truth and a sixth can't start — the honest button is disabled.
- `ShareControls`: takes `sharing`, renders the five controls; the
  disabled limit button SAYS so in its label (number-free, no hover
  needed). `onStop` is gone. `RoomHeader`/`RoomStatus` take `sharing`
  instead of `share` + `selfStreams`; `RoomStatus.onStopShare(shareId)`
  goes to the tiles (RoomLive wires `sharing.stop`; `stopAll` stays
  the survival hook's). The failed line reads `sharing.failure`
  directly — news whatever the button's state.
- `SelfTile`: `onStop`, `ordinal`, `total`. The Stop is top-right,
  size-8, ALWAYS visible (no opacity-0/pointer-events-none — rule
  10), a sibling of the veil so it stays put while the veil lifts; the
  veil now also lifts on `group-focus-within`, so the content is
  checkable by keyboard before stopping. With several own tiles the
  label takes an ordinal ("Your Stream · 2") and so does the Stop's
  name. `ShareTiles` passes position among the own streams, both grid
  and strip paths, through one `selfTile()` helper; a read-only layout
  (no handler) renders no button.
- i18n: `actionMore` ("Share more screens"), `limit` ("Stream limit
  reached"), `yourStreamOrdinal`; BEYOND the plan's list, flagged:
  `stopOrdinal` ("Stop sharing stream {{n}}") — two own tiles would
  otherwise carry identical accessible names. `yourStream` moved up
  beside its siblings (one definition, not two).
- An old invariant reversed on purpose: "set-once by construction, no
  path back in mid-share" (the dialog opened only from idle/failed).
  The path back IN is the point of multi-share.
- Rule 10, measured not assumed: the e2e runs the sharer's page at
  360×740 throughout — no sideways scroll and the header button sits
  inside the viewport in every state (Share more screens, the disabled
  limit).
- Tests: client 408 → 415. `ShareControls.test` (8: the five
  controls, failure outranks Share more screens, the cap outranks a
  failure, Cancel outranks everything); `RoomStatus.test` (Stop on the
  tile reports `self-1`; two own tiles stop apart; Share more screens
  opens the dialog afresh); `ShareTiles.test` (the Stop is outside the
  veil, on the tile root, never hover-only; two own tiles keyed and
  stopping apart); `useScreenShares.test` (`toShareControl`'s order,
  the cap is the server's number). e2e 10 → 12: two injected canvas
  shares from one page → a viewer sees two tiles, both receiving;
  stopping one leaves one, ordinals drop; the cap: five disable the
  button with number-free copy, a tile's Stop frees it. `roomRestart`
  e2e now asserts the new model explicitly (Share more screens + the
  tile's Stop) instead of leaning on the old name.

Gates on the branch: typecheck + lint green (the pre-existing
`only-export-components` warning on `ShareControls.tsx` only), server
206/206, client 415/415, e2e 12/12.

Not yet: MS4 — app audio per stream (the bridge's single `select` /
  `setAudioDataHandler` is still one per client; apps tapped by a live
  stream are not yet disabled in the next picker), MS5 — docs.

## 2026-11-30 · MS4: app audio per stream — union select, client demux

Fifth slice of multi-share (MS1 `e3ae5b3`, MS2 `fab897f`, MS3a
`fe27d33`, MS3b `2d225d4`). The maintainer's ruling (plan §E): no
daemon change, no wire change. The daemon already holds a selection
as a SET and tags every PCM frame with its `source_id`; both engines
reconcile incrementally. What blocked several streams was the CLIENT
contract — one handler, one selection, a `stopShareAudio()` that
untapped everything — so that is all that moved.

- `shared/src/appaudio.ts`: `openAudioTap(selection): AudioTap {
  setHandler(cb | null), close() }` replaces `startShareAudio` /
  `stopShareAudio` / `setAudioDataHandler`. `LAYER_PROTOCOL_VERSION`
  stays 1, Cargo stays 0.1.0.
- `layer/layerBridge.ts`: `createFrameGate` → `createTapRouter`.
  Three rules, the whole policy: a frame reaches a tap only if the
  tap claims its source AND has a handler; every open/close
  re-selects the UNION ("all" if any tap is, else the deduplicated
  ids in open order); the last close selects none. Unclaimed frames
  — a stale union racing a close — are dropped. A drop tears every
  tap down and a feeder's later `close()` sends nothing. Beyond the
  plan, flagged: an UNCHANGED union is not re-sent. Stream B claiming
  a subset of A's ids, opening or closing, leaves the wire quiet —
  the engines' incremental reconcile is the no-dropout argument, and
  not re-sending keeps it airtight.
- `media/appAudio.ts`: the feeder opens ONE tap after its graph is up
  and sinks into it in the same tick; `dispose()` closes only that
  tap. Flagged, a latent bug the old contract carried into a
  multi-stream world: `dispose()` called `stopShareAudio()` even when
  the graph had failed BEFORE anything was tapped — a failed feeder
  for stream B would have untapped stream A's audio on its way out.
  By construction that can't happen now; a test pins it.
- `LiveShare.audio`: the hook records each start's selection on the
  live share (republish re-publishes the same capture, so a stream's
  tap outlives a restart — nothing to redo).
- The overlap rule: `useAppAudioChoice(bridge, shares)` maps the live
  streams' selections through the CURRENT app list (a vanished or
  churned app claims nothing; `mode: "all"` takes everything) into
  `inUse` keys. The picker's taken rows are disabled, read unchecked
  even if picked, and carry `room.live.share.audio.inUse` ("In another
  stream" — kept short: at ~360 px the hint and the name share one
  row, and the name truncates); `resolveAudioSelection` skips them, so
  the next stream's selection excludes what's taken — everything
  checked and taken is `none`, honestly. The persisted picks keep
  the taken app for later streams (today's behavior).
- Two test-side findings worth knowing: `fireEvent.click` dispatches
  through a disabled input (testing-library), so the taken row's
  `onChange` guards as well — the guarantee no longer depends on the
  event source. And `useStoredValue`'s setter takes a value, not an
  updater, so two `toggleApp` calls in one render clobber (the
  closure reads a stale `picked`); unreachable from real clicks (one
  render per click), left as is and out of scope.
- Tests: client 415 → 433. `layerBridge.test` (two taps → one union
  with the shared id deduplicated; closing one → the remainder; the
  last → none; an unchanged union is not re-sent; an all-mode tap;
  frames routed by sourceId, unclaimed dropped; a handler after
  close is moot; a drop ends every tap). `appAudio.test` (one tap
  per feeder; a failed graph opens no tap; a failed feeder never
  touches a sibling's tap; two feeders close apart). `shareAudio.test`
  (taken apps skipped even when checked). `useScreenShares.test` (the
  selection rides on the live share). New `useAppAudioChoice.test`
  (7: nothing live → nothing taken; taken + excluded; all checked and
  taken → none; all mode; a vanished app; pooled claims; no bridge).
  `ShareDialog.test` (the taken row: disabled, unchecked, hinted,
  untappable; the free row fine). The three bridge fakes
  (`shareClient.test`, `useScreenShares.test`, the feeder's) ported.
- E2e: one run failed outright right after the unit gates; the
  artifact was cleared by the passing re-run, and the next two runs
  were 12/12 (19.8 s, 20.1 s). Not diagnosed — nothing in this slice
  touches the browser path without a connected Audio Layer (the e2e
  never connects one), so a harness boot race is the likelier story,
  but that is a guess. Worth a glance if it recurs.

Gates on the branch: typecheck + lint green (no new warnings), server
206/206, client 433/433, e2e 12/12 (×2 after the transient).

Not yet: the real-hardware row (plan: MS4 on real hardware — confirm
no audible dropout on stream A when B starts and stops its taps; the
engines say incremental, the ear confirms), the ~360 px check of the
hint text in the picker (it wraps inside the row), and MS5 — docs.

## 2026-11-30 · MS5: docs — several streams in the prose

Last slice of multi-share (MS1 `e3ae5b3`, MS2 `fab897f`, MS3a
`fe27d33`, MS3b `2d225d4`, MS4 `263a4b2`). Prose only; the three
docs pages are HEAD-dirty under prettier so every edit is
hand-formatted (the delta count on each file matches HEAD's — the
one extra on audio-layer.md is the `*…*` emphasis style the whole
file already uses). Public-safe per the docs hygiene rule: no task
numbers, no slice names, no internal paths — scanned.

- `docs/usage.md`: the dialog comes up before every stream; Stop is
  on each own tile and the header never stops anything (Share more
  screens while live); **Your Stream · 2** with several; the "One
  share per person" paragraph replaced by several-streams-at-once
  (up to five, Stream limit reached, a failed second start reads Try
  again beside the live tile); a sharer's two streams pin apart;
  a restart keeps every live stream.
- `docs/architecture/screensharing.md`: a share is one stream, a
  sharer may run five; a tile per SHARE under one name; the sequence
  carries `shareId` on create-transport and the new-producer
  fan-out, with a paragraph on what the id rides and that each share
  retires its own transport; five media error codes (the sixth-share
  refusal included); the cap in "sane caps"; the Audio Layer tail
  gets the union-and-demux sentence.
- `docs/audio-layer.md`: several streams, each with its own picks;
  an app a live stream taps is greyed out (In another stream); the
  daemon holds the union so one stream's taps are never touched; the
  privacy bullet says stopping one stream releases only its own.
- `.scratch/CAPTURE-CHECKLIST.md` (untracked, shared): the stale
  "red pulse You are sharing" row — copy that no longer exists —
  corrected to the current UI; "one tile per sharer" → per share;
  the Stop and double-click rows reworded; a new "Several streams
  (v7)" section (second stream, stop one, stop bar, pin apart, the
  cap, a failed second attempt, ~360 px, restart with two, and the
  Audio Layer rows incl. the owed no-dropout check).

Gates: docs build (VitePress) + typecheck green; no code touched.

Rebased 2026-12-01 onto `main` (`c53102e`) after the chat branch
landed — and chat had taken protocol 6 for its own wire change, so
multi-share's bump is **7** (every "v6" in this series' comments, test
names and bookkeeping reads v7; chat's stay 6). Resolved per slice:
CONTEXT's three table rows (chat's prose + ours, spliced by hand each
time), HISTORY (chat's entries first, ours after), `protocol.ts`'s
version comment, the `protocolFrames`/`roomSocket` tests (both sides'
fixtures kept), `RoomHeader`/`RoomStatus`/`RoomLive`/`ShareTiles`
and their tests (chat's `chat` prop beside our `sharing`), and the
e2e file (chat's two tests, then ours). Two things git could not see:
chat's new `RoomHeader.test`/`RoomStatus.test` were written against the
pre-MS3b API (`share`, `onStop`) and were adapted in MS3b; and a
shared closing brace went missing in two files where both sides
appended after one tail (`protocolFrames.test.ts`, `e2e/room.test.ts`)
— the former folded into MS1 as a fixup; and chat's limiter test
counted 20 frames from before MS1 moved `RATE_LIMIT_MAX_MESSAGES` to
100 — it reads the constant now, folded into MS1 too. Final hashes:
MS1 `e3ae5b3`, MS2 `fab897f`, MS3a `fe27d33`, MS3b `2d225d4`, MS4
`263a4b2`, MS5 this commit. Gates at the tip: server 223 / client 514 /
e2e 14/14 / typecheck + lint green.

Still owed: the real-hardware no-dropout row, and the ~360 px
eyeball of the picker's hint (automated e2e can't connect a layer).
Then the maintainer's: the version bump (six `package.json` 0.4.1 →
0.5.0), tag, push, release.

## 2026-12-01 · BL1: the daemon takes a launch — bind first, quiet exit

First slice of the browser-launch series (BL, plan at
`.scratch/BROWSER-LAUNCH.md`, branch `browser-launch`): when no
Audio Layer answers the probe, the web app will offer "Open
Amphitheater Audio Layer", and the OS launches whichever daemon
registered the `amphitheater://` scheme. BL0's rulings ride this
entry (maintainer, chat 2026-12-01): scheme `amphitheater://`,
launch URL `amphitheater://audio-layer`, INERT — no origin, no
action; the 2026-11-02 pairing ruling stands (no dialog from the
network, sites are added by hand from the tray); already running →
quiet exit; no install wizard (the exe stays standalone); both
surfaces (share dialog, Settings) get the button; touch-only
devices get none; Linux self-registers exactly like Windows;
DefaultIcon included; layer Cargo 0.1.0 → 0.2.0 with BL2.
Assumed, unobjected (flagged in the plan): no tray toggle — the
registration is silent on every start; poll budget 60 s / 1 s; the
plan's copy table as written.

- protocol.rs: `LAYER_LAUNCH_URL = "amphitheater://audio-layer"`
  and `is_launch_url(&str)` — ASCII case-insensitive equality with
  the constant and nothing else. The argument is web-page-controlled
  input: never parsed, never logged raw (a stranger's argument logs
  its LENGTH only — verified: a `SECRET` query value never reaches
  the log). A trailing slash, a path, a query, the bare scheme are
  all strangers. The golden fixture gains `launch_url`
  (`the_launch_url_is_the_pinned_literal`); `shared/src/layer.ts`
  gets its mirror in BL3. No wire change — protocol still 1.
- main.rs: clap takes one optional positional `[URL]`; a launch
  logs `launch: started from the browser (amphitheater://audio-layer)`
  at info, a stranger's argument warns `unrecognized argument
  ignored (N bytes)`, and either way the daemon starts normally —
  the URL adds no behavior. Known side effect, accepted: a second
  value after one `--allow-origin` used to be a clap error and now
  lands in the positional, ignored with that warn (verified).
  Two positionals are still a clap error.
- server.rs: `serve()` binds BEFORE `AudioCore::start`, so a second
  instance fails at the bind with nothing spun up and nothing to
  tear down, and returns a typed `ServeError` (`Engine(String)` |
  `Bind { addr, source }`, `is_port_in_use()` = `AddrInUse`)
  instead of a `String`. main maps it: port in use → ONE warn
  ("an Audio Layer is most likely already running — started twice,
  or from the browser; this instance exits") and exit 0, where it
  logged `fatal` and exited 1 before; every other failure is the
  unchanged `fatal:` + exit 1. Honest limit, stated in the log:
  a foreign program on 58823 now also exits 0 — invisible either
  way on the GUI subsystem.
- Tests: `is_launch_url` unit rows; the golden pin; integration
  `a_second_instance_on_a_taken_port_fails_at_the_bind_before_the_engine_starts`
  (the second serve() fails with `is_port_in_use()`, its mock
  engine's `is_started()` stays false, the first daemon still
  answers /health 200) and
  `an_engine_that_fails_to_start_is_not_the_port_in_use_case`
  (a `DeadEngine` → `ServeError::Engine`, never a quiet exit).
- Gates, this Fedora box: `cargo fmt --check`, `cargo clippy
  --workspace --all-targets -- -D warnings`, `cargo test` — 49
  green (core unit 20, integration 22, golden 7; the baseline at
  `5c7a8be` is 45 by attribute count — the "39" in CONTEXT's gate
  line was a stale figure from an earlier tree). Manual rows
  (scratch state dir, ports 58897–99): second instance exits 0
  with the warn and no "listening" line; the launch URL logs the
  browser line then starts normally; junk logs only its length; two
  positionals error with exit 2.
- The launch log lines sit after the "starting" line (inside the
  runtime block) rather than before the runtime as the plan
  sketched — the log then reads chronologically: starting → launch
  → listening | exit. The Windows/Defender posture is untouched:
  BL1 writes nothing to the OS (BL2 is that slice).

## 2026-12-01 · BL2: the daemon registers `amphitheater://` — Cargo 0.2.0, installer follows

Second slice of the browser-launch series (BL1 is `c9eba78`). The
other half of the launch door: the OS needs something to run when a
page navigates to `amphitheater://…`, and the daemon now registers
itself on every start, right after the port is bound — so only the
instance that actually becomes the daemon ever writes (a second
launch exits at BL1's bind). Maintainer rulings riding BL0 (chat
2026-12-01): silent self-registration on every start, no tray toggle
(assumed, unobjected); Linux self-registers exactly like Windows;
DefaultIcon included; layer Cargo 0.1.0 → 0.2.0 here; no install
wizard — the exe stays where the user put it.

- `layer/app/src/scheme.rs` (new, the app crate's first test module;
  `main.rs` gains core's `cfg_attr(test, allow(expect/unwrap))`):
  `ensure_registered(exe) -> Registration` (`Current` | `Written {
  previous }` | `Skipped(reason)`, each with its log line — debug /
  info naming the previous command / warn) and `register_this_exe()`,
  called from main after `--allow-origin`. Read-compare first; write
  only on change; never fatal (a daemon that can't register still
  works started by hand).
- Windows: `HKCU\Software\Classes\amphitheater` — `(Default)` =
  "URL:Amphitheater Audio Layer Protocol", `URL Protocol` = "" (the
  value the OS insists on), `DefaultIcon` = "<exe>,1",
  `shell\open\command` = "<exe>" "%1" — through windows-sys
  `Win32::System::Registry` directly (the one new feature; no new
  crate): RegGetValueW for the read (a null buffer as the documented
  size query, one unit of slack for an appended terminator; a
  missing value is ERROR_FILE_NOT_FOUND = "not registered"),
  RegCreateKeyW + RegSetValueExW for the write, an RAII RegKey that
  closes on drop. Never reg.exe/cmd.exe/PowerShell, HKCU only, our
  own key only, never HKLM or another scheme. RegCreateKeyW over
  RegCreateKeyExW: the Ex form is gated behind the Win32_Security
  feature for a pointer we'd pass as null anyway. The comparison is
  ASCII case-insensitive — `current_exe()` casing can vary between
  launches, and a re-cased exe must not read as a moved one.
- Linux: `$XDG_DATA_HOME/applications/amphitheater-audio-layer.desktop`
  (`Exec="<exe>" %u`, `MimeType=x-scheme-handler/amphitheater;`) plus
  a best-effort `update-desktop-database` (exec'd directly; NotFound
  is a debug line). An entry counts as current when its Exec program
  resolves to the same file (symlinks canonicalized — the installer's
  `~/.local/bin` link IS the payload, so the installer's file is
  never rewritten), `%u` is passed through, AND the MIME type is
  claimed — an older installer entry without the MIME type is stale
  however right its path looks. Self-heal is the point: move the exe,
  run it once, the registration follows (logged with the previous
  command). Last run wins: two copies on disk follow whichever ran
  last.
- Pure helpers unit-tested on every host (8 rows: the exact Windows
  strings, unspellable paths refused, case-insensitive match vs a
  different path / extra args, the desktop entry's shape, `Exec=`
  quoted-program parsing, staleness without MIME type / `%u` / after
  a move, the installer symlink, and the Linux backend's write →
  current → rewrite-on-move cycle against a scratch applications dir —
  the real one is never touched). One test caught a real bug before
  any gate did: `exec_target` split on whitespace before honoring
  quotes, so a program path with a space came out truncated.
- Cargo 0.1.0 → 0.2.0 (`layer/Cargo.toml`; Cargo.lock's two
  workspace entries follow; build.rs's "0.1.0" comment de-numbered).
  `/health`, the tray header and the VERSIONINFO read it.
- `layer/install/install-linux.sh`: the entry gains `%u` + the
  MimeType; the dead `desktop/build/icon.png` logo path →
  `layer/brand/icon-512.png` (the 512px icon installs again); the
  autostart/"Start with system" header comment and final say are
  replaced by the browser-launch line.
- Gates, this Fedora box: `cargo fmt --check`; `cargo clippy
  --workspace --all-targets -- -D warnings`; `cargo test` 57/57 (app
  8, core 20, integration 22, golden 7). NEW GATE for this crate:
  `cargo xwin clippy -p amphitheater-layer-app --all-targets
  --target x86_64-pc-windows-msvc -- -D warnings` — the registry
  backend compiled against the real windows-sys 0.60 bindings on
  this machine (the Windows target is installed; deps cache after
  the first run). It caught four Windows-only dead-code /
  unused-import errors the Linux gate cannot see (the helpers were
  test-only while the backend rebuilt the same strings inline — now
  one definition, the one the tests pin).
- Manual rows, Fedora, all isolated (scratch XDG_DATA_HOME + state
  dir, ports 58895–96; the maintainer's real tray daemon on 58823
  and the real `~/.local/share` untouched — xdg-open passes the
  scratch XDG_DATA_HOME through to the launched daemon): first run →
  `Written (was unregistered)`; the `.desktop` as designed;
  `xdg-mime query default x-scheme-handler/amphitheater` →
  `amphitheater-audio-layer.desktop`; second run → `Current`, file
  mtime unchanged; `/health` → 0.2.0; a moved exe → `Written (was
  "<old>" %u)`; and END TO END: `xdg-open amphitheater://audio-layer`
  ran the registered command WITH the URL — the daemon logged
  `launch: started from the browser`, met the real daemon on 58823,
  and took BL1's quiet exit.
- Windows rows (the registry values, Default apps, Win+R, move →
  self-heal, the Defender protocol on a clean VM) are the
  maintainer's — the plan lists them. Defender posture unchanged in
  kind: an association, not persistence; signing + the FP submission
  remain the real remedies.

## 2026-12-01 · BL3: the share dialog offers the launch — "Open Amphitheater Audio Layer"

Third slice of the browser-launch series (BL1 `c9eba78`, BL2
`b797aa1`), the client's half: when the probe reads absent, the
pre-share dialog offers **Open Amphitheater Audio Layer**. The click
navigates to `amphitheater://audio-layer`, the OS starts whichever
daemon registered the scheme (BL2), and the bridge polls until it
answers — then connects as usual and the picker replaces the offer.
Settings gets the same button in BL4. Rulings riding BL0: the
inert URL; coarse-pointer devices (phones — no daemon to start)
never see the button; a 60 s budget at a 1 s poll (assumed,
unobjected); the plan's copy table.

- `shared/src/layer.ts`: `LAYER_LAUNCH_URL` — the TS mirror of the
  Rust constant (`layerProtocol.test.ts` pins it; the golden fixture
  pinned the Rust side in BL1).
- `client/src/layer/launch.ts` (new): `canLaunchFromPage()` — false
  only when `(pointer: coarse)` is the primary pointer;
  feature-detected (node: no window; jsdom: no matchMedia).
  `LAYER_LAUNCH_POLL_INTERVAL_MS` = 1000, `LAYER_LAUNCH_WAIT_MS` =
  60_000. `waitForLayer(probe, { intervalMs, waitMs, signal })` —
  pure time, fake timers in the tests: polls until ok, returns the
  last answer once the budget is spent, rejects with the abort
  reason; a probe still in flight when the abort lands does not
  re-arm the timer.
- `layerBridge.ts`: state `launching`; `launch()` — a no-op outside
  `absent`; `openUrl(LAYER_LAUNCH_URL)` is the FIRST statement,
  before any await (the browser's prompt needs the click's gesture
  still live); then `waitForLayer` over the probe with the new `{
  quick: true }` option — the default maps it to
  SILENT_PROBE_TIMEOUT_MS, so no poll waits out a 90 s prompt that
  cannot be pending; the permission is the one the flow last saw
  (`probeOnce` remembers it — re-querying would cost the await the
  gesture can't spare). ok → `openSocket()`, the socket half
  `connectFlow` is now split into (`probeOnce` + `openSocket`);
  budget spent → `absent` again (the user clicks again — the
  navigation is NEVER retried on its own: Chrome's anti-flood
  refuses a second request and the page would look broken);
  `close()` aborts the wait → idle, and the flow sees the abort and
  stays quiet; `connect()` during a launch returns the in-flight
  promise. New dep `openUrl` (default `location.assign`); the
  shared `daemonUp` test deps inject a no-op, so no test ever
  navigates for real.
- `useLayerAudio` returns `launch` + `canLaunch` (a device
  property, read once); `LayerConnectProps` gains `onLaunch` +
  `canLaunch` (required — RoomLive is the one producer; RoomStatus
  and RoomHeader pass the object through untouched). `LayerConnect.tsx`:
  `absent` = the revised note + (when `canLaunch`) the Open button +
  the hint + the existing LNA-declined hint where it applies + Try
  again; `launching` = "Waiting for the Audio Layer to start…" + Stop
  connecting. The wait-with-a-way-out shape is one `WaitingBody`
  shared with probing/connecting; `AbsentBody` is its own component
  (rule 10: cases are components, the parent dispatches).
- Copy (`en.json`): `room.live.share.layer.absent` revised in place
  to "No Audio Layer is running on this computer."; new `open`,
  `openHint`, `launching`. No key removed. The Settings keys
  (`settings.layer.open` / `opening`, the `missing` revision) are
  BL4's.
- Tests: client **404** (388 at `b797aa1`): `launch.ts` 7 rows
  (no window / no matchMedia / coarse; ok at once; polls on the
  cadence; the budget spent stops; abort with a probe in flight; an
  already-aborted signal), the bridge's 5 launch rows (navigates only
  from absent; navigates once, synchronously, quick-polls, connects
  once up; budget → absent with no socket; close() mid-wait → idle
  and the poll stops; connect() during a launch is the same flow),
  the hook's launch/stop row, and three dialog rows (the button and
  hint when `canLaunch`, none without, the waiting body with Stop).
  Two test bugs found by running them, not by review: a missing
  `signal` argument (the abort test had nothing to abort — it timed
  out) and `toBe` on an async function's promise (connect() adopts
  the in-flight one — assert the behavior instead).
- Gates: `pnpm typecheck` (shared, client, server, docs), `pnpm
  lint` (nothing new), `pnpm test` (client 404, server 188). The
  manual row is the maintainer's: daemon stopped → share dialog →
  Open → the browser's prompt → the daemon starts → the picker
  replaces the offer within a second or two. CONTEXT's client row and
  Task 12 block updated.

## 2026-12-01 · BL4: the Settings card offers the launch — Check again is the way out

Fourth slice of the browser-launch series (BL1 `c9eba78`, BL2
`b797aa1`, BL3 `56e648a`), the second surface: the Settings page's
Audio Layer diagnostic, when nothing answers, offers **Open
Amphitheater Audio Layer** next to *Check again*. Same mechanism as
the share dialog (BL3), smaller shape: the card has no connection to
ride — the click hands `amphitheater://audio-layer` to the OS and the
card polls its own probe until the daemon answers. Rulings riding
BL0: the inert URL; coarse-pointer devices never see the button; the
60 s budget at a 1 s poll; the plan's copy table.

- `LayerStatusCard.tsx`: `CardState` gains `"opening"`; new props
  `openUrl` (default `location.assign` — tests inject a spy) and
  `canLaunch` (default `canLaunchFromPage()`). The handler: the
  navigation is the first statement, before any await; then
  `waitForLayer` over the card's own `probe` prop (the silent 1.5 s
  timeout — never a prompt's 90 s) → `ready` / back to `missing`.
  The wait is kept in a ref with its AbortController; **Check again
  ends it** (the plan's implementer's call: abort the wait rather
  than disable the button — a user who dismissed the browser's prompt
  wants a fresh look, not a longer wait), and so does unmount. The
  Open button shows only in `missing` and `canLaunch`; the three
  buttons share one class constant.
- `launch.ts`, one hardening the card exposed: `waitForLayer`'s poll
  had no try/catch, so a probe that THREW left the promise unsettled
  forever — on the card that is a "Waiting…" with no way out, the
  one shape rule 10 forbids. A throwing probe now reads `absent`
  (probe.ts's rule for every failure; `probeLayer` itself never
  throws, so production was not at risk — but the card depends on
  the contract). Test row added.
- Copy (`en.json`): `settings.layer.missing` revised in place to
  "Not running — open it, or install it to share app audio."; new
  `settings.layer.open`, `settings.layer.opening`. No key removed.
  No hint on the card — the plan's table keeps the long hint to the
  share dialog.
- Tests: client **409** (404 at `56e648a`) — the card's 4 new rows
  (no Open when `canLaunch` is false, folded into the missing row;
  Open navigates once, synchronously, and the daemon is found; a
  spent budget reads missing again with one navigation; Check again
  ends the wait and the poll stops; unmount ends the wait) and the
  launch.ts row for the throwing probe. The timer rows switch to
  fake timers AFTER the first `findByRole` and BEFORE the click, so
  the wait's poll is on the fake clock and the budget can be
  advanced in `act`. Both abort rows verified by mutation: removing
  either `endLaunchWait()` call fails exactly its row.
- Gates: `pnpm typecheck`, `pnpm lint` (nothing new), `pnpm test`
  (client 409, server 188). The manual row is the maintainer's:
  daemon stopped → Settings → *Not running — open it…* + Open → the
  browser's prompt → *Waiting for the Audio Layer to start…* → *The
  Audio Layer is running.* + Test connection. CONTEXT's Task 12 block
  and gate counts updated.

## 2026-12-01 · BL5: the docs catch up — "Starting it from the browser", and the series closes

Fifth and last slice of the browser-launch series (BL1 `c9eba78`,
BL2 `b797aa1`, BL3 `56e648a`, BL4 `a055e94`): the words. No code
changes — the two documents a user or the next agent reads, the
manual checklist, and these records.

- `docs/audio-layer.md`: a new "Starting it from the browser"
  section between Getting it and Compatibility — the click, the
  browser's prompt and the per-site "always allow" box (secure
  origins), no button on phones; what makes it work, plainly: the
  daemon registers itself for `amphitheater://` (every start, writes
  only on change) and that this is an ASSOCIATION — for the user
  only, no administrator, it does not start the daemon with the
  computer, the launch address carries no site or instruction, a
  running daemon quietly exits; the two locations; keep it at one
  path (the registration follows a move; two copies follow whichever
  ran last); the nothing-happens hint; the manual undo (regedit /
  delete the file + update-desktop-database; quitting alone leaves
  it). In passing, the page's two stale lines: the Windows asset is
  a bare `.exe` (not a zip — the v0.3.1 SmartScreen lesson), and
  the tray-menu sentence no longer lists start-with-system (gone at
  v0.3.3). "How it works" points at the section.
- `docs/usage.md`: the tip no longer calls the daemon Linux-only —
  stale since the Windows cross-build.
- `layer/README.md`: a new "Launching from the browser (BL1–BL2)"
  section — the launch arg (`[URL]`, equality never parsed, logged
  by length), bind-before-engine and the quiet exit, the
  registration (`scheme.rs`: read-compare, write only on change,
  never fatal; the Windows values through the windows-sys registry
  API — no reg.exe/cmd.exe/PowerShell; the Linux entry's
  current-ness rule: same file AND `%u` AND the MIME type), the
  association-not-persistence note, the move, last-run-wins; the
  installer's menu entry claims the scheme. Two stale claims fixed:
  the Windows Add-site input is PowerShell running a static WinForms
  script (`add-site.ps1`, `include_str!`d) and the OS's own input
  form — not "a classic dialog built from an in-memory template";
  and the manifest sentence no longer cites a TaskDialog note that
  `dialogs.rs` doesn't have.
- `.scratch/CAPTURE-CHECKLIST.md`: a "Browser launch (BL)" section
  — setup (daemon quit, dev stack, scheme registered), 11 rows:
  registration (Linux — done; Windows VM — open, with the Defender
  protocol), the share dialog flow, prompt cancelled, site not
  allowlisted, Stop connecting, daemon already running, Settings,
  Firefox's remember box, touch-only, KDE. The AL4 section's two
  start-with-system rows marked void.
- CONTEXT's Task 12 block closed out. Rebased onto main after the
  series (chat + multi-share in): the gate counts re-read client 535 /
  server 223 — the per-slice counts above are as measured before it.
  Gate: `pnpm --filter @amphi/docs build` (dead links) green; the
  in-page anchor verified in the built HTML.

Release notes — the maintainer's at tag time; a starting list:

- The web app can now START the Audio Layer. When no daemon is
  running, the share dialog and Settings offer "Open Amphitheater
  Audio Layer": the browser's prompt, then the daemon starts and the
  page connects. Phones never show the button.
- The daemon registers itself for `amphitheater://` on every start
  (Windows: `HKCU\Software\Classes\amphitheater`; Linux: a menu
  entry claiming the scheme). It is an association, not persistence:
  no autostart, nothing starts on its own. It follows the exe when
  moved — keep it at one path. Details in docs/audio-layer.md.
- A second start while the daemon runs is a quiet exit (the port is
  bound before the engine starts), no longer an error.
- Layer Cargo 0.1.0 → 0.2.0; `install:layer:linux` writes the menu
  entry that claims the scheme (an older install self-heals on its
  next start). Wire protocol unchanged (1).
- Still open before a Windows release: the registration rows and
  the Defender protocol on a clean VM (CAPTURE-CHECKLIST, "Browser
  launch (BL)").

## 2026-12-01 · v0.5.0 released: chat, several streams, the browser launch

Release slice carrying everything since the v0.4.0 tag — three
merged series: chat (Task 13, CHAT0–6, `c53102e`), multi-share
(MS1–5, `b88c44d`) and browser launch (BL1–5, `010812a`) — plus the
never-tagged 0.4.1 slice (`4bd5c15`, the layer connect UX). The
v0.4.1 bump was committed 2026-11-08 but never tagged: no v0.4.1
tag, GitHub Release or Docker image exists (`git ls-remote --tags`,
`gh release list`, Hub tags all checked), so 0.5.0 is its first
publication and the notes carry it. All six package.jsons bumped
together (root, server, client, shared, e2e, docs; the lockfile
records no workspace-own versions, so no churn); layer Cargo stays
its own 0.2.0 (BL2's number). Curated notes at
`.github/release-notes/v0.5.0.md` (wins over --generate-notes).
PROTOCOL_VERSION 5 → 7 across the span (chat 6, multi-share 7);
layer protocol still 1; server health reads pkg.version → 0.5.0.
Records and versions only — no code change.

Gates measured on the release tree before tagging: server 223/223,
client 535/535, typecheck PASS, lint PASS (six pre-existing
warnings, 0 errors); e2e not re-run — a version-strings-and-records
commit, last green 14/14 at the multi-share tip `780b6bf` (BL added
no e2e); layer untouched (57 green at `010812a`).

One flake, recorded rather than hidden: the FIRST `pnpm test` run
had vitest in the client catch one unhandled error originating in
`src/pages/SettingsPage.test.tsx` (all 535 still passed); pnpm
reported the run SIGKILLed and stopped at the first failure, so
the server suite's count never printed. Ten re-runs — one
standalone, three beside the server suite, six at 3× client
concurrency — were clean (exit 0, no unhandled error), and the
error text was not captured. Pre-existing on `main`: this commit
touches no code. If the release workflow's `checks` job hits it,
the run goes red before either publish job; a re-run is the remedy
(the layer job's create is idempotent, its upload --clobber).

The BL5 "before a Windows release" condition is met by the
maintainer's word, not a record: tested on Windows before the tag
(2026-12-01, this session) — which of the CAPTURE-CHECKLIST
"Browser launch (BL)" rows passed is not written here, and the
boxes are the maintainer's to tick. Still owed after this release:
the real-hardware no-dropout row (MS). Tag + push at the
maintainer's explicit request (2026-12-01); rule 8 otherwise
unchanged.

## 2026-12-11 · Remember per-stream tile audio and stats across layout moves and reconnects

Bug reported by maintainer: with two concurrent streams, muting one
and pinning the other unmuted the first stream again. Root cause:
`useTileAudio` held `volume` and `lastVolumeRef` locally in
`ShareTile` (and `useTileStats` held `isOpen` locally), while
`ShareTiles` switches between distinct grid and stage+strip subtrees
on pin/unpin (unmounting and remounting tiles). Separately,
`RoomStatus` wrapped `JoinedRoom` differently in `joined` vs
`reconnecting`, remounting the entire room UI on every reconnect blip.

Fix (client-only, in-memory per room tab — no reload persistence, per
maintainer ruling):
- `tilePrefs.ts`: pure `TilePrefs` (`isMuted`, `volume`, `isStatsOpen`),
  `gainFromVolume`, and state transitions (`effectiveTileVolume`,
  `toggleTileMuted`, `setTileVolume`, `muteTile`, `toggleTileStats`).
  Separating `isMuted` from audible `volume` ensures unmuting from the
  compact strip always restores the last audible volume.
- `useRoomTilePrefs.ts`: room-level hook mounted in `RoomLive`, keyed
  by `shareId` (resets on `roomId` change, not eagerly pruned when
  `watched` empties so server-restart republishes under the same
  `shareId` keep their prefs), threaded `RoomLive → RoomStatus →
  JoinedRoom → ShareTiles → ShareTile`.
- `useTileAudio.ts`: controlled `<video>` binding — applies `volume`
  and `muted` in `useLayoutEffect` (before `useShareVideo`'s
  `useEffect` attaches `srcObject`, avoiding any unmuted blip on
  remount) and guards `NotAllowedError` playback fallback against
  unmount.
- `useTileStats.ts` / `ShareTile.tsx`: controlled `isStatsOpen`; strip
  tiles suppress stats polling and panel rendering while preserving
  the remembered open flag for return to stage/grid.
- `RoomStatus.tsx`: unified wrapper for `joined` and frozen
  `reconnecting` so `JoinedRoom` (videos, pins, popovers) never
  unmounts across reconnect blips.
- Tests: `tilePrefs.test.ts`, `useRoomTilePrefs.test.tsx`, expanded
  `useTileAudio.test.ts`, `ShareTile.test.tsx`, `ShareTiles.test.tsx`
  (exact mute+pin reproducer, strip unmute volume restore, pinned-stop
  fallback, autoplay refusal + pin, multi-stream same sharer, stats
  across pin/unpin), and `RoomStatus.test.tsx` (DOM identity + pins +
  audio across `joined → reconnecting → joined` and server-restart
  `watched` gap).

## 2026-12-11 · v0.5.1 released: per-stream tile audio and stats prefs survive layout moves and reconnects

Single-slice patch release carrying `b805851` (lifted per-stream tile
audio and stats preferences into `RoomLive`'s `useRoomTilePrefs` and
unified `RoomStatus` across `joined`/`reconnecting`). All six
package.jsons bumped 0.5.0 → 0.5.1 together (root, server, client,
shared, e2e, docs; lockfile untouched); layer Cargo stays its own
0.2.0. Curated notes at `.github/release-notes/v0.5.1.md` (wins over
`--generate-notes`). `PROTOCOL_VERSION` still 7, layer protocol still
1; server health reads `pkg.version` → `0.5.1`. Records and versions
only — no code change.

Gates measured on the release tree before tagging: server 223/223,
client 560/560, typecheck PASS, lint PASS (six pre-existing warnings,
0 errors), client + server build green; e2e not re-run (last green
14/14 at `780b6bf`); layer untouched (57 green at `010812a`). Tag
`v0.5.1` + push at the maintainer's explicit request (2026-12-11);
rule 8 otherwise unchanged.

## 2026-12-26 · WC1: camera capture (video only) + the preview holder — logic, no UI

Webcam sharing, slice 1 of the WC series (plan `.scratch/WEBCAM.md`;
branch `webcam`, worktree `webcam/`, off `main` at `0e31b52`). The
maintainer ruled the plan's decisions on 2026-12-26: **D1 the webcam is
VIDEO ONLY** (rule 9 stands; its wording gains the clause), D2 header
reads "Start sharing" idle and live, D3 one fixed 720p30 profile, D4 own
tile "Your Camera", **D5 the preview IS mirrored** (over the "no
mirroring" recommendation) with D5b taken by default — the own camera
tile mirrors too, so nothing flips at start; viewers see the
unmirrored frames (a local CSS transform) — D6 the browser's default
camera, D7 viewer copy source-neutral (no wire change); D8 (which tab
Try again opens after a failed camera start) unruled → its
recommendation, the screen tab. Recorded here because CONTEXT has no
decisions section — this log is where dated rulings live.

- `client/src/media/cameraCapture.ts`: `CAMERA_PROFILE` =
  `SHARE_PROFILES["720p30"]`; `captureCamera` — the client's ONE
  `getUserMedia`, `{ video: CAMERA_PROFILE.capture, audio: false }`,
  made BEFORE the first await (a click's gesture is still live; never
  from an effect — StrictMode double-runs those); a stream with no
  live video track has its tracks stopped and fails; every refusal is a
  `CameraCaptureError` with a copy-ready code — `denied`
  (NotAllowedError / the old PermissionDeniedError: dismissed or
  blocked; never `capture-cancelled`, the camera tab ASKED for it),
  `no-camera` (NotFoundError / DevicesNotFoundError), `failed`
  (everything else — the lookup is `Object.hasOwn`, so a rejection
  named "toString" is a failure), `unsupported` (no `getUserMedia` —
  insecure context, headless Chromium).
- `client/src/media/useCameraPreview.ts`: holds the camera for a
  pre-share preview. `request()` (no-op while one is in flight — one
  prompt at a time; the Try again after a refusal), `release()` (stops
  the held tracks, abandons a pending request), `take()` (hands the
  LIVE stream to the share pipeline and forgets it WITHOUT stopping —
  otherwise the dialog's unmount cleanup would end the tracks before
  `start()` published them: ROOM6's `InvalidStateError: track ended`
  lesson). A capture settling for a released/superseded generation is
  stopped on arrival, never adopted (useScreenShares' rule — here it is
  the camera light that would stay on). An `ended` track while ready →
  `failed`, never an automatic re-request. Unmount puts everything down
  unless taken. Nothing imports it yet but tests (the MS3a precedent);
  the tabs/panel UI is WC3.
- Verified on the way: helmet 8.3.0 ships no Permissions-Policy
  middleware and `server/src/app.ts` sets none, so the camera is not
  blocked on the served build — the series stays client-only; nothing
  requires an audio producer server-side, so a video-only share is
  already legal.
- Tests: `cameraCapture.test.ts` (21 — the first pins `audio: false`,
  rule 9's test), `useCameraPreview.test.tsx` (19 — ownership: release,
  late arrivals, take, unmount, ended, every refusal).
- Paper: CONTEXT "What this is" + the mic hard limit + the client media
  list; AGENTS rule 9's clause.
- Gates on the slice tree: typecheck PASS, lint PASS (the six
  pre-existing warnings, 0 errors), server 223/223, client 600/600
  (560 + 40); e2e not re-run (no reachable change). Noted, not fixed
  (one topic per change): one `pnpm test` run hit 3 unhandled
  rejections — `ReferenceError: window is not defined` from
  `LayerStatusCard.tsx`'s `runProbe` `setState` landing after
  `SettingsPage.test.tsx`'s jsdom teardown. Untouched by this slice; not
  reproduced in 4 root runs on main, 4 on webcam, 10 isolated client
  runs, 20 isolated SettingsPage runs — a load-dependent race. The fix
  is a one-liner there (ignore a probe that settles after unmount) if
  the maintainer wants it as its own slice.
- Nothing committed — awaiting review.

## 2026-12-26 · WC2: the pipeline takes a held stream and remembers its source — no UI entry yet

Webcam series, slice 2 (plan `.scratch/WEBCAM.md`; WC1 is `0b64d2c` on
`webcam`). The plumbing beneath the webcam tab, landed before the UI
so the dialog slice only has to CALL `start` — the ownership rules are
pinned here first. No visible change yet: nothing holds a camera
before WC3.

- `useScreenShares.ts`: `ShareSource = "screen" | "camera"`;
  `LiveShare.source` is REQUIRED (a share is always one of the two —
  an optional field would invite a "forgot to say" bug; nine test
  literals across five files gained `source: "screen"`);
  `ScreenShareStartDeps` gains optional `source` (default "screen")
  and `stream` — a HELD stream, the dialog's preview. In `start`, a
  held stream enters as an already-settled capture through the
  starter's `capture` seam (`{ ...deps, capture: () =>
  Promise.resolve(held) }`): no picker opens, no prompt, and from the
  settle on the pipeline owns the tracks exactly like a screen
  capture's — `shareClient` needs no code change for it (its own tests
  already pin stop/failed-start/republish stopping an injected
  capture's tracks); only its header comment says so.
- `SelfTile.tsx` + `ShareTiles.tsx`: the own tile's label and preview
  name follow the source — "Your Camera" / "Your Camera · n" /
  "Preview of your camera" — and a camera tile is MIRRORED (`-scale-x-
  100`, Tailwind v4's negative scale; its first use here) on the
  `<video>` ALONE: the veil's text and the Stop button sit outside it
  and never flip. D5 ruled by the maintainer over the "no mirroring"
  recommendation, with D5b taken by default — the own tile mirrors too,
  so nothing flips the moment the share starts; viewers are
  unaffected (local CSS; the wire carries real frames). en.json:
  `yourCamera`, `yourCameraOrdinal`, `cameraPreviewLabel`.
- Tests (+5): `useScreenShares.test.tsx` — a held stream enters
  through the seam (the seam resolves to the SAME stream; `shares[0]`
  reads `source: "camera"`), a screen start records "screen" and opens
  no seam, a screen and a camera at once keep their sources / stop
  apart / republish in order; `ShareTiles.test.tsx` — the camera tile's
  label, `aria-label` and mirror (the veil's wrapper unmirrored), and a
  screen beside a camera reading apart with ordinals and Stops.
- Gates on the slice tree: typecheck PASS, lint PASS (six pre-existing
  warnings, 0 errors), server 223/223, client 605/605 (600 + 5); e2e
  not re-run (no reachable change). CONTEXT: the `useScreenShares` and
  SelfTile clauses. Nothing committed — awaiting review.

## 2026-12-26 · WC3: the visible feature — tabs, the webcam panel, "Start sharing"

Webcam series, slice 3 (plan `.scratch/WEBCAM.md`; WC1 `0b64d2c`, WC2
`5139872`). The feature a person can click: the header reads **Start
sharing** with or without a stream live (D2 — `toShareControl` loses
its `more` kind, `actionMore` is deleted), and the pre-share dialog
grows two ARIA tabs, **Share your screen** (the default on every open,
the old content unchanged) and **Share webcam**. Client-only still.

- `ShareDialog.tsx`: `role="tablist"` + two `role="tab"` buttons
  (roving `tabIndex`, `aria-selected`/`aria-controls`, one
  `role="tabpanel"`) with MANUAL activation — ←/→ move focus, the
  click (what Enter/Space fire on a native button) activates — so an
  arrow key never turns a camera on. The tab handler is one line of
  policy: `next === "camera" ? camera.request() : camera.release();
  setTab(next)`. `useCameraPreview()` lives in the dialog (mounted only
  while open). The confirm **takes** the stream and hands back
  `ShareIntent = { source: "screen" } | { source: "camera"; stream }`;
  the unmount that follows leaves the taken tracks alone (ROOM6).
  Cancel, Escape and the backdrop now release the camera on the spot,
  not only when the parent unmounts — the cleanup stays as backstop.
- `WebcamPanel.tsx` (new, presentational): the requesting line, the
  MIRRORED preview (D5; `-scale-x-100` on the `<video>` alone), and a
  `role="status"` line + Try again on every dead end through a typed
  `DEAD_END_KEYS` map (the `ERROR_COPY_KEYS` pattern — a template key
  cannot reach `noCamera`, the tests caught it). Start sharing is
  disabled unless the preview is live; no quality picker and no app
  audio on this tab (D3).
- Threading: `ShareDialog.onConfirm(intent)` → `RoomHeader.onStart` →
  `RoomStatus.onStartShare` → `RoomLive.startShare`: a camera is
  `start(CAMERA_PROFILE, { source: "camera", stream })`, a screen is
  the picker inside the confirm click with the stored profile and the
  app-audio choice. `ERROR_COPY_KEYS` untouched.
- Copy (D7, viewer side source-neutral — nothing on the wire says the
  kind): `watch.tileLabel` "{{name}}'s stream", `watch.listLabel`
  "Live streams", `waiting.body` "When someone starts sharing…",
  `errors.capture-failed` "Capture didn't start — try again." New:
  `dialog.{tabsLabel,tabScreen,tabCamera}`, `camera.{requesting,
  denied,noCamera,failed,unsupported,retry}`. D8 stands as built:
  the header's Try again reopens on the screen tab (no new state).
- Tests: +15 in `ShareDialog.test.tsx`, one per §A invariant — no
  request on open; the tab's click asks once with `audio: false` and
  swaps the panel; arrows move focus without asking; the preview is
  mirrored, named, and unlocks Start; each refusal is the TAB's state
  with a working Try again; no API → unsupported; Cancel/Escape/
  backdrop/tab-back each stop the tracks; confirm hands over WITHOUT
  stopping and survives the unmount; the screen tab confirms as a
  screen; every open starts on the screen tab. Copy churn across
  ShareControls/RoomStatus/ShareTiles/ShareTile tests.
- E2E **16/16** (14 + 2): "a webcam share arrives as a live tile on
  another page" — `getUserMedia` injected like `getDisplayMedia`, the
  constraints read back off the call (`audio === false`), no call on
  open, the dialog and both tabs MEASURED to fit the 360 px viewport,
  preview → Start sharing → "Your Camera" → a viewer's "Live streams"
  tile actually receiving → Stop removes it; "no camera here" — the
  tab says so and Start sharing waits. Every existing header lookup
  follows the copy, and the dialog's confirm is scoped to the dialog
  (two buttons share the name).
- Two corrections on the record. (1) WC2's gate note said "six
  pre-existing warnings" — there were SEVEN: `useScreenShares.test.tsx`
  carried a new `no-unsafe-optional-chaining` warning (a destructuring
  off `calls[0]?.[2]`); fixed here, back to six. (2) The plan assumed
  headless Chromium ships no `mediaDevices`; it does (localhost is a
  secure context) and `getUserMedia` refuses with `NotFoundError`, so
  the no-camera e2e pins the `no-camera` line; `unsupported` is the
  unit tests' to pin. Also a lesson: an e2e helper that RETURNS a
  locator is not an action — `await confirmShare(page)` clicked
  nothing, five runs of "the click does nothing" said so, and only
  the trace (no click recorded between the two expectations) showed
  it. The helper now clicks. (3) WC2's prose here and in its commit
  says "nine `source: \"screen\"` literals across five test files" —
  the diff carries thirteen across six (the extra four were the
  multi-line `LiveShare` literals typecheck found after the grep).
- Gates on the slice tree: typecheck PASS, lint PASS (six pre-existing
  warnings, 0 errors), server 223/223, client 620/620, e2e 16/16.
  CONTEXT: the header/dialog clause and the gate counts. Nothing
  committed — awaiting review.

## 2026-12-26 · WC4: the refusal paths in e2e, and the docs catch up

Webcam series, slice 4 (plan `.scratch/WEBCAM.md`; WC3 `785ae84`). No
product code changes — the last building slice proves the refusals
across the served build and brings every sentence that named the old
button up to date. WC5 (the wire's `source` field) stays deferred to
the maintainer.

- E2E **18/18** (16 + 2), both in `e2e/test/room.test.ts`: "a
  declined camera is the tab's state, not the room's" — the injected
  `getUserMedia` counts its calls and refuses with `NotAllowedError`;
  the screen tab asked nothing, the webcam tab asked once, the denied
  line is in the panel, Start sharing disabled, Try again asks again
  and lands on the same line, and after Cancel there is no alert
  anywhere and the header is a plain enabled start. "cancel, Escape,
  and a step back to the screen all release the camera" — the track
  is read straight off the stream the injected call handed over: live
  under the preview, `ended` after each of the three exits, the
  screen's choices back on the step back. The test's own first draft
  forgot that a tab switch is not a close — its third header click
  met the still-open dialog (strict mode, two "Start sharing"), and
  the event trace showed the app right the whole way. The stale WC3
  comment ("headless Chromium has no mediaDevices") is corrected in
  place.
- Docs: `docs/usage.md` — the "Sharing your screen" intro names the
  two tabs; a new "## Sharing your webcam" section (video only,
  720p/30, the browser's default camera, the camera on exactly while
  the tab shows, Try again on a refusal, face + game sound = a screen
  with app audio plus a camera); the header sentence now says
  Start sharing reads the same with a stream live; "up to five per
  person, webcam included". `README.md` — the tagline gains the
  webcam and a "Webcam, video only" bullet. `docs/index.md` — the
  tagline and the first feature card. `docs/what-is-amphitheater.md`
  — step 3 and the "Screen audio only" bullet ("a webcam share is
  video, nothing else" — the mic rule stays absolute).
  `docs/architecture/screensharing.md` — "video alone, no audio track
  of its own". `docs/getting-started/docker.md` — screen AND camera
  capture need a secure context. Every mic sentence in the repo still
  says never, and now says it about the camera too.
- Checklist (`.scratch/CAPTURE-CHECKLIST.md`, the hand-run one): every
  row that quoted "Share your screen" as the header or "Share more
  screens" now quotes Start sharing; the capture-failed quote follows
  the new copy; a "Webcam" section with the hardware rows that cannot
  run headless — the first-run prompt, Block → site settings, the OS
  indicator's stop → the dead-end line (WC1's ended-track test), an
  unplug mid-share, the light on tab-back, the Safari gesture row,
  Android and iOS front cameras, 360 px, and the mirror seen from a
  second browser.
- Gates on the slice tree: typecheck PASS (docs package included),
  lint PASS (six pre-existing warnings, 0 errors), server 223/223,
  client 620/620, e2e 18/18, docs build green. CONTEXT's gate counts
  updated. Nothing committed — awaiting review.

## 2026-12-26 · webcam series: the 360 px check, seen — and the tagline's third home

All four building slices are on `webcam` (WC1 `0b64d2c`, WC2
`5139872`, WC3 `785ae84`, WC4 `e3bf062`). The plan's one check that
had only been MEASURED (rule 10's ~360 px viewport, WC3) was then
SEEN on the served build through the isolated Playwright browser — a
throwaway server on 4318, a canvas that paints the word CAM and a
right-pointing arrow in place of a camera, eight screenshots in
`.scratch/webcam-shots/` (untracked, for review). Findings, all as
designed: at 360×740 the dialog is 322 px wide, the two tabs share
one row, the preview (280×158), Cancel and Start sharing sit inside
the viewport with no sideways scroll; the denied line wraps to four
lines with Try again under it (dialog 332 px tall); the own **Your
Camera** tile is letterboxed tall (the existing phone tile layout)
with Stop at its top-right. The mirror is real CSS on the served
build — Tailwind v4's `-scale-x-100` computes to `scale: -1 1` on the
`<video>` ALONE: the preview and the own tile flip ("CAM" reads
mirrored, the arrow points left), the veil label "Your Camera" and
the Stop never do. The header reads Start sharing with a stream live
(D2). The veil is hidden in a naive screenshot only because the
pointer rests on the tile (`group-hover:opacity-0` lifts it) — hover
away and the label shows; not a bug.

- One finding for the tagline ruling: the landing page's own copy
  still reads "Share your screen to your friends!" (en.json, the
  landing hero) — the in-app twin of the `docs/index.md` question.
  Left for the maintainer's wording, with the README/docs taglines.

Still the maintainer's: the hardware rows of the checklist's Webcam
section, D8 (as built), WC5 (the wire's `source`), the
`startScreenShare`/`useScreenShares` naming after the series, the
package bump at release. No product code in this entry; nothing
committed — awaiting review.

## 2026-12-26 · v0.6.0 released: webcam sharing

Feature release carrying the webcam series (plan `.scratch/WEBCAM.md`;
WC1 `0b64d2c`, WC2 `5139872`, WC3 `785ae84`, WC4 `e3bf062` and a
records follow-up `0d4e36f`, merged `--no-ff` as `4a0ae3b`): the
header reads "Start sharing" idle and live, the pre-share dialog has
two tabs (Share your screen by default; Share webcam — a live mirrored
preview with Start sharing and Cancel), a camera shares as a stream of
its own (own tile "Your Camera", mirrored for the sharer alone; viewers
see a source-neutral stream), VIDEO ONLY (`audio: false`, rule 9), and
a refusal is the tab's state with a Try again — never the header's red
line. Client-only: nothing under `server/`, `shared/` or `layer/`
changed since v0.5.1. WC5 (the share's `source` on the wire) was
declined by the maintainer.

Before the bump, one e2e made machine-independent (`afdbe48`): "no
camera here" had relied on headless Chromium finding no video device on
this machine; a USB webcam plugged in for the checklist's hardware
rows broke that premise on the release tree (the app correctly showed
the failed line). The test now injects NotFoundError through the same
seam its sibling uses for NotAllowedError.

All six package.jsons bumped 0.5.1 → 0.6.0 together (root, server,
client, shared, e2e, docs; lockfile untouched); layer Cargo stays its
own 0.2.0. Curated notes at `.github/release-notes/v0.6.0.md` (wins
over `--generate-notes`). `PROTOCOL_VERSION` still 7, layer protocol
still 1; server health reads `pkg.version` → `0.6.0`.

Gates measured on the release tree before tagging: server 223/223,
client 620/620, typecheck PASS, lint PASS (six pre-existing warnings,
0 errors), client + server + docs build green, browser e2e 18/18
(re-run on this tree); layer untouched (57 green at `010812a`). One
gate detour, machine-local: the docs build in this checkout first
failed with ENOENT on `docs/node_modules/vue` — a dangling ABSOLUTE
symlink vitepress had created before the worktree layout (it pointed
at the old checkout path; pnpm never owned it, so no install repaired
it). Re-pointed at the current store; green (11 pages). Tag `v0.6.0` +
push at the maintainer's explicit request (2026-12-26). The notes'
tagline wording and the README/docs taglines remain the maintainer's.

## 2026-12-27 · OSS1: the engines become a submodule — the vendored copy goes, the shim moves to app/ffi

First, the rulings the open-source series runs on (plan
`.scratch/OPEN-SOURCE.md`, decided in plan and confirmed by the
maintainer 2026-12-27 — recorded here because they bind every slice
that follows): **D1** the repo's license is MIT (root `LICENSE` + the
manifests at OSS4; the copyright line defaults to `Copyright (c) 2026
rhian-cs`, to confirm at OSS4); **D2** the public history keeps all
181 commits as-is (every SHA cited in CONTEXT/HISTORY/release notes
survives); **D2b** the existing GitHub Releases and their assets
stay; **D3** the per-app audio worklet is rewritten as our own,
tests first (the AW series, `.scratch/APP-AUDIO-WORKLET.md`); **D4**
our FFI shim lives at `layer/app/ffi/` beside `engine_ffi.rs`; **D5**
our own identifiers lose the private project's name (`RelayEngine` →
`BnuuyEngine`, `relay_engine_*` → `bnuuy_engine_*`, the cc library
too — OSS2, not this slice). Branch `open-source`, worktree
`open-source/`, off `main` at `04d59b9` (v0.6.0).

**The slice.** The capture engines are the git submodule
`layer/vendor/bnuuy-audio-capture` (`@ventsin/audio-capture`, MIT,
Copyright (c) 2026 ventsin) pinned at
`d39b7e78da3d62d50b6667c9501fbb7a8bb8ca1f` — upstream `main`, one
commit, no tags; re-checked by `git ls-remote` before the add, the
SHA holds. `.gitmodules` is HTTPS (anonymous clones, the Actions
checkout) with `branch = main` for deliberate `--remote` bumps only.
The six vendored files under `layer/vendor/relay-engines/` (a pure
rename of upstream `native/` — same code, diffed file by file in the
plan) and `ATTRIBUTION.md` are deleted; our shim moves to
`layer/app/ffi/engine_ffi.{h,cpp}` (D4). In the shim only the
upstream namespace changes — `relay_audio::` → `bnuuy_audio::` (three
`using`s, the two `new …Engine()`) — plus the header comments (what
it is, where the engines live, MIT). Our C ABI names
(`relay_engine_*`, the `RELAY_ENGINE_FFI_H_` guard) and the Rust
`RelayEngine` stay until OSS2. New `layer/vendor/README.md` (ours):
what the submodule is, the pin, MIT + the author, that `native/` is
all we compile, how to bump (read the upstream diff, never `--remote`
blindly; the gate set + a live tap after). `layer/README.md` loses
its rule-5 paragraph and its closing publication-gate sentence, and
"Building" opens with `git submodule update --init`.

`build.rs`: engines from `../vendor/bnuuy-audio-capture/native`, shim
from `app/ffi/`, `rerun-if-changed` on both, `.include(native/)`.
Before `build_engines`, a guard: `engine.h` missing → `panic!` with
"bnuuy-audio-capture is not checked out at <path> — run: git
submodule update --init". Only `--features engine` needs the
submodule — proven here with `native/` moved aside: the mock build
and all 57 tests pass without it, the engine build fails with exactly
that line. The two paths are `&Path` parameters now; clippy clean
under `-D warnings`. Comment-only touches where the old path or the
"vendored upstream" wording lived: `engine_ffi.rs` 1–5/22,
`core/engine.rs` 2, `app/Cargo.toml` 18. The tray About box
(`dialogs.rs`) drops "Unreleased build — contains unlicensed upstream
engine code; do not distribute." for "Per-app audio capture by
@ventsin/audio-capture (MIT)." — the product line above it stays (the
plan names the sentence, not the whole body; flagged for review).

**Names that change at runtime** — upstream's strings now, verified
in both built binaries: PipeWire tap stream "Bnuuy Audio Tap", node
`bnuuy-audio-tap`, loop `bnuuy-audio`; debug env `BNUUY_AUDIO_DEBUG=1`
replaces `RELAY_AUDIO_DEBUG`. Nothing in the repo or docs referenced
the old ones (grep-verified again on this tree); no `relay_audio` /
`relay-audio` string survives in either binary.

**Tooling — the quiet trap.** `.oxlintrc.json` `ignorePatterns` +=
`layer/vendor/**`; `.prettierignore` += `layer/vendor`. With the
submodule checked out, `pnpm lint` is green with the six pre-existing
warnings and nothing from `layer/vendor`; `prettier --check .` flags
nothing under `layer/vendor`, and the positive control (ignore
disabled) flags 6 of the author's files — without the entry, `pnpm
format` would rewrite his `package-lock.json`, TS and README and
leave a dirty submodule after every format. For oxlint the entry is
preventive: under the repo's current rules his five TS files are
clean (anything stricter reaches them at once — a `no-unused-vars`
control hits `examples/tui.ts:139`). **A pre-existing finding, not
this slice's:** `prettier --check .` is not clean on `main` either —
1824 files on the untouched `main-worktree` (1720 of them
`layer/target`: `layer/.gitignore` has `/target`, but prettier reads
only the ROOT `.gitignore` + `.prettierignore`, so it walks the Rust
build output wherever one exists) and ~100 tracked sources
(`AGENTS.md`, `.agents/*.md`, client/server tests, release notes…)
that prettier 3.9.9 + `printWidth 80` would reflow. On this tree the
flagged set is identical to that baseline minus the deleted
`ATTRIBUTION.md` — OSS1 adds no finding. Both are the maintainer's
call: a one-line `layer/target` in `.prettierignore`, and whether to
reformat at all.

**Not in this slice** (the plan's order): OSS2 (our identifiers, D5),
OSS3 (`release.yml`: `submodules: recursive` on the `layer` job —
today that job would die at the new guard on an empty `native/`, the
designed loud failure before any release is created — and the
generated `THIRD_PARTY_NOTICES.txt`), OSS4 (LICENSE, manifests, the
README License section), OSS5 (AGENTS.md §5/§9 and CONTEXT's
"Attribution & licensing situation" — the pre-OSS prose until then),
the AW series. CONTEXT: line 53 (where the engines live) and the
Deployment row (the `layer` job's missing submodule checkout).

**Gates on this tree (2026-12-27):** layer `cargo fmt --check` clean;
`cargo clippy --workspace --all-targets -- -D warnings` clean;
`cargo test` 57/57 (app 8, core 20, integration 22, golden 7); native
`cargo build --release -p amphitheater-layer-app --features engine`
green (10.4 MB, links `libpipewire-0.3.so.0`); `cargo xwin build
--release … --features engine --target x86_64-pc-windows-msvc` green
(4.2 MB exe, the WASAPI engine linked via clang-cl); `pnpm lint` 6
warnings / 0 errors (pre-existing); `prettier --check .` — the
submodule invisible, the rest as on `main` (above); `pnpm typecheck`
green (shared, docs, server, client); `pnpm test` server 223/223,
client 620/620. Owed: the live per-app audio rows of
CAPTURE-CHECKLIST (the sources changed by name; the live tap is the
proof). Nothing committed — the gitlink, the deletions and the two
renames sit staged from `git submodule add` / `git rm` / `git mv`;
every edit is unstaged; awaiting review.

## 2026-12-27 · OSS2: our identifiers lose the private project's name — RelayEngine → BnuuyEngine

D5 lands: a pure rename, no behavior, in the layer only. The Rust
side — `engine_ffi.rs` (`RelayEngine` → `BnuuyEngine`; the callback
aliases `RelayDataCb`/`RelaySourcesBeginCb`/`RelaySourceCb`/
`RelayErrorCb` → `Bnuuy*`; the `extern "C"` block's `relay_engine_*`
→ `bnuuy_engine_*`) and `main.rs:404`
(`engine_ffi::BnuuyEngine::new()`). The C ABI — `ffi/engine_ffi.{h,cpp}`:
the six functions
`relay_engine_{create,destroy,start,stop,list_sources,set_selected}`
→ `bnuuy_engine_*`, the four typedefs `relay_*_cb_t` →
`bnuuy_*_cb_t`, the include guard `RELAY_ENGINE_FFI_H_` →
`BNUUY_ENGINE_FFI_H_`, and the one comment naming a function.
`build.rs`' cc library `relay_engine_ffi` → `bnuuy_engine_ffi`. The
client-side name (the worklet's processor) moves in AW2 with its
file. The "upstream contract" comments stay — accurate. Verified a
pure rename mechanically: every removed line with Relay→Bnuuy applied
equals its added line (57 lines, 5 files); `Relay` and `Bnuuy` are
both five letters, so no formatter reflowed anything. Left as is, the
maintainer's call: `engine_ffi.rs`'s lineage comment naming the
predecessor's `desktop/src/relay/appAudio.ts` (a "why" note on where
the `/proc/<pid>/comm` instinct came from — prose, not an identifier,
not in D5's list). No old identifier remains in the tree (grep,
HISTORY aside); in the built Linux binary the C ABI exports the six
`bnuuy_engine_*` symbols and no `relay_engine*` survives.

CONTEXT unchanged — it never named these identifiers.

**Gates on this tree (the OSS1 set):** `cargo fmt --check` clean;
`cargo clippy --workspace --all-targets -- -D warnings` clean;
`cargo test` 57/57; native `cargo build --release -p
amphitheater-layer-app --features engine` green (6.9 s; the archive
is `libbnuuy_engine_ffi.a`, the binary links `libpipewire-0.3`);
`cargo xwin build … --features engine --target x86_64-pc-windows-msvc`
green (4.0 s, the same 4 226 048-byte exe — the widths never moved);
`pnpm lint` 6 warnings / 0 errors (pre-existing); `prettier --check .`
— nothing under `layer/vendor`, the flagged set identical to OSS1's
(707 `layer/target` + 104 pre-existing tracked; see OSS1's entry).
One gate beyond the set, because the featureless `cargo test` and
`clippy` never compile `engine_ffi.rs` (`mod engine_ffi` is
`cfg(feature = "engine")`): `cargo clippy -p amphitheater-layer-app
--features engine --all-targets -- -D warnings` clean — the linter's
only look at the renamed file. Committed as a second commit on
`open-source` for review, unpushed.

## 2026-12-27 · OSS3: the release pipeline checks out the submodule and ships the MIT notice

`.github/workflows/release.yml`, `layer` job only. (1) Its
`actions/checkout` gains `with: submodules: recursive`, with a
comment — only this job reads `layer/` (`checks` runs the pnpm
gates, `docker`'s Dockerfile copies `shared client server` —
verified: neither looks at the submodule); the SHA pin is untouched
(8 pins before and after, same set). (2) The header drops "stays
private" and "until the upstream-license question is settled" — the
visibility call lives in CONTEXT (Deployment), the license question
is answered by the pin — and says instead what the job does with the
submodule. (3) "Package and upload" generates `THIRD_PARTY_NOTICES.txt`
from the submodule's own `LICENSE` plus `git rev-parse
HEAD:layer/vendor/bnuuy-audio-capture` — never hand-maintained, so it
can't drift from the pin — into `dist/linux/` (rides inside the tar)
and copies it to CWD for the upload, beside the bare Windows exe (no
archive — the notice alone fulfils MIT's condition); it joins the
`gh release upload` list. (4) The "Sign-in-only assets" comment goes;
`--clobber` and the re-pointed-tag lesson stay. CONTEXT's Deployment
row follows: the job checks the submodule out; the "a tag before
OSS3 fails loudly" transitional warning is gone.

**Gates — the plan's "nothing runnable until a tag", plus everything
checkable before one:** diff by eye — the four changes, nothing
else; pin set identical; the YAML parses (`layer` checkout
`with.submodules == recursive`, `checks`/`docker` without `with`);
the notice script run verbatim from `layer/` (output to `/tmp`)
yields 26 lines / 1 245 bytes — header, `@ventsin/audio-capture` +
URL, `pinned commit: d39b7e78…`, the full MIT text, trailing
newline; `release.yml` stays prettier-clean (it was clean).
`CONTEXT.md` was and stays flagged — pre-existing: line 4 of the
Release-pipeline bullet begins ``` `` + `:latest` ``` (a plus, then the
`:latest` codespan), which prettier parses as a nested list marker and
re-indents the lines after it (identical at HEAD: 31 of 34; now 34 of
37, my three joining their siblings). All 8 Deployment bullets use the
same 2-space continuation. For the maintainer's pending reformat call:
that one `+` to "and" clears ~34 of CONTEXT's 141 flagged lines — not
this slice's. The tag is the test: a red layer job still can't leave an
empty release (create runs after the gates) and the checkout precedes
both. Committed as the third commit on `open-source`, unpushed.

## 2026-12-27 · app-audio-worklet AW1: the harness and the characterization suite — green on the vendored file, which stays byte-identical

Opened the `app-audio-worklet` branch + worktree off `main` at `04d59b9`
(v0.6.0) at the maintainer's go-ahead; plan at
`.scratch/APP-AUDIO-WORKLET.md` (v2). AW1 only. The processor itself,
`client/public/app-audio-worklet.js` (154 lines, the author's), had never
been tested — its feeder's tests (`media/appAudio.test.ts`) use a fake
worklet node. Nothing in the vendored file changed: sha256
`89a3ed26…eb70` before and after.

- `client/src/testing/audioWorklet.ts` — the harness. The four globals the
  worklet reads as bare identifiers (`sampleRate`, `currentTime`,
  `AudioWorkletProcessor`, `registerProcessor`) are defined on
  `globalThis` through a `defineProperty` + restore pair
  (`restoreAudioWorkletGlobals`, called in `afterEach`); the entry is
  imported by relative path (`../../public/app-audio-worklet.js?N` — the
  query busts vitest's module cache, so every load re-evaluates it;
  verified: two loads are two module instances). TS 6's `lib.dom`
  declares no worklet globals at all (they live in the
  `webworker.audioworklet` lib the client doesn't include), so every
  global is touched by string key. The clock is the browser's,
  `currentTime = frame / sampleRate`, advancing 128 frames per quantum,
  so 60 s of bursts tie exactly where they should; a message scheduled
  at exactly a burst's start is delivered before it (≤, 1 ns
  tolerance). Two render modes: `post` + `render` (instant — delivered at
  once, one quantum of N frames into M buses pre-filled with NaN, so a
  bus the processor fails to clear cannot pass for silence) and
  `schedule` + `renderBurst` (realistic — messages wait for the first
  burst whose start time has reached theirs, because port messages only
  become visible between render bursts). Clock and schedule queue belong
  to the LOAD: a sweep that runs independent timelines loads per
  timeline — test 34's first draft ran all 21 phases on one load, so
  phase 1 began at t ≈ 2 s with 200 packets dumped on it, and reported
  20/21 underrun phases; a per-burst instrument (a throwaway reading
  `sources.get(id)`) showed the truth before the harness doc did. Signal
  helpers beside it: `sine` (one tone, or one per channel), `ramp` (a
  time code: frame / (frames − 1)), `deinterleave`, `goertzel`, `rms`,
  `peak`, `dB`, `maxAbsDiff` (throws on a length mismatch),
  `frequencyOf` (upward zero crossings), `maxStep`, `trailingSilence`
  (the exact-zero tail an underrun leaves), `lastNonzeroIndex`, `concat`.
- `client/src/media/appAudioWorklet.test.ts` — tests 1–34 of the plan's
  matrix (25 as 25a rate / 25b channel-count), plus a 34b the plan did
  not list: 36 tests, green on the unmodified file. Sample-exact where
  the arithmetic is exact (48 → 48 kHz `maxAbsDiff < 1e-7`; 96 → 48 kHz
  exactly every other sample), Goertzel where it is not.

Three places where the file contradicted the plan — each pinned as the
file behaves (the series' TDD rule: never fix the file), each a ruling:

- **The stale sweep is 10,000 SECONDS, not 10 s.** `staleAfterMs =
  10_000` is compared against `currentTime − lastMsgAt`, and
  `currentTime` is in seconds: the sweep runs every 400 process() calls
  but only removes a source after 2 h 46 m of silence, so stale sources
  keep their buffers for hours. The plan's "stale sweep 10 s" (a
  carried-over policy) was read off the constant, not its unit. Tests
  30–32 pin the real threshold (not dropped at 10.5 s; dropped past
  10,000 s, on the 400th call; buffered sources survive until they
  drain). **AW-D5 candidate:** in AW2 fix the unit (one constant, tests
  30–32 flip to 10 s) or keep parity.
- **Linear interpolation's roll-off at 10 kHz from 44.1 kHz is −1.49 dB,
  not −2.42.** The plan's `|cos(π f / fs)|` is a two-tap average's
  response; the fundamental's coherent gain through interpolation over
  uniformly spread fractional phases is `sinc²(π f / fs)` —
  `(sin(x)/x)²` = 0.843 at x = π · 10k/44.1k → −1.49 dB (measured
  −1.495). Test 16 pins −1.49 ± 0.1. At 440 Hz the two formulas differ
  by 0.002 dB — moot.
- **The 44.1 kHz cadence, jitter-free, underruns in 0 of 21 phases —
  not "most".** Test 34: 441-frame packets every 10 ms against 4-quantum
  bursts every 10.667 ms, phase 0…10 ms in 0.5 ms steps, 2 s per phase,
  counting bursts from 200 ms (the startup ends within 160 ms for every
  phase). The backlog self-forms: the first burst that sees two packets
  starts a 15-burst cycle — fourteen single-packet bursts drain it by 32
  output frames each, the fifteenth sees two again — and at the cycle's
  lowest point EXACTLY the 512 frames the burst consumes are available
  (470.4 source frames: 512 × 147/160, exact). Zero slack, once every
  160 ms, for every phase — but jitter-free input never falls off it.
  The plan's "one packet in the buffer → 32 silent frames per burst" is
  the startup, not the steady state. Instrumented: the backlog walks
  411.6 → 29.4 source frames down the sawtooth, 0 at the drain, 882 in.
- **34b — the same sweep with packet jitter, which the plan did not ask
  for and AW-D2 needs.** Packet k arrives `hash(k) × A` ms late (a fixed
  hash in [0, 1); deterministic, no `Math.random`). Phases with ≥ 1
  underrun in steady state: A = 0.5 ms → 4/21, 1 ms → 8/21, 2 ms →
  14/21, 5 ms → 18/21 (10 ms → 18/21 in exploration, not pinned). The
  dropouts are short and sporadic — 31 to 156 frames (0.65–3.3 ms), one
  to four per 1.8 s in an affected phase — ticks, not the chronic 6 %
  loss the plan predicted. The mechanism: the burst whose packet arrives
  closest before it (< 0.67 ms of time slack, one per cycle) is not the
  zero-frame-slack burst (that one's packet lands ~9 ms early) but the
  first single burst after the double arrival, holding 416 frames; a
  packet later than its time slack costs what's missing there, and the
  next burst sees two packets and recovers.

**AW-D2, re-opened — the numbers.** The honest case for a playout
target is no longer "chronic underrun"; it is "a self-formed 1–2 packet
backlog with zero margin at one point of every 160 ms cycle, so any
arrival jitter of a millisecond or more produces a short tick in most
phases — 14 of 21 at 2 ms, 18 of 21 at 5 ms, magnitudes a loopback
WebSocket hop plus a main-thread post can produce". A target of ~2
packets (≈ 40 ms) makes 34b zero in every row; AW4's cost is +40 ms of
audio latency (within lip-sync tolerance, per the plan). The
maintainer rules: AW4 right after AW3 as the plan recommended, or
defer. Either way test 34's 0 and 34b's row counts are the before/after
evidence. Keep 34b in the suite or drop it as an unlisted addition —
the maintainer's call.

Two smaller plan slips, corrected in the tests: "four 0.5 s messages
don't skip, a fifth does" was arithmetic — the cap is strictly greater
than 1.5 s, so THREE 0.5 s messages (exactly 1.5 s) don't skip and four
do (test 22); and the channel map is `(ch > 1 ? c : 0)` — output bus c
reads input channel c — not the plan's `c < ch ? c : 0`, the same
conclusion (only FL/FR play), quoted correctly in tests 9–11.

Gates on the AW1 tree: `pnpm typecheck` PASS (shared, docs, server,
client), `pnpm lint` PASS (the six pre-existing warnings, 0 errors, none
in the new files), client 656/656 (63 files; 620 + 36), prettier clean
on both new files, the vendored worklet byte-identical (sha256
`89a3ed263f57c57261ce5fcd73d3fab18e5d89c52fe4cae49f61f58dc149eb70`).
Server, e2e, docs build and layer are untouched by this slice and were
not re-run. A sibling `open-source` worktree appeared at 01:05 as this
one was created at 01:06 (another session, presumably OSS1); the two
branches share only `.scratch`. Nothing committed — awaiting review.

## 2026-12-27 · app-audio-worklet AW2: the rewrite — four pure modules, the entry as glue, AW1's suite green on it unchanged

AW1 committed as `d1b58aa` at the maintainer's go-ahead ("commit and
continue"). AW2 replaces the author's file in place — the diff is the
story: one foreign file deleted, ours added — and the plan's design
(AW-D3) holds: pure ES modules under `client/public/app-audio/` that never
touch a worklet global (the context rate and the clock are parameters), so
vitest imports them as they are; the entry file is glue only.

- `public/app-audio/ring.js` — a power-of-two `Float32Array` with
  monotonic frame cursors (`write`, fractional `readPos`) and an `origin`
  slot, so no growth, no compaction, no frames-vs-samples indexing.
  `fill()` reproduces the vendored interpolation expression for expression
  (`i0 = floor(readPos)`, break at the write head, `i1 = min(i0 + 1,
  write − 1)` to hold the last frame, `s0 + (s1 − s0) × frac`,
  `readPos += step`, the `min(readPos, write)` re-anchor), reading through
  `(origin + i) & mask`. At an exact drain both cursors go home (a
  rebase): a just-in-time source — which drains at every burst — never
  lets the fractional cursor grow large enough to lose precision, and
  the data stays where it is (only `origin` moves).
- `public/app-audio/downmix.js` — `downmixGains(channels)`: one
  `[left, right]` row per input channel. AW2's table is the vendored map
  (mono → both buses at unity; two or more → FL/FR only), so AW3's
  ITU-R BS.775 is a table change and nothing else.
- `public/app-audio/source.js` — one tapped app: its ring (2 s, the next
  power of two at its rate — above the cap, so a single message can never
  evict data the cap would keep), its rate, the time of its last message,
  and the one policy that acts on a fresh append: backlog > 1.5 s → skip
  to 0.25 s.
- `public/app-audio/processor.js` — the policies: sources by id (a format
  change drops the buffer; `lastMsgAt` is stamped before the length
  check, so a sub-frame message creates the source and buffers nothing),
  `outChannels || 2`, zero → mix → clamp, the sweep on every 400th
  `process()` call WITH outputs, `now − lastMsgAt > staleAfter && drained`.
  `staleAfter` defaults to 10 000 in the clock's unit — SECONDS, the
  vendored defect — and is a parameter: AW-D5's fix (if ruled) is this one
  default plus AW1's tests 30–32.
- `public/app-audio-worklet.js` — the entry: imports `processor.js`,
  `class … extends AudioWorkletProcessor` wraps a `Processor` with
  `ctxRate: sampleRate`, `now: () => currentTime` (read at call time —
  the clock moves between quanta), exposes `sources` (the characterization
  tests read it), and registers `amphitheater-app-audio` (AW-D4). The
  credit line: "Design informed by ventsin's appAudioWorklet, used with
  permission."
- `client/src/media/appAudio.ts` — the name (one string) and the doc
  comment, which no longer says "vendored upstream worklet".
- `client/src/media/appAudioWorklet.test.ts` — test 33's constant flips;
  nothing else in the file changed.
- `client/src/media/appAudioModules.test.ts` — 19 white-box tests, the
  plan's "module unit tests": ring capacity (power of two ≥ 2 s at the
  rate), step-1 exactness and the re-anchor, linear interpolation at a
  fractional step with the hold at the edge, the rebase, both wrap cases,
  `skipTo`, channels kept apart and unheard channels costing nothing; the
  AW2 table; `rate / ctxRate` as the step; the cap strictly greater than
  1.5 s; `drained`; message defaults and the unknown bucket; a format
  change dropping the buffer; an empty output not advancing the sweep;
  the clamp; `outChannels` (0 and NaN mean 2, as the vendored `|| 2`);
  and the stale unit with the override that is the AW-D5 fix.

**Parity, and how it was reasoned about before it was measured.** AW1's
sample-exact pins are all at step 1 or 2 (exact in float) and need only
the same expressions. The 44.1 kHz pins assert through Goertzel or ±0.5 %
ratios. The only float-sensitive decision is the one-frame hold at a
drain (`readPos ≈ write ± 1e-11`), whose sign in the vendored file depended
on its buffer-growth/compaction history — an implementation detail no
rewrite should clone. But a hold-frame difference never flips an
underrun/not-underrun decision (that needs ε ≥ 0.9 frames), and the cycle
state after a drain is identical either way (`readPos = write` exactly),
so tests 34/34b are robust to it. Measured: **36/36 green on the new file
on the first run**, with test 33 under its new name proving the new entry
was what loaded.

Two defects found while writing the module tests, one in a module and
three in the tests: `Ring.append` overflowed on a single message longer
than the capacity (`set` past the end — the wrap logic assumed `frames ≤
capacity`; AW1 never hit it because its 2 s message fits the 2.73 s ring,
a 5 s one would have crashed). Fixed: only the last `capacity` frames can
survive their own tail anyway, and they keep the reader's physical mapping
`(start + j) & mask`. The tests, in order of discovery: `fill()` ADDS into
buses (the processor zeroes them first — the tests must too, with a
sentinel only on a bus that must stay untouched); an exact drain rebases
(readPos reads 0 afterward, not the old write head — the point of the
rebase); the half-step read holds the last frame twice; the sweep test
never advanced its clock; and the processor CLAMPS to ±1, which an
integer time code running to 255 meets at frame 2 (the module was right).

**Live.** The AW2 risk was whether static ES imports resolve from
`public/` in a real worklet scope. In the installed Playwright Chromium
(headless, isolated — never the personal browser), with `client/dist`
served statically: `addModule` loads the entry and its imports in 13 ms
(9 ms warm); an `OfflineAudioContext` renders a 48 kHz stereo tone
through it at exactly the ideal RMS (0.3536), L ≡ R, 440 Hz, drained to
silence in the second second; a 44.1 kHz source lands at 0.3534 and 440
Hz (the cadence path, through the real engine); and the engine now
REJECTS `relay-app-audio`. **Not run:** the Firefox row — no Playwright
Firefox is installed and installing one needs approval; and the manual
per-app capture rows of `.scratch/CAPTURE-CHECKLIST.md`, which need real
app audio on this machine (the maintainer's).

Gates on the AW2 tree: `pnpm typecheck` PASS, `pnpm lint` PASS (the six
pre-existing warnings, 0 errors, none in the new files), client 675/675
(64 files; 620 + 36 + 19) — green twice alone; under four concurrent
jobs `SettingsPage.test.tsx` produced two unhandled rejections
(`LayerStatusCard.tsx:88`, a probe's `setState` after jsdom tore down —
"window is not defined" in react-dom) with every test still passing: a
pre-existing race, not this slice's, worth its own one-line fix. Client
build green; `dist/app-audio-worklet.js` + `dist/app-audio/{ring,downmix,
source,processor}.js` emitted; prettier clean on every file touched.
Server, e2e, docs build and layer untouched and not re-run. Nothing
committed — awaiting review.

## 2026-12-27 · app-audio-worklet AW3: the surround downmix — one table, tests first

AW2 committed as `9144785` at the maintainer's go-ahead ("commit AW2 and
start AW3"). AW3 is the smallest slice of the series by design: the
production change is `client/public/app-audio/downmix.js` and nothing
else — AW2 put the map in exactly one place so this would be true.

**Red first, as the plan asks.** Tests 35–38 replaced AW1's 9–11 (which
had pinned the center-drop) in the characterization file, through one
helper: a distinct tone per input channel (even frequencies, each a
whole number of cycles in the half second measured, so no tone leaks
into another's Goertzel bin), every channel's gain measured as its
tone's Goertzel magnitude in the bus over the channel's own. On the AW2
table they failed for the right reason — the center contributed
1.7e-16 where 0.707 was expected. Then 39 and 40, the two guards that
must be green before AND after: 39, a 5.1 source with every channel at
full scale (in phase — the gains sum to 2.41 at the peak — and a tone
per channel; 48 and 44.1 kHz) is clamped to ±1 and never NaN; 40,
stereo and mono bit-identical to before AW3 — an FNV-1a over the raw
float bits of both buses, one second of audio plus two bursts past the
drain so the hold and the re-anchor are inside the hash. The two hashes
were recorded on the AW2 tree by that very code (`32df266a` stereo,
`7d3e89c5` mono) before the table was touched, and matched after. The
module file's table test joined the red set with five cases: the table
itself, the unknown-count fallback, FL/FR never moving in any layout,
rows as fresh copies (a caller cannot corrupt the table), and −3 dB.

**The table (AW-D1, ruled 2026-12-27).** ITU-R BS.775: FL/FR at unity
into their own bus; the center and every surround at −3 dB (`Math.SQRT1_2`)
into BOTH buses; the LFE contributes nothing. Layouts are assumed by
count — the wire carries nothing else — the way WASAPI and PipeWire
order them: 3 = FL FR FC, 4 = quad, 6 = 5.1, 8 = 7.1. An unknown count
(5, 7, 12…) plays its first two channels and drops the rest: the best
guess without a layout. The ring's "a channel nobody hears" shortcut
skips the LFE row at no cost. Measured: 62/62 (39 + 23) with only
`downmix.js` changed — "a table change and nothing else" held.

**Live.** No surround endpoint is reachable on this machine (PipeWire,
48 kHz stereo), so the slice is unit-level only and the checklist now
says so (a new "Per-app audio" section with all three rows: Chromium
end-to-end open, Firefox not run, 5.1/7.1 not reachable). The real
engine could still be asked one question in the isolated headless
Chromium against the served build: a 6-channel message through the
actual port, rendered into a 2-channel output — FL (1, 0), FR (0, 1),
**FC (0.7071, 0.7071)**, LFE (0, 0), BL (0.7071, 0), BR (0, 0.7071);
peak 0.477, all finite. The engine and the unit suite agree to four
decimals.

**Slips, all mine, all in the tests.** The harness's `sine` is `(rate,
freq, seconds, channels, amplitude = 0.5)` and I passed the amplitude
in the seconds slot three times — which is why 39 first read an RMS of
0.354 (a 0.5-amplitude tone), `expectGains` was 0.2 s at amplitude 1
(it would have hit the clamp once the table landed), and the
fingerprint covered half a second. Then the probe's hash came back as
FNV's offset basis for both cases — `concat` takes an ARRAY of blocks,
not two blocks — and 260 quanta is 33,280 frames, not "one second plus
two bursts" (375 + 16). Each was found by reading the number before
trusting it, never by weakening an assertion.

Gates on the AW3 tree: `pnpm typecheck` PASS, `pnpm lint` PASS (the six
pre-existing warnings, 0 errors), client 682/682 (64 files; 620 + 39 +
23), client build green with `dist/app-audio/downmix.js` carrying the
new table, prettier clean on every file touched. Server, e2e, docs
build and layer untouched and not re-run. The `SettingsPage.test.tsx`
teardown race noted in AW2 stands. Nothing committed — awaiting review.

## 2026-12-27 · app-audio-worklet: the Firefox row, and an `OfflineAudioContext` lesson

AW3 committed as `e5d0fec` at the maintainer's go-ahead, with Playwright
Firefox approved for install in the same breath. `pnpm exec playwright
install firefox` from `e2e/` pulled Firefox 155 (Playwright build 1543;
Playwright has no Fedora build and fetched the Ubuntu 24.04 fallback,
which launches on this machine without a single system library added —
none were installed). The plan's AW2/AW3 gate — the ES-module worklet in
a real worklet scope in BOTH engines — is now met: the served `dist/`,
the isolated headless browser, `addModule` + `OfflineAudioContext`, and
every number matches Chromium to the digit. Stereo 48 kHz: RMS 0.3536
(the ideal), 440 Hz, L ≡ R, drained to silence; 44.1 kHz source: 0.3534;
the 5.1 message into a 2-channel output: FL (1, 0), FR (0, 1), FC
(0.707, 0.707), LFE (0, 0), BL (0.707, 0), BR (0, 0.707); the old name
`relay-app-audio` rejected. The checklist's per-app section and
CONTEXT's status line say so.

**The lesson, worth its paragraph.** The first Firefox run looked wrong:
RMS 0.338 at "402 Hz" and a 5.1 window of all zeros — while Chromium was
exact on the same build. Measuring instead of guessing: the 2-channel
message's first nonzero output frame was 3073, and the 6-channel
message's 83969 — in both cases the message had been posted immediately
before `startRendering()`. Firefox's `OfflineAudioContext` starts
rendering BEFORE a just-posted port message is dispatched to the audio
thread; the bigger clone lost the race by more (1.75 s of rendering).
With a 200 ms settle after the post, the same 6-channel message rendered
`firstNonzero=1, lastNonzero=47999` — exact. This is a property of
offline rendering as a harness (Chromium flushes pending messages
first), not of the worklet: a real-time context runs continuously and
messages land between quanta. Anyone probing a worklet with an
`OfflineAudioContext` in Firefox should let the message land first; it
is written into the checklist row. No production code changed; nothing
here is committed.

## 2026-12-27 · SettingsPage: the probe outliving its page — the teardown race closed

A test-only race, seen once in the app-audio AW2 gates under four
concurrent jobs and not reproducible since (six concurrent client runs
plus typecheck and build: 3,720 tests, zero rejections): when
`SettingsPage.test.tsx` ends before `LayerStatusCard`'s mount probe has
resolved, the probe's `setState` lands after jsdom is torn down and
react-dom's `resolveUpdatePriority` reads `window` — two unhandled
rejections with every test green. The card already guarded its launch
wait with an `AbortController` ("Check again or unmount ends it"); the
probe had no such guard.

- `LayerStatusCard.tsx`: the probe gets the same guard — a `probeWait`
  controller; `runProbe` retires the one before it (so a slow answer
  never overwrites a fresh one — a second, latent race), and the mount
  effect's cleanup retires the last.
- `LayerStatusCard.test.tsx`: the deterministic half, red first — the
  mount's probe held, Check again starting a second, the second
  answering "running" and the first "absent" last: the card keeps the
  fresh answer. (The teardown half cannot be made deterministic from
  inside a test: it needs the environment to be gone.)

Both files carried pre-existing prettier drift (the `CardState` union
was hand-wrapped); prettier's output is committed with the fix. Gates:
`pnpm typecheck` PASS, `pnpm lint` PASS (six pre-existing warnings, 0
errors), client 621/621 (62 files) twice. Off `main` on its own branch
at the maintainer's go-ahead.

## 2026-12-27 · app-audio-worklet AW4: the playout target and the drift controller — the cushion replaces the knife edge

Rulings taken at the maintainer's ("go with your recommendations"): AW-D2
yes, 40 ms, the proportional controller; the stale-sweep unit fixed and
folded in; 34b kept. The AW3 commit is `e5d0fec`; the Firefox row's
records `1e9490c`; the SettingsPage teardown race closed on its own
branch (`settings-flake`, `cd15f92`).

**Tests first, red.** 41 — the guard: with `targetMs: 0` the AW3 jitter
rows (4, 8, 14, 18 of 21) return, proving the target is what holds the
cadence; 42 and 42b — a source 100 ppm slow, then fast, for ten
simulated minutes; 43 — a delayed packet. On the AW3 code: 42 underran
with a mean fill of 4.7 ms, 42b's fill climbed, 43 dipped to zero, 34b
still showed AW3's rows. Then the design, in two parts, with two places
where the plan's sketch was refined:

- **The gate** (`source.js`): a source holds playout until it buffers the
  target — 40 ms of SOURCE frames, ~2 packets of the Audio Layer's 10 ms —
  or the first packet has waited the target's worth, so a short burst
  still plays (40 ms late: a notification sound is late, not lost). A
  source that already holds the target starts at once, which is why
  AW1–AW3's big-message pins stay exact. After a drain the gate closes
  again; the re-anchor stays the last resort.
- **The controller**: proportional on the smoothed fill error (α = 1/8,
  ~21 ms), gain 0.02, the step correction capped at ±0.1 % (Firefox's
  cap). Time constant ≈ target / (128 × gain) = 2 s; the steady-state
  offset under a 100 ppm drift is 100 ppm / gain = 0.5 % of the target —
  0.2 ms. `targetMs: 0` switches both off.
- **The stale sweep**: `STALE_AFTER = 10` seconds; tests 30–32 and the
  module test flipped with their titles.

**What the suite taught, in order.** (1) The controller sheds ANY excess
fill at 0.1 %, so every AW1 one-shot pin (a 100 ms message at once is
60 ms of excess) was resampled by it — 25 tests. They pin the ring, the
map, the cap and the sweep, not the controller, and the real system never
sends a 100 ms message at once; so the AW1 suite runs with `targetMs: 0`
and says so in its header, while the target is pinned with its default by
the tests that build their own processor (3, 34, 34b, 41–43 and the
module tests). (2) A real design flaw, found by the module tests: the
smoothed fill started AT the target, so a source opening UNDER it — the
post-stall case — read as over for a few quanta and the controller
briefly played it faster, draining it further. The EMA now starts from
the first measured error and resets on re-gate. (3) A one-shot burst that
opens under the target is stretched 0.1 % (1.7 cents) by a controller
hoping for a cushion that is not coming — bounded, inaudible, pinned.
(4) A message of exactly the target never drains in fifteen quanta: as
it plays its fill drops under the target and the controller stretches it
— two frames short. (5) **The plan's test 43 premise was wrong in two
ways, and the measurements said so.** ONE late packet is absorbed even
without a target, at any phase and however late (measured to 50 ms): the
packets behind it arrive on time, so the gap never exceeds two packet
periods, which the bare cycle's high point covers. The disruption that
breaks a cadence is a STALL. Measured at the plan's cadence, phases with
≥ 1 underrun out of 21 — stall / gap / bare / target: 1 / 20 ms / 0 / 0;
2 / 30 ms / **20 / 0**; 3 / 40 ms / **21 / 0**; 4 / 50 ms / 21 / 16;
5 / 60 ms / 21 / 21. A 40 ms cushion holds a three-packet stall in every
phase where the bare stream drops out in every phase, and honestly runs
out at 50 ms. (6) TypeScript earned its keep: `trailingSilence` takes an
ARRAY of buses; the AW4 runner passed one bus, and `buses[0].length` on a
sample is `undefined`, so every underrun count in the runner read 0 — for
the wrong reason — and one false conclusion ("the bare 48 kHz cadence
absorbs a 30 ms gap") was drawn from it and is corrected here: it drops
out (6 silent quanta, 480 frames). The 44.1 kHz stall table used `measure`
and was never affected.

**The numbers, real.** 42: 100 ppm slow for ten minutes — 0 underruns,
mean fill 39.8 ms, min 29.8, max 44.6, correction −260 ppm. 42b: fast —
held the same way, +74 ppm. 43 on the quantum cadence: a 30 ms delay dips
the fill to 23 ms and recovers; bare, 6 silent quanta. 34b: 0 in every
row, 10 ms of jitter included. Live, both engines against the served
`dist/`, identical to the frame: a 20 ms burst plays at frames 1921–2880
with the target and 1–959 without — the gate holds exactly 1920 frames;
a 1 s one-shot ends 46 frames early (the cap sheds 48 frames a second).

Slips in the test code, all found by reading a number: 40 ms is 1920
frames at 48 kHz, not 4800; the EMA adds the difference, not the error;
`fill()` writes at a bus's START, so a long bus overwrote its first 128
frames every quantum; `TARGET_MS` is the source module's; the sweep
lands a second after the advance; the harness's schedule queue sorts the
whole pending list per burst (hopeless for 60,000 packets — the runner
delivers at quantum granularity instead, which is also the real thread's
rule); packets posted strictly in order head-of-line-block; a stall at
packet 200 sat past `measure`'s 2 s window.

Gates on the AW4 tree: `pnpm typecheck` PASS, `pnpm lint` PASS (the six
pre-existing warnings, 0 errors), client 691/691 (64 files; 620 + 43 +
28), client build green with the controller in `dist/app-audio/source.js`,
prettier clean on every file touched. Server, e2e, docs build and layer
untouched and not re-run. Nothing committed — awaiting review.

## 2026-12-27 · OSS4: MIT for the repo, and honest public prose

D1 lands. Root `LICENSE` is the MIT text, byte-copied from the
submodule's own `LICENSE` (the same template, no typos) with the
copyright line changed — **to the plan's default,
`Copyright (c) 2026 rhian-cs`**, the name `layer/app/build.rs` already
embeds as "© 2026 rhian-cs". D1 flagged this line as not yet
confirmed: the maintainer's call at review — a legal name is a
one-line change. `"license": "MIT"` in the six manifests (root,
`server/`, `client/`, `shared/`, `e2e/`, `docs/`), inserted after
`version`; `private: true` stays everywhere, nothing publishes to
npm. README: a `## License` section (MIT; one line crediting
`@ventsin/audio-capture`, MIT, for the Audio Layer's capture
engines) and, under Development, the `git submodule update --init`
step in the install block plus a sentence on what needs it.
`docs/audio-layer.md`: the parenthetical "while the repository is
private, sign in to download" deleted — not reworded to "public";
the sentence becomes true on the day of the flip. README's "A hosted
copy arrives with public availability" stays — rewritten at the
flip with the Pages URL. CONTEXT unchanged: no line outside the
licensing section (OSS5's) stated the old reality, and there is no
root-file inventory to grow. The Cargo workspace's manifests carry
no `license` field either (`publish = false`) — not in the plan's
list; flagged for the maintainer.

**Gates (the plan's set):** `pnpm typecheck` green (docs, server,
client); `pnpm lint` 6 warnings / 0 errors (pre-existing); `pnpm
test` client 692/692 (64 files), server 223/223; docs build
(`pnpm --filter @amphi/docs build`) green in 8.6 s — dead links
pass, and the built `audio-layer.html` no longer carries the
sign-in sentence; `pnpm run licenses` exit 0 — and the regenerated
`server/THIRD_PARTY_NOTICES.txt` is **not** unchanged (+44/−5), which
the plan did not expect. Controlled test: HEAD's manifests (without
the `license` field) regenerate to the identical +44/−5, so the
drift is pre-existing, not this slice's — the NOTICE was last
generated at `bcf1930` (2026-10-05) and the server's tree has moved
since (fastify 5.12.5 → 5.12.7, `@fastify/static` 10.1.5 → 10.1.7,
`@fastify/websocket` 11.3.1 → 11.3.4, `@fastify/cors` 11.3.0 →
11.3.1, better-auth 1.7.7 → 1.7.12; `ws@8.22.0` and
`@amphi/shared@0.6.0` never listed). Left as found: the About page
serves this file, so catching it up is its own slice. (Note: `pnpm
licenses` is pnpm's built-in — exits 1, wants a subcommand; the
script is `pnpm run licenses`.) Prettier: README and the six
manifests clean (as before); `docs/audio-layer.md` pre-existing
flagged, 6 changeable lines before and after — zero new deviations;
`LICENSE` has no extension, the walk skips it. The flagged set vs.
the OSS2 baseline only shrank (three files AW and the SettingsPage
fix formatted). Committed on `open-source` — rebased onto `main` at
`5f6902e` first — unpushed.

## 2026-12-27 · OSS4 addendum: the Cargo workspace says MIT too

Maintainer's call after OSS4's review flag: `license = "MIT"` in
`layer/Cargo.toml`'s `[workspace.package]`, inherited by both crates
via `license.workspace = true` (beside `version.workspace`). The
plan's OSS4 list named the six `package.json` files only; this closes
the gap so `cargo metadata` agrees with npm — both packages report
`license=MIT`, `publish=false` unchanged. Gates: `cargo fmt --check`
clean, `clippy --workspace -D warnings` clean, `cargo test` 57/57.
Committed on `open-source`, unpushed.

## 2026-12-27 · The server's third-party notices catch up, and a guard keeps them there

Maintainer's call after OSS4 flagged the drift.
`server/THIRD_PARTY_NOTICES.txt` was last generated at `bcf1930`
(2026-10-05); regenerating (`pnpm run licenses`) moves it +44/−5 —
fastify 5.12.5 → 5.12.7, `@fastify/static` 10.1.5 → 10.1.7,
`@fastify/websocket` 11.3.1 → 11.3.4, `@fastify/cors` 11.3.0 →
11.3.1, better-auth 1.7.7 → 1.7.12, and `ws@8.22.0` +
`@amphi/shared@0.6.0` listed for the first time. Regeneration is
deterministic (two runs byte-identical, 253 lines). Why it drifted
unnoticed: the About page fetches the client bundle's
`third-party-licenses.txt` (rollup-plugin-license, rebuilt on every
Vite build), while the server's NOTICE is only copied into the image
(`COPY server server`) — nothing rendered it, nothing checked it.

Three legs so it cannot drift again — for any agent, present or
future: (1) root script **`licenses:check`** = `pnpm run licenses &&
git diff --exit-code server/THIRD_PARTY_NOTICES.txt`; (2) the release
**`checks` job runs it** right after install (the only CI the repo
has — there is no PR workflow), so a stale copy blocks a release;
(3) **AGENTS.md §3** gains the rule: the file is generated, never
hand-edited, and any slice that moves `server/package.json` or
`pnpm-lock.yaml` regenerates it in the same commit. CONTEXT's
"Attribution design" bullet (now precise about which file the About
page reads) and the Deployment `checks` clause follow.

**Gates:** the negative test first — with the stale file in the
working tree, `pnpm run licenses:check` exits 1 and prints the
drifting packages; the positive (exit 0) only holds once the fresh
file is committed — `git diff --exit-code` reads the commit, as it
must in CI — so it runs after this commit. The YAML parses; 8 action
pins, same set; prettier: `release.yml` and `package.json` clean as
before, `AGENTS.md` and `CONTEXT.md` pre-existing flagged with zero
new deviations. For the record: `pnpm licenses` is pnpm's built-in
(exits 1, wants a subcommand) — the script is `pnpm run licenses`.
Committed on `open-source`, unpushed.

## 2026-12-27 · OSS4 fix-up: the LICENSE names the holder

Maintainer's decision on OSS4's open call: the LICENSE's third line
reads `Copyright (c) 2026 Rhian Moraes` (was the plan's default,
`rhian-cs`). The Windows exe's embedded `LegalCopyright`
(`layer/app/build.rs`, the VERSIONINFO resource) follows the LICENSE —
the same legal statement in a second place; `CompanyName` stays the
`rhian-cs` handle (a brand field, as on GitHub and Docker Hub). Gates:
`cargo fmt --check` clean, Linux `cargo check --features engine`
clean, `cargo xwin check --target x86_64-pc-windows-msvc --features
engine` green in 8.2 s — the path that compiles the resource.
Committed on `open-source`, unpushed.

## 2026-12-27 · OSS5: the rules stop encoding the old gate

The last records-and-rules slice of the open-source series
(`.scratch/OPEN-SOURCE.md`); the flip itself is the maintainer's. With
MIT on the tree (OSS4 + addendum + fix-up) the old gate — "upstream is
UNLICENSED, nothing containing the vendored code may be publicly
released", rule 5, and its echoes — is false, so it goes:

- **AGENTS.md §5** replaced: "Third-party code (the capture-engine
  submodule)" — the one submodule, pinned and bumped deliberately; the
  one narrow interface `engine_ffi.{h,cpp}` → `engine_ffi.rs`; the MIT
  notice generated in CI, never hand-maintained; the empty-dir fix.
  **§9**: "mic paths in borrowed Relay code" → "in the capture
  engine"; the hard limit "no public release of Relay-derived builds
  (rule 5)" deleted. §1 unchanged.
- **CONTEXT.md**: "Attribution & licensing situation" rewritten to the
  MIT truth (repo MIT; the submodule; the worklet ours; publishing
  state — Docker Hub public, GitHub private until the flip, D2/D2b to
  be dated when it happens; the courtesy message is not a gate); the
  "Attribution design" bullet kept. The ground-rules bullet that
  restated the old §5 verbatim now restates the new one. Human queue:
  the upstream-license conversation closes — what remains is the flip
  checklist and the trademark search. Deployment: Docker Hub's "the
  image carries no Relay-derived code" reason dropped; the release
  assets' "sign-in-only, rule 5" is now "a GitHub fact while the repo
  is private, not a rule". Non-goals: the mic bullet names the capture
  engine. A dated OSS-series entry (OSS1–OSS5 with commits) joins the
  AW entry. Version history (v0.1.2's vendored runtime, v0.3.0's
  vendored engines) left as shipped — true then.
- **`release.yml`** header: the Docker Hub parenthetical loses its
  "no Relay-derived code" reason. `docs.yml`'s "while private" comment
  is the flip's own checklist — untouched.
- **`.scratch/TASKS.md`** (untracked): the Human queue item struck
  through and closed; the standing rule "vendored Relay code keeps
  attribution intact in its own module dir" → "the capture-engine
  submodule stays pinned and attributed".
- **The folder-level `AGENTS.md`** (outside the repo): the
  `worktree add` recipe gains `git -C <name> submodule update --init`,
  and the prose says why.
- Left alone on purpose: `layer/app/ffi/engine_ffi.h` and `build.rs`
  cite "rule 5" and the new §5 says exactly what they cite; the AW
  code comments ("as the vendored file") describe the past accurately;
  old release notes keep their sign-in sentences (D2b).

**Gates**: prose only — the live-file sweep for the gate vocabulary
is empty (history and "retired"/"closed" mentions aside); YAML
parses, 8 pins unchanged; prettier clean on `AGENTS.md` (its one
pre-existing `*why*`) and `release.yml`; CONTEXT's seven pre-existing
hunks are the same seven, grown only where edited lines sit inside
them — zero new hunks, the new ground-rules bullet in none; no
codespan of mine crosses a line. Committed on `open-source`,
unpushed; OSS1–3 are on `main` already, OSS4 onward are not.

## 2026-12-27 · DOCS-PAGES PG1: the docs workflow switches on

The repo went public today (the OPEN-SOURCE flip, D2/D2b) and Pages
was enabled with Source "GitHub Actions" (`POST /repos/…/pages`,
`build_type: workflow` — `has_pages: true`, `https_enforced: true`,
nothing deployed yet). Plan: `.scratch/DOCS-PAGES-GO-LIVE.md` (v2;
decisions D1–D7 ruled by the maintainer). Branch `docs-pages`, off
`main` at `c2f3709`. One file of substance:

- **`.github/workflows/docs.yml`**: `on:` gains `push` to `main`
  filtered on `paths` — `docs/**`, `pnpm-lock.yaml`,
  `pnpm-workspace.yaml`, the workflow itself — and keeps
  `workflow_dispatch` (D2: push only, no `pull_request` — ruled "just
  push to main"). The README is not a build input, so it is not in
  the filter, unlike the private-era comment's sketch.
  `concurrency` `cancel-in-progress` → `false` (D3 — never cancel an
  in-flight deploy; VitePress's guidance). The deploy job's gate
  `!github.event.repository.private` → `github.ref == 'refs/heads/main'`
  (D4): a dispatch from a feature branch builds the artifact and stops
  — which is also this series' smoke test.
  Header comment rewritten for the public era; the five SHA pins are
  byte-identical here (PG2 moves them).
- **CONTEXT.md**, Architecture table, `docs/` row: the closing
  sentence's go-public instructions → what the workflow now does.
  The "Publishing state" bullet (still "PRIVATE until the flip") and
  the human queue's Pages item are rewritten once, in PG3, with the
  URL — not half-dated here.

**Why no `pull_request` trigger**: outside PRs are possible now, and
the docs build's dead-link check is the site's only pre-merge gate;
the maintainer chose push-only (D2, ruled). A PR that breaks a link
shows as a red push run after merge — accepted.

**Gates**: `pnpm --filter @amphi/docs typecheck` and `build` green
(the build is the dead-link test); YAML parses; `prettier --check`
clean on `docs.yml`; `docs/` reads nothing outside itself (no `../`,
no workspace deps), so the `paths` filter is the whole build input.
The workflow has never run on GitHub — its first run is PG2's smoke
test from this branch. Committed on `docs-pages`, unpushed.

## 2026-12-27 · DOCS-PAGES PG2: the pins catch up

D7, ruled "do this too" — the five `docs.yml` pins move from their
node20-era majors to the current ones, before the first deploy, so
the site never deploys on a deprecated runtime. Each tag dereferenced
to its commit (annotated tags followed), each commit verified to
exist, each crossed major's release notes read for this workflow's
inputs:

- `actions/checkout` v4.4.0 `11d5960a…` → v7.0.1 `3d3c42e5…`. v5:
  node24, runner ≥ v2.327.1 (hosted runners are far past it). v6:
  persisted credentials move to a separate file — nothing here reads
  them. v7: blocks checking out fork PRs under `pull_request_target`
  / `workflow_run` (neither used), ESM internals.
- `pnpm/action-setup` v4.3.0 `b906affc…` → v6.1.1 `73e46992…`. v4.4/v5:
  node24. v6: pnpm v11 support; the v6.1.1 README opens "supports pnpm
  v12 and earlier" and covers this exact pairing with `setup-node` —
  the repo's exact `pnpm@12.8.1` pin is unaffected by the open
  "range installs an old 12.x" issue. `version` still defaults from
  `packageManager`; the comment stays true. The README also
  advertises `pnpm/setup` (one action for pnpm + a runtime) — not
  adopted: two actions is VitePress's recipe, and restructuring is
  not this series' topic.
- `actions/setup-node` v4.4.0 `49933ea5…` → v7.2.0 `8fccf151…`. v5:
  node24 + automatic caching from `packageManager`; v6 limits that
  auto-cache to npm — the explicit `cache: pnpm` stays, as the file
  has it. v7: ESM, two new outputs, fixes. `node-version` and `cache`
  unchanged.
- `actions/upload-pages-artifact` v3.0.1 `56afc609…` → v5.0.1
  `184611a9…`. v4: dotfiles excluded by default — the dist has none
  (115 files, verified). v5: wraps `actions/upload-artifact` v7
  (SHA-pinned upstream), adds `include-hidden-files` (not needed).
- `actions/deploy-pages` v4.0.5 `d6db9016…` → v5.0.1 `368f8252…`. v5:
  node24 only; `page_url` output identical.

CONTEXT's docs row ("CI actions pinned to full commit SHAs with
version comments — audit L5, both workflows; bump SHA + comment
together") stays true. `release.yml`'s pins are a slice of their own
(it builds images and binaries; a different review).

**Gates**: YAML parses; five pins, zero non-SHA `uses`; each SHA
re-resolved live from its tag after the edit; prettier clean on
`docs.yml`. Docs typecheck and build unaffected (no source touched;
PG1's green run stands). The real gate is the smoke run from this
branch — build green on the four new build pins, deploy skipped.
Committed on `docs-pages`, unpushed, on top of PG1.

## 2026-12-27 · DOCS-PAGES PG3: the README gets the URL, and the records say the repo is public

PG1 (`20a414f`) and PG2 (`a9141cd`) rode `docs-pages`, smoke-run green
from the branch, fast-forwarded onto `main` and pushed; the push run
`52192849218` deployed — build 29 s, deploy 8 s on `deploy-pages`
v5.0.1, zero annotations — and the site answered: `/`, `/usage.html`,
`/getting-started/docker.html` 200; `/nope/` VitePress's 404 page;
CSS/JS under `/amphitheater/assets/` and `/favicon.png` 200. The
`github-pages` environment turned out to be locked to `main` already —
GitHub does it at Pages enablement (D6 without the `PUT`). The branch
and worktree are gone. This slice, on `main` at the maintainer's
direction (no branch — prose only):

- **`README.md`**: _Documentation_ opens with
  <https://rhian-cs.github.io/amphitheater/> ("the same Markdown lives
  in `docs/`, and renders locally" + the unchanged `docs:dev` block);
  "A hosted copy arrives with public availability." goes.
  _Quickstart_'s "the docs pick up exactly here" links the hosted "Run
  it with Docker" page directly (compose, Caddy TLS, firewall; DuckDNS
  beside it) — a judgment call, flagged to the maintainer; the
  `#documentation` anchor still exists.
- **CONTEXT.md**: a dated DOCS-PAGES series note after the OSS note
  (the OSS note's "Nothing pushed; the flip is the maintainer's"
  stays as the record of OSS5's day; the new note says the flip is
  done); "Publishing state" — PRIVATE until the flip → public since
  2026-12-27 (D2/D2b), the URL, the sign-in sentence dropped; the
  docs row — "(future GH Pages URL)" → "(the GH Pages URL)", "Live at
  … since 2026-12-27; the `github-pages` environment is locked to
  `main` — by GitHub, at enablement"; the human queue — the flip item
  → the first public release tag (the trademark search and the
  courtesy message stay); Deployment — the assets' "sign-in only while
  private" → "without a sign-in since the repo went public".
- **`.scratch/OPEN-SOURCE.md`** (untracked): flip step 7 struck.

**Not done**: the in-browser check (styles painted, mermaid rendered) —
no Playwright browser binary matches the installed tooling (the MCP
server wants chromium-1248, `playwright-cli` wants firefox-1578 or
Google Chrome; the cache holds 1243/1543); nothing installed without
the maintainer's say. curl covered every Pages-specific risk (paths,
base, 404, assets); the mermaid runtime is the same build verified
locally.

**Gates**: prose only — the live-file sweep (`README.md`,
`AGENTS.md`, `CONTEXT.md`, `docs/**/*.md`) for "PRIVATE", "sign-in",
"hosted copy", "until the flip", "go-public day", "dispatch-only" is
empty outside dated history; prettier clean on `README.md`; CONTEXT's
seven pre-existing hunks are the same seven; HISTORY's 56 the same
56; no codespan of mine crosses a line. On `main` (the maintainer's
call — no branch), unpushed.

## 2026-12-27 · v0.6.1 released: steady per-app audio, and the first public release

A maintenance release — everything since the v0.6.0 tag (`04d59b9`),
none of it on the wire — and the first release from the public
repository (the OPEN-SOURCE flip checklist's step 6: the curated
notes name MIT and the MIT engine, and OSS3's notice rides along).
It carries the app-audio worklet series (AW1 `d1b58aa`, AW2
`9144785`, AW3 `e5d0fec`, the Firefox row `1e9490c`, AW4 `fa880cd`;
on `main` as `c864eb3`), the Settings probe race (`5f6902e`), the
open-source series (OSS1 `f2afb93`, OSS2 `61161ae`, OSS3 `c86c7a8`,
OSS4 `9d06cf8` + addendum `5bbdc88` + the notices guard `fd249ba` +
fix-up `376f50d`, OSS5 `c2f3709`) and the docs site (DOCS-PAGES PG1
`20a414f`, PG2 `a9141cd`, PG3 `b2df40d`). User-facing: per-app audio
holds a 40 ms playout cushion under a drift controller, 5.1/7.1
sources mix their centre and surrounds at −3 dB into both buses, and
the Audio Layer card's probe cannot overwrite a fresher answer.
Nothing under `server/` or `shared/` changed but the `license` field
and the regenerated notices; `PROTOCOL_VERSION` still 7, layer
protocol still 1.

All six package.jsons bumped 0.6.0 → 0.6.1 together (root, server,
client, shared, e2e, docs; lockfile untouched); layer Cargo stays its
own 0.2.0. Curated notes at `.github/release-notes/v0.6.1.md` (wins
over `--generate-notes`). **One trap, found before it bit:** the
server's generated `THIRD_PARTY_NOTICES.txt` lists
`@amphi/shared@<version>` (line 69), so the bump alone would have
left it stale — and `licenses:check` is the release `checks` job's
first gate. `pnpm run licenses` ran as part of the release slice:
one line changed (`0.6.0` → `0.6.1`), byte-identical across two
runs. Server health reads `pkg.version` → `0.6.1`.

Gates measured on the release tree before tagging: server 223/223,
client 692/692 (64 files; 620 + 43 + 28 + 1), typecheck PASS, lint
PASS (six pre-existing warnings, 0 errors), client + server + docs
build green, browser e2e 18/18 (24.7 s). The layer moved under
OSS1–OSS4 since v0.6.0, so its release-job steps were re-run on this
tree: `cargo fmt --check` clean, `cargo clippy --workspace
--all-targets -- -D warnings` clean, `cargo test` 57/57 (8 + 20 +
22 + 7), and both release builds with the real engine green — Linux
(7.4 s) and the Windows cross via cargo-xwin (6.4 s); the layer tree
is byte-identical to `376f50d`'s. Prepared on `main` in
`main-worktree` (where the 0.5.1 and 0.6.0 release commits were made
— the reflog says so). Tag `v0.6.1` + push at the maintainer's
explicit request (2026-12-27).

## 2026-12-27 · release-pins: release.yml's five actions leave Node 20

The v0.6.1 release run (`52196850183`) was green with a warning on
every job: "Node.js 20 is deprecated. The following actions target
Node.js 20 but are being forced to run on Node.js 24" — `checks`
(checkout v4.4.0, pnpm/action-setup v4.3.0, setup-node v4.4.0),
`docker` (checkout, docker/login-action v3.7.0,
docker/build-push-action v6.19.2), `layer` (checkout). Five distinct
actions, not three — the per-job lists are all in `gh run view`; my
first read saw only its tail. GitHub's timeline, from their
changelog: Node 20 EOL April 2026; runners defaulted to Node 24 on
2026-06-16; Node 20 removed from the runners on 2026-09-23. Past
that date a `node20`-declared action is simply launched on Node 24 —
the run proves it for all five — so nothing is broken; the slice is
for the untested combination (the old versions never ran on Node 24
for their authors; the majors where the fixes land are the new
ones), for the frozen old versions, and for the signal-to-noise of a
warning on every release.

PG2 (`a9141cd`) had left release.yml as "a slice of its own": its
gate was the smoke run from the branch, and release.yml triggers only
on `v*` tags — no way to run it without cutting a release, and it
builds the image people pull. This is that slice: branch
`release-pins`, worktree `release-pins/`, off `9c1af9d`, created per
the folder recipe (worktree, `.scratch` link, submodule at the same
`d39b7e7` pin). Seven `uses:` lines, SHA and version comment moved
together: actions/checkout v4.4.0 → v7.0.1 ×3,
pnpm/action-setup v4.3.0 → v6.1.1, actions/setup-node v4.4.0 →
v7.2.0 — the three identical, SHA for SHA, to docs.yml's pins, so
PG2's review of their majors stands (same inputs: `cache: pnpm`,
`packageManager`, no `pull_request_target`); docker/login-action
v3.7.0 → v4.8.0 (`8aa5831`), docker/build-push-action v6.19.2 →
v7.4.0 (`c3c9e26`) — each SHA resolved live from its tag. The two
docker majors read for this job: v4.0.0 is Node 24 + ESM + deps (the
v4.x minors add the Docker Hub OIDC flow and ECR tweaks; username +
password is untouched); v7.0.0 is Node 24 + ESM + deps, minus the
deprecated `DOCKER_BUILD_NO_SUMMARY` and
`DOCKER_BUILD_EXPORT_RETENTION_DAYS` envs and the legacy export-build
summary — none used here (`context: .`, `push: true`, `tags:`);
v7.1–v7.4 are git-context queries, an error helper, a
metadata-injection guard, deps. `dtolnay/rust-toolchain` left as is:
composite, no Node; its `# v1` is a branch that has moved on since
the pin (tip `d915a31`), a separate call.

Gates on the slice tree, PG2's: YAML parses (jobs checks, docker,
layer; trigger `push`); 8 `uses:`, zero non-SHA, every one with a
version comment; each of the five re-resolved from its tag after the
edit and `runs.using: node24` at the pinned commit (read from
action.yml there); prettier clean on release.yml; CONTEXT's six and
HISTORY's 51 pre-existing hunks the same; `actionlint` is not
installed and was not installed — no source touched, so the 0.6.1
gates stand. The real gate is the next tag: a misbehaving docker job
would leave that release with binaries but no image (the `layer` job
is a sibling, not a dependent), and a re-run uses the workflow at the
tagged commit — the fix would be a tag re-point (v0.4.0's precedent)
or a patch. UNCOMMITTED on the branch at the maintainer's request
(2026-12-27); commit, merge and when it meets a tag are the
maintainer's.

## 2026-12-27 · TA1: no mute or slider on a stream without sound

The ask: hide the volume slider and mute button on other people's
webcam tiles — a camera is video only (rule 9), so the pair controls
nothing. The catch: a viewer cannot tell a webcam from a screen. D7
ruled the stream source-neutral and WC5 (`source` on the wire) was
declined, so the tile cannot key on a kind — and it does not. The
pair is keyed on the landed audio track, `WatchedShare.audio`
(`media/watchClient.ts` `emit()` sets it once the share's audio
consumer lands; a camera publishes no audio producer, so it never
is). D1 ruled by the maintainer 2026-12-27 ("go with your
recommendation"): EVERY stream without an audio track loses the pair —
a silent screen share (a window picked without sound, Firefox's
picker without "share audio", app audio of none) is the same dead
control. D2: the landed track, no plumbing. TA2 (an `isAudioPending`
flag so the pair shows from the announced producer, before its track
lands) stays optional — only if the one cosmetic shows on hardware: a
screen share's video consumer lands about one consume round-trip
before its audio (`mediaRequest` is FIFO, one outstanding), so the
pair appears just after the tile. Invisible at rest on desktop (the
overlay is hover-revealed); below `sm` a one-time ~120 px shift of
the right-aligned row. `useShareVideo` already swaps `srcObject` at
that instant — the controls arrive with the sound. A camera never has
the window. Plan: `.scratch/TILE-AUDIO-CONTROLS.md`.

`ShareTile.tsx`: `const hasAudio = share.audio !== undefined` gates the
mute button and the slider (`!isStrip && hasAudio`); pin, fullscreen,
PiP and stats stay — they are about the picture — and the overlay is
never empty in production (`ShareTiles` always passes `onTogglePin`;
the no-pin layout is tests only). `useTileAudio` and `useShareVideo`
untouched: `muted`/`volume` on a `<video>` with no audio track are
harmless. No i18n change (the tile keeps "{{name}}'s stream", D7; the
three keys stay for streams with sound). Autoplay is a non-issue: a
video with no audio track is never autoplay-blocked, so
`onAutoplayBlocked` cannot strand a silent tile muted with no Unmute
to recover. `SelfTile` already had no pair. Client-only: no wire,
protocol (7), server, or layer change — a tab on 0.6.1 keeps working.

Tests: +3 in `ShareTile.test.tsx` (no pair on a video-only share with
pin/fullscreen staying; the pair arrives with the track and leaves
with it; a silent strip tile is pin alone) and three assertions in the
webcam e2e (the viewer's camera tile has no Mute, no slider, one Pin).
A `video`-only `WatchedShare` literal now MEANS a silent stream, so
the 18 existing tests asserting on the pair gained an `audio` track on
their fixtures — mechanical, by exact line (8 one-liners + the strip
fixture in `ShareTile.test`, 15 literals in `ShareTiles.test`, 3 in
`RoomStatus.test`; `fakeTrack(kind)`). Both e2e synthetic captures are
`canvas.captureStream()` (video only), so every e2e viewer tile is a
silent stream now; nothing in `e2e/` queried the pair. Records riding
along: CONTEXT's client row, `docs/usage.md` (Watching), and three
CAPTURE-CHECKLIST rows in the Webcam section (the pair absent, no
empty pill; a cold deep-link onto a camera plays without a gesture;
the screen-with-sound pop-in that judges TA2).

Gates on the TA1 tree: server 223, client 695 (692 + 3), typecheck
green, lint the six pre-existing warnings / 0 errors, browser e2e
18/18, build incl. docs green. NOT run: the three manual rows (the
maintainer's, real camera + phone). Branch `tile-audio-controls`,
worktree `tile-audio-controls/`, off `9169122`; committed as `e9b863b`
(2026-12-27) — version and merge are the maintainer's.

## 2026-12-27 · TA2: the audio pair shows with the tile, never after it

TA1 (`e9b863b`) keyed the viewer tile's mute/slider on the landed
audio track, which left one cosmetic: a screen share's video consumer
lands about one consume round-trip before its audio (`mediaRequest` is
FIFO, one outstanding), so the pair appeared just after the picture —
unseen at rest on desktop, a one-time shift of the right-aligned row
below `sm`. The plan held TA2 behind a hardware verdict; the
maintainer's "commit and continue" was taken as the go-ahead, and TA1
had read the verdict as cosmetic only, so TA2 was worth its ten lines
either way: a late join (both producers in the `welcome` snapshot)
never had to show the window at all.

`media/watchClient.ts`: `WatchedShare.isAudioPending?: true` — set by
`emit()` while an audio entry for the stream exists without its
consumer. `emit()` now groups claimed-but-unlanded entries with their
stream (a tile still requires a landed consumer to appear — `if
(!group.some(entry => entry.consumer)) continue`), `consumerOf` looks
for the LANDED entry of a kind (pending ones share the group now), and
`watch()`'s catch gained an `emit()`: the entry may already be on the
record as pending audio, and the pair has to leave with it — the new
failure test caught that the catch never emitted (before TA2 an
unlanded entry contributed nothing to the snapshot, so it didn't
matter). `ShareTile.tsx`: `hasAudio = share.audio !== undefined ||
share.isAudioPending === true`. The floor that remains: a live start's
audio `new-producer` frame arriving after the video consumer has
already landed — the checklist row names it as TA2's known bound, not
a bug. Client-only: no wire, protocol, server, or layer change.

Tests: +2 in `watchClient.test.ts` (a gated wire — `watcherWithGatedAudio`,
the one-outstanding queue made visible: pending from the announcement
until the track lands, and nothing landed means no tile; a failed
consume retracts the flag and the tile stays) and +1 in
`ShareTile.test.tsx` (the pair while the sound is still landing; muting
then holds when the track arrives — born silent, no blip). The
optional field churned no fixture. Records: CONTEXT's client and
watchClient rows, the CAPTURE-CHECKLIST row that now reads as the
TA2 verification (the pair from the tile's first paint, cold join and
live start alike). Gates on the TA2 tree: server 223, client 698
(695 + 3), typecheck green, lint the six pre-existing warnings / 0
errors, browser e2e 18/18, build incl. docs green. On
`tile-audio-controls` after `e9b863b`, committed with this record
(2026-12-27) — version and merge are the maintainer's.

## 2026-12-28 · ST1: a packaged copy registers nothing (Store series opens)

Why: the Windows `.exe` gets SmartScreen's "unrecognized app" box on
every release. For an unsigned file the reputation is per file hash
and restarts at zero each release; Microsoft's SmartScreen
reputation doc (updated 2026-08) says there is no mechanism to
submit a file for review — the WDSI submission of v0.6.1 was closed
2026-12-27 with "no positive detection, no telemetry indicators…
no further action" (Defender never flagged it; the `mpcmdrun
-GetFiles` cab follow-up is for a real detection only). EV
certificates no longer bypass SmartScreen (since 2020), reputation
does not survive a certificate renewal, SignPath Foundation is
reputation-gated, and Azure Artifact Signing validates individuals in
the US and Canada only. An MSIX published through the Microsoft
Store is signed by Microsoft — the only route Microsoft documents as
never showing the download warning — and is free. Plan
`.scratch/STORE-MSIX.md` (ST1–ST6; D1–D6 ruled by the maintainer the
same day; the Partner Center identity values are in the plan —
public values). Branch `store-msix`, worktree `store-msix/`, off
`83a3d97`.

ST1 — the daemon must not register itself when packaged. A Store
install is an MSIX package: its manifest declares `amphitheater://`
(`uap3:Protocol … Parameters="%1"`), which the OS registers and
removes with the package; and under `packagedClassicApp` (D4) a
registry write from inside the package lands in a per-app private
hive no browser reads, pointing at
`C:\Program Files\WindowsApps\<PackageFullName>\…exe` — a path
every Store update replaces. `layer/app/src/scheme.rs`:
`ensure_registered` now asks `packaged_skip(has_package_identity())`
FIRST and returns `Registration::Skipped("packaged app (MSIX) — the
package manifest declares the scheme, nothing to register")` before
any registry read; for a bare exe the flow is BL2's, unchanged.
`has_package_identity` on Windows is one call —
`GetCurrentPackageFullName` with a null buffer, the size query:
`ERROR_INSUFFICIENT_BUFFER` means a package,
`APPMODEL_ERROR_NO_PACKAGE` a bare exe; only the positive answer
counts, so no other error can silence a bare exe's registration.
Elsewhere it is `false`. windows-sys 0.60 gains the feature
`Win32_Storage_Packaging_Appx` — one more feature on the existing
crate, no new dependency, `Cargo.lock` untouched. The module doc
gains the paragraph; `layer/README.md` "Launching from the browser"
gains "A packaged copy registers nothing (ST1)" (incl. the
package-private state dir). Records: CONTEXT's BL2 paragraph, its
Release pipeline bullet (the exe stays UNSIGNED by design; signing
is no longer "pending") and its status block; TASKS.md Task 7's
code-signing line.

Tests: +1 in `scheme.rs` — `a_packaged_copy_registers_nothing` pins
the decision on any host (the flag is a parameter; no disk is
touched): `true` → `Skipped` with the reason, `false` → `None` (the
backend runs). Gates on the ST1 tree: `cargo fmt --check`, `cargo
clippy --workspace --all-targets -- -D warnings`, 58 green (app 9 =
8 + 1, core 20, integration 22, golden 7), and the box's Windows
gate `cargo xwin clippy -p amphitheater-layer-app --all-targets
--target x86_64-pc-windows-msvc -- -D warnings` clean — the
`GetCurrentPackageFullName` binding compiles. NOT run: the packaged
row itself (needs ST2's package on the VM: install, start, the log
shows the skip; `amphitheater://` from a browser launches through
the manifest). UNCOMMITTED on the branch, pending review. Next: ST2
(`layer/store/`: `AppxManifest.xml` with the identity values, the
assets, `pack.ps1`).

## 2026-12-28 · ST2: the Store package — and the VM answers what the docs could not

ST1 is committed as `6a0eba2`. ST2 adds the package itself, on
`store-msix`, UNCOMMITTED pending review:

- `layer/store/AppxManifest.xml` — the identity values, `Version`
  stamped at pack time (committed `0.0.0.0`), `uap3:Protocol
  Name="amphitheater" Parameters="%1"` (Microsoft documents
  `Parameters` as supported for packaged full-trust apps: the daemon
  gets the launch URL as its first argument, as with the bare
  `.exe`'s own command), and `rescap3:MigrationProgIds` naming the
  bare `.exe`'s key `amphitheater` — Microsoft's documented route
  from an unpackaged app to its Store build ("How to transition
  users from your web unpackaged app to Store packaged app").
- `layer/store/assets/` — 44, 150 and 50 px PNGs from
  `brand/icon-512.png` via `layer/tools/gen-store-assets.py` (imports
  the tray-icon codec; pure stdlib; byte-identical on regeneration).
- `layer/store/pack.ps1` — one script for the VM and CI: stage,
  stamp, `MakeAppx pack /o`, a self-signed certificate with the
  manifest's `Publisher` as subject (reused while valid, never a
  `.pfx`, no password), `signtool sign /fd SHA256` with no timestamp,
  `-Install` to trust and install.
- `layer/core/tests/store_manifest.rs` — 4 rows pinning the
  identity, the protocol name against `LAYER_LAUNCH_URL`, the
  executable against the app's package name, `packagedClassicApp` /
  `mediumIL` / `runFullTrust`, and the three icon sizes (IHDR read).
- `layer/README.md` — "The Store package (ST2)".

**The VM gate (run over `ssh windows-vm`, elevated; the maintainer
installed the Windows SDK 10.0.26100.4188 with the direct
`winsdksetup.exe /features + /quiet /norestart /ceip off` — the VM
has no `winget`):**

- `MakeAppx` accepted the manifest first time ("Package creation
  succeeded") — the schema questions (uap3 `Parameters` inside
  `uap:Extension`, `rescap3:MigrationProgIds` under `uap3:Protocol`,
  the `uap10` attributes) are closed by the real validator. Offline
  XSD validation was tried and dropped: the SDK's XSDs import by
  namespace only, six component schemas live only inside
  `AppxPackaging.dll`, and the regex facets need MSXML.
- **Trust store:** with the certificate in `CurrentUser\TrustedPeople`
  only, `Add-AppxPackage` fails `0x800B0109` ("the root certificate
  … must be trusted"); `LocalMachine\TrustedPeople` installs, and
  `Get-AuthenticodeSignature` then reads `Valid`. A Root-store import
  is refused in a non-interactive session ("UI is not allowed").
  So `-Install` needs an elevated PowerShell — the doc's
  `LocalMachine` store is the right one; the plan's per-user store
  was wrong.
- **A packaged copy registers nothing:** three launches (AUMID,
  URL, `Invoke-CommandInDesktopPackage`), three `WARN scheme:
  registration skipped — packaged app (MSIX)` lines, the real key
  untouched, the private hive (`UserClasses.dat`) empty at 8 KB.
- **Both copies:** with the portable v0.6.1 `.exe` registered and
  on disk, `amphitheater://audio-layer` from the desktop session
  (ShellExecute, as a browser) started **the package** — no picker,
  no `UserChoice` written, the classic key left as it was. With the
  classic key pointing at a deleted exe (stale): the package. With
  the classic key deleted: the package. After uninstall: the classic
  handler again (the portable `.exe` started). So precedence on
  Windows 10 22H2 is the package's, and nothing needs cleaning up
  when the Store version installs over a portable one. What
  `MigrationProgIds` itself contributed is unobservable — the
  package wins with or without a classic key; it stays as the
  documented mechanism. (The SimpMusic report of an HKCU command
  shadowing the package did not reproduce.)
- **State:** the packaged daemon wrote its startup lines into the
  real `%APPDATA%\amphitheater-audio-layer\layer.log` — the file
  existed, so Windows opened it in place ("no virtualization for
  that file occurs", the 1903+ rule) and nothing landed under
  `LocalCache`. An upgrader's allowlist carries over untouched; the
  plan's "starts empty" was wrong. A fresh machine gets the private
  folder.
- **Uninstall** (Settings, by the maintainer): no registration for
  any user, `%LOCALAPPDATA%\Packages\<PFN>` and the
  `ActivatableClasses\Package` record gone; only an empty
  `UrlAssociations\amphitheater` key remains (Windows' own cache).
  Portable key, allowlist and log intact. The maintainer confirmed
  on the desktop: the tray icon and its menu, and a browser launch
  without a prompt that connects.
- `pack.ps1` was corrected by the real thing: Windows PowerShell
  5.1's parser found two syntax errors (`"$Exe:"` read as a scoped
  variable; a static method with a positional argument in an
  assignment), the runtime an empty `$PSScriptRoot` in a parameter
  default, the tool lookup an x86/x64 tie, and my own post-signing
  check was stricter than the installer (`Get-AuthenticodeSignature`
  wants a trusted root; `Add-AppxPackage` is the gate). Final run:
  exit 0 end to end.

**The finding that outran the series — the launch URL's trailing
slash.** The packaged launch arrived as `amphitheater://audio-layer/`
and the daemon logged `launch: unrecognized argument ignored (27
bytes)`. The portable `.exe`'s own log holds the same 27-byte line
from 2026-12-01T17:06 — its first browser test — and no `launch:
started from the browser` line has ever been written: Windows hands
every handler it launches (browsers, Run, MSIX activation) the URI
in canonical form, an empty path spelled `/`. The daemon has worked
all along — the URL is inert by the 2026-12-01 ruling — but the
launch log line never fired. Fix: `is_launch_url` accepts the
constant with one optional trailing slash (`strip_suffix('/')`,
then the same ASCII case-insensitive equality — still never parsed);
unit rows gain the two canonical spellings and three new strangers
(`//`, `/x`, `/x/`); the golden `launch_url` is unchanged (the page
still navigates to the bare constant); no wire change. With the
fixed build the VM logged `INFO launch: started from the browser`
for the first time. README and CONTEXT now say what Windows does
instead of "the bare `.exe` gets the string verbatim".

Also for ST3: `runFullTrust` is the one restricted capability every
packaged Win32 app needs, and Partner Center asks for a
justification on the **Submission options** page at the first
submission (not repeated on updates) — the checklist carries the
wording. And a tooling lesson: over SSH, a line with an em dash in
the VM's OEM code page turned `grep` "binary" and silently dropped
every later line — three launches' worth of evidence — until the
console spoke UTF-8 and `grep -a` came in.

The VM after: SDK installed; `C:\Users\Azure\amphi-st\` holds the
test `.exe` + `.sha256` and `store\out\` (`AmphitheaterLayer-0.6.2.0.msix`,
`.cer`, the stage) — all deletable; the test certificate stays in
`CurrentUser\My` with no trust anywhere; no daemon running; the
portable registration and state exactly as found.

Gates on the ST2 tree: `cargo fmt --check` clean, `cargo clippy
--workspace --all-targets -- -D warnings` clean, 62 green (app 9,
core 20, integration 22, golden 7, store_manifest 4), `cargo xwin
build --release --features engine` fine. NOT run: the CI smoke test
(ST3), the Partner Center upload. UNCOMMITTED, pending review. Next:
ST3 (`.github/workflows/store-msix.yml`; its smoke test imports the
`.cer` into `LocalMachine\TrustedPeople` on the runner).

## 2026-12-28 · ST3: the Store workflow — packaged from the release, smoked on the runner

ST2 is committed as `5fa214f`. ST3 adds the pipeline that turns a
published release into the Store package and proves it on a runner,
UNCOMMITTED pending review:

- `.github/workflows/store-msix.yml` — `workflow_run` on `release`
  (green runs only: `if: … conclusion == 'success'`) and
  `workflow_dispatch` with a `tag` input (empty: `gh release view`'s
  latest). One job `msix` on `windows-latest`, `shell: powershell`
  (Windows PowerShell 5.1 — what both scripts are written and
  VM-tested for, and the Appx cmdlets' own shell), `permissions:
  contents: read`, a `concurrency` group per tag, 30-minute timeout.
  It never builds: `gh release download` fetches the release's
  Windows `.exe` + `.sha256` into `RUNNER_TEMP`, `pack.ps1 -Install`
  verifies, stamps, packs, signs and installs, `smoke.ps1` exercises
  the package, an `if: always()` step removes it and untrusts the
  certificate, a summary line carries the `.msix` SHA-256 into the
  job summary, and `actions/upload-artifact` keeps `msix-<tag>`.
  Every `${{ }}` sits in `env:`, never inside a `run:` block.
- `layer/store/smoke.ps1` — against the installed package (by
  `Identity Name`; AUMID, executable and the protocol are read from
  the *installed* manifest): stops a leftover packaged daemon; starts
  by AUMID (`explorer.exe shell:AppsFolder\…`), waits up to 30 s,
  three seconds more, then reads the log **from the byte offset it
  had before the start** and asserts `starting` and `packaged app
  (MSIX)` (the ST1 rule, now asserted on every run) while the classic
  `HKCU\Software\Classes\amphitheater` command is as before; stops it,
  starts it through `amphitheater://audio-layer/`, asserts
  `launch: started from the browser`; `Remove-AppxPackage` and
  asserts it is gone. The log is looked up under the package's
  `LocalCache\Roaming` first and the real `%APPDATA%` second, so a
  clean runner and a machine with portable state both work.
- `core/tests/store_manifest.rs` +2: the three files stay ASCII
  (PS 5.1 reads a BOM-less script as ANSI); the workflow's default
  shell is `powershell` with no `pwsh` step, it runs on Windows, and
  every `uses:` is pinned to a 40-hex commit (audit L5). 64 green.
- `layer/README.md` — "The Store workflow (ST3)".

**Facts looked up before writing it:** `windows-latest` is Windows
Server 2025 (build 26100) and its image lists the Windows SDK
10.0.26100.0 — `MakeAppx` and `signtool` are there, no install step;
Microsoft's "MSIX features and supported platforms" Server table
gives Server 2022 native install/uninstall and "identity for packaged
desktop apps"; a public workflow (olympus-coder `smoke.yml`) does the
same self-signed → `LocalMachine\TrustedPeople` → `Add-AppxPackage`
flow on `windows-latest`, which also says the runner job is
elevated. `actions/upload-artifact` v7.0.2 = `cf430e03…`.

**The rehearsal on the VM caught what no parser could.** The
Windows PowerShell 5.1 parser (as for `pack.ps1`) found one error
(`"$protocol://"` read as a scoped variable — `${protocol}://`), and
all seven `run:` blocks parse. Then the run itself, in the desktop
session through a scheduled task with `/IT`:
1. `PropertyNotFoundException: 'Extensions'` — the protocol extension
   is under `<Application><Extensions>`, not `<Package>`; now an
   XPath on local names finds it wherever it sits.
2. The bytes read "past" the offset were November's: `Get-LogFrom`
   computed the length but never sought. (And `ReadAllLines` on the
   open log throws a sharing violation — it opens without
   `FileShare.Write`; `File.Open(…, ReadWrite)` is the right read.)
3. A daemon from an aborted run held the port, and the next start
   took BL1's quiet exit — correct daemon behavior, but a harness
   must start clean: a leftover packaged daemon is stopped first.
Then green end to end: skip line in the log, key unchanged, the URL
start logged `launch: started from the browser`, package removed.
The harness lesson: `Write-Host` output over SSH comes back as
serialized information records — fetch the output file instead of
filtering the stream.

Gates on the ST3 tree: `cargo fmt --check` clean, `cargo clippy
--workspace --all-targets -- -D warnings` clean, 64 green (app 9,
core 20, integration 22, golden 7, store_manifest 6). NOT run: the
dispatch itself — the workflow is not on the remote (a push is the
maintainer's), so the gate "a dispatch against an existing tag
produces the artifact and the smoke test passes" is still open; and
the runner has no audio device (the daemon's only exit paths are
state dir, runtime and bind, so it should stay up — the first run
says). The VM after: as after ST2 (package unregistered, test
certificate in `CurrentUser\My` trusted nowhere, portable key and
state intact, `amphi-st\` scratch deleted). Next: the dispatch on
`v0.6.1` from the `store-msix` branch (the tag predates `layer/store/`,
which is why the workflow checks out its own ref and only downloads
the exe from the tag), then ST4.

## 2026-12-28 · ST4: the privacy policy — read off the code, not written from memory

ST3 is committed as `dfc0f7e`. ST4 adds `docs/privacy.md` and its
VitePress sidebar entry (the "Extras" group, after The Audio Layer),
UNCOMMITTED pending the maintainer's wording:

- **Why Microsoft wants it:** Store policy 10.5.1 — a product that
  accesses personal information must keep a privacy policy, the URL
  goes in at submission, and "Desktop Bridge and Win32 products"
  always need one. The policy must say what is read, collected and
  sent, how it is used, stored and secured, to whom it is disclosed,
  the user's controls and access routes, and it must stay current.
  The page's sections follow that list in order so a reviewer at
  Microsoft can tick them off.
- **Every claim was checked in the source before it was written:**
  `server/src/db/schema.ts` + `auth.ts` — Better Auth with the
  username plugin; the `email` column is NOT NULL but the sign-up
  hook fills it with `syntheticEmail()` (`<handle>@users.amphi.
  internal`), so no address is ever asked for; password = scrypt
  (better-auth 1.7.12 `crypto/password.mjs`); the cookie is
  `better-auth.session_token`, HTTP-only, 7 days, renewed on use;
  the session row stores `ip_address` and `user_agent`
  (`ipAddress: headers ? getIP(headers…)` in the adapter); rooms
  carry no user; `netHistory.ts` `RETENTION_MS = 14 days` of bytes
  and peer counts; Fastify's default request log (method, path,
  status, remoteAddress) and the admin's actions with the username.
  `client/src/storage.ts`: three localStorage keys (display name,
  shareAudio, shareProfile). The layer: `allowlist.json` + `layer.log`
  under `%APPDATA%\amphitheater-audio-layer\`, the loopback listener
  on 58823, no outbound socket anywhere in `layer/` (grep for
  reqwest/ureq/TcpStream::connect: nothing). No analytics, telemetry
  or external host in server, client, docs (grep: only example.com
  test URLs). The docs site is GitHub Pages with VitePress's local
  search.
- **The page:** a short version; the Audio Layer app (what it reads,
  what it stores, what it sends and to whom, how to erase it); the
  server (accounts, sessions, rooms, network history, logs, media —
  "relayed in memory, never written down"); what you control (the
  tray menu, the folder; the Admin pane — no self-service deletion,
  ask the operator; the browser's prompts); the docs on GitHub Pages;
  the Store (Microsoft's terms; the developer sees aggregate counts
  only); changes and contact (the issue tracker). Dated 2026-12-28;
  no task numbers, no `.scratch` paths (the public-safe prose rule).
  One honest sentence kept: the operator of a server could record
  what reaches it, as with any call — the stock software does not.

Gates: `pnpm --filter @amphi/docs build` clean (VitePress fails on a
dead link; the sidebar entry resolves), docs `typecheck` clean,
`prettier --check` clean on both files, `pnpm lint` unchanged (the
pre-existing client warnings). NOT run: the live URL — the page
exists on GitHub Pages only after the merge to `main`. Next: the
maintainer's wording, the commit; the dispatch against `v0.6.1`;
ST5 `docs/audio-layer.md`.

## 2026-12-28 · ST5: the Audio Layer page goes Store-first, and the release notes

ST4 is committed as `932aaf9`. ST5 is the docs the public reads,
UNCOMMITTED pending review:

- `docs/audio-layer.md` — "Getting it" now has a **Windows** heading
  with two routes in order: the Microsoft Store (recommended: signed
  by Microsoft, no "unrecognized app" box, kept up to date, nothing
  to put anywhere, uninstall from Settings takes the registration)
  and the portable `.exe` (the manual route: the asset name, the
  checksum, SmartScreen's "More info → Run anyway", why the warning
  exists and cannot be bought away, keep it at one path); then
  **Linux** with the former build text. The Store link is the Store
  ID URL, `https://apps.microsoft.com/detail/9MV4G5J4T66W` — known
  since the identity arrived, deterministic before the listing exists
  (ST6 verifies it resolves instead of filling it in; the plan said
  "link filled in at ST6", this needs no second edit). "Starting it
  from the browser" opens with what both routes share — the OS must
  know the daemon opens `amphitheater://` — then two bullets: a
  Store install declares it in its package (nothing in the registry,
  nothing in `regedit`, dropped with the uninstall); the `.exe` and
  the Linux build self-register (the existing text, re-homed: user
  only, keep one path, the undo). A new paragraph, **Coming from the
  portable `.exe`**: the Store copy picks up the allowlist and log
  already there, handles `amphitheater://` from then on, the `.exe`'s
  key can stay and takes over again only after a Store uninstall —
  every sentence is a VM row from the ST2 gate. The reverse order
  (Store first, `.exe` later) was left out: not observed, not
  written. "Privacy notes" ends with a link to the policy.
- `.github/release-notes/v0.6.2.md` — the curated notes win at
  release time. Headline: the Windows Audio Layer comes to the Store
  (worded so it is true before AND after certification: "the listing
  goes live once certification is done"). Then TA1/TA2 as users see
  them ("no dead controls on a stream without sound"; the pair with
  the tile from its first paint) and the privacy policy. Server:
  client-only, protocol still v7, no migration. Daemon: same engine,
  same wire (still 1) — an installed 0.6.1 daemon works as-is; the
  browser-start log line fixed (Windows hands the handler the URL
  with a trailing slash; the daemon logged "unrecognized argument
  ignored" — ignored, so the start itself was never broken); the
  Store package is built from this very `.exe`. The file's NAME rides
  on D5: `v0.6.2.md` if the series merges in time, else rename.
- Not touched, on purpose: `docs/audio-layer.md`'s pre-existing
  `*emphasis*` style — prettier would flip it to `_emphasis_` in six
  places that predate this slice; the file was never prettier-clean
  and the docs are not under a prettier gate (the notes file is
  clean). Spotted for ST6: the README feature list says "Per-app
  audio (Linux)" although the Windows daemon has shipped since 0.6.x.

Gates: `pnpm --filter @amphi/docs build` clean (the `/privacy` link
resolves in the built page — two hrefs, sidebar and bullet — and the
Store URL renders), `prettier --check` clean on the notes file. NOT
run: the Store URL (the listing does not exist yet). Next: review →
commit; the dispatch against `v0.6.1` (the maintainer's push); the
merge; the submission; ST6 after publication.

## 2026-12-29 · 0.7.0: the Windows Audio Layer comes to the Microsoft Store

The maintainer's release, their call on the number: 0.7.0 — a minor
bump instead of D5's "0.6.2 if in time", so the release reads as what
it is, a new channel and a new tile behaviour, not a patch. Cut from
`main` at `428ab1d` (the `store-msix` series fast-forwarded onto it
2026-12-29; the docs deploy published the privacy policy — 200 at
`…/amphitheater/privacy` with and without `.html` — and the
Store-first Audio Layer page; the Store URL answers 410 until the
listing exists).

What moves, the 0.6.1 recipe: six `package.json`s 0.6.1 → 0.7.0
together (root, server, client, shared, e2e, docs; the lockfile
records no workspace-own versions); layer Cargo stays its own 0.2.0;
`server/THIRD_PARTY_NOTICES.txt` regenerated by `pnpm run licenses` —
one line, `@amphi/shared@0.6.1` → `@amphi/shared@0.7.0`,
byte-identical across two runs (`licenses:check` fails only while the
bump is uncommitted: `git diff --exit-code` against HEAD). The curated
notes, written as `v0.6.2.md` in ST5, renamed to `v0.7.0.md`: title and
image tag moved; the body unchanged — the Store headline (true before
and after certification), the tile controls as users see them, the
privacy page; Server client-only, protocol v7; daemon same wire (1),
the browser-start log line fixed, the Store package built from this
very `.exe`.

The release carries everything since v0.6.1: the Store series
(ST1–ST5: the packaged branch, the manifest + assets + `pack.ps1`, the
workflow + `smoke.ps1`, the privacy policy, the Store-first page and
these notes), the tile-audio-controls (TA1–TA2, merged before the
series: no mute/slider on a stream without sound, the pair from the
tile's first paint) and the release-pins (five actions to resolved
SHAs). PROTOCOL_VERSION stays 7, layer protocol stays 1; server
health reads `pkg.version` → 0.7.0. No product code change in this
commit — records and versions only.

Gates measured on the release tree before tagging: typecheck PASS,
lint PASS (six pre-existing warnings, 0 errors), client 698/698,
server 223/223, client + server + docs build green, browser e2e
18/18; layer fmt/clippy -D warnings clean, 64 green, Linux engine
build and Windows cross build green. The Store workflow's first real
run is this release's `workflow_run`: the dispatch against `v0.6.1`
was never possible before the merge (GitHub dispatches only workflows
on the default branch) and is superseded now — if the run finds a
bug, the artifact is re-produced by a dispatch after the fix; the
GitHub release itself (exe, tar, image) does not depend on it.
Commit + tag + push at the maintainer's explicit request
(2026-12-29: "make a new release … Make it 0.7.0").
