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

**User-facing docs** live in `docs/` (VitePress site — complete: what-is
+ home, Getting Started ×2, Architecture ×3, Usage, Administration,
Extras (the Audio Layer page); plus the root README). Docs are
public-safe prose: no task
numbers, no `.scratch/` paths, no HISTORY narrative, no upstream-project
naming; pages state what the system IS, never how it was built (hygiene
rules: `.scratch/DOCS-PLAN.md` §2.2). CONTEXT feeds docs; docs never
feed CONTEXT — this file stays the agent-facing truth.

**Status: Tasks 3 (users + admin), 4 (mediasoup SFU,
both client sides), 5c (per-app audio — now layer-only), 6
(About/licenses; CI piece shipped with v0.1.0 below), 8 (Docker +
deployment) complete;
Task 7 (Windows portable) deprioritized; D-series design overhaul
complete; DOC series (docs site + README + this lean-down) complete;
Task 9b (admin vitals phase 1: memory/CPU/uptime) landed (`c2b0c34`; the memory section was later redesigned to one stacked system bar — node/mediasoup/other);
Task 9c (network history: per-room in/out bytes + room sessions,
persisted, graphed in the pane) implemented. Task 12 (Amphitheater
Audio Layer: per-app audio for plain browsers via a tiny Rust
loopback tray daemon implementing the AppAudioBridge contract; plan
at `.scratch/AUDIO-LAYER.md`) approved at AL0 2026-11-01 — Rust
approved as `layer/` (own Cargo workspace outside pnpm), Task 7
stays deprioritized; AL1 (AppAudioBridge split out of the
shell bridge — the DesktopBridge half is since buried at DR7)
landed (`c56eeed`), AL2 (protocol + full browser client: probe,
layerSocket/layerAppFeed/layerBridge, useLayerAudio, dialog connect
UX) landed (`d58547b`), AL3 (the daemon core: `layer/` Cargo
workspace — protocol parity goldens, mock engine, allowlist,
session, loopback server with a CORS-open `/health` (the body is
tenant-proof — name + versions; the origin gate lives on the WS
endpoint); headless-capable binary + clap CLI (`--engine auto|mock`,
`--no-tray`); tray — the brand logo, constant, with status as a
text line (ksni SNI on Linux, tray-icon/Win32 on Windows) — with
Add-site input (zenity `--entry`/kdialog on Linux; on Windows
PowerShell runs a static WinForms script — `add-site.ps1`, embedded
with include_str! so nothing crosses the quoting boundary, TopMost
so it lands above the browser; every hop of the flow logs at info,
the silent-dialog lesson learned),
log file; real engines from the capture-engine submodule
`layer/vendor/bnuuy-audio-capture` (`@ventsin/audio-capture`, MIT,
pinned `d39b7e7`, OSS1 2026-12-27 — a fresh clone starts with
`git submodule update --init`; `layer/vendor/README.md`)
behind the `engine` cargo feature — built and live-verified on this
Fedora machine via pipewire-devel; Windows xwin .exe builds (engine
cross needs clang; GUI subsystem — no console window, the log file
is the trail; ALWAYS `--features engine` — a featureless build is
a silent mock that lists no apps, HISTORY 2026-11-02). `install:layer:linux` root script). AL4 landed (`5839fd2`).
AL5 (release pipeline `layer` job, one-number version handshake —
the protocol number is the ONLY compatibility signal, mismatches
are reported (`unsupported-protocol`) rather than silently refused;
Settings Audio Layer diagnostic card that hangs up on welcome so it
never holds the single-client slot; docs/audio-layer.md) landed
2026-11-02 (`3e4a688`). **Pairing redesigned 2026-11-02
(maintainer-directed): no dialog ever fires from the network** —
origins are added BY HAND from the tray's Allowed sites →
Add site… (paste a full URL; `origin_from_url` parses it to an
origin — http/https only, userinfo/path dropped; malformed input
gets an error dialog; `--allow-origin` stays the headless path);
an unknown origin's WS completes the upgrade, is told the pinned
`origin not allowed` literal (mirrored TS/Rust + golden, like
`LAYER_BUSY_MESSAGE`) and closed — when the offer speaks our number;
since the 2026-11-03 audit fixes the gate answers first (a mismatched
offer from a stranger is a plain 403), every daemon→client send runs
under a 5s timeout, and the frame lane is bounded (256 frames) with a
sustained-stall reap (a frozen or hostile tab can neither wedge the
single-client slot nor balloon daemon memory); the client maps it to a
`not-allowed` state whose copy points at the tray, with retry;
the pairing machinery (PairingPolicy trait, DialogPolicy, the
`Pending` tray state, the client's minutes-long pairing window)
is deleted. **First Windows tray test (2026-11-02) exposed two
AL4-era bugs, both fixed:** the Win32 pump peeked but never
DispatchMessage'd, so the icon rendered deaf — no menu, no Quit
(one-line fix); and the state dir's hand-rolled XDG env parse fell
back to the CWD on Windows (`HOME` unset) — now the `dirs` crate
(`%APPDATA%\amphitheater-audio-layer` on Windows, unchanged on
Linux; the one new dependency this slice, added for exactly this).
v0.1.0 released: Linux
window icon fix + tag-triggered pipeline (checks → Docker Hub
`rhianmoraes/amphitheater:<version>` + GitHub Release with the
AppImage); v0.1.1 released (2026-10-11, maintainer-directed): dual-stack
ICE comma pairs, firewall-friendly RTC port defaults 40000–40100,
plural env names (breaking vs 0.1.0 — see RTC plane env below); all
packages at 0.1.1. v0.1.2 released same day, maintainer-directed
hotfix: the CI-built 0.1.0/0.1.1 AppImages shipped audio-dead
(vendored runtime's `dist/` never in git — negation + guard test
fix; server side untouched, the 0.1.2 image is version alignment
only); v0.1.3 (2026-10-15) shipped the security audit — M1-M3 + L1-L5 merged from the security-fixes branch plus maintainer UX polish; v0.1.4 (2026-10-17) fixed the tab-refocus room reset — visitor connections key to identity, not session-fetch state, and the auth focus refetch is off; v0.2.0 (2026-10-18) shipped the room
persistence + reconnect series (Task 11, ROOM1–ROOM6: rooms persist
across restarts, protocol v5, grace/resume/heartbeat, client
reconnect with countdown, restart-resilient sharing) plus the
post-merge share-pipeline fixes (stopped shares free their
transport; failed pipelines can't strand state or poison retries);
all packages at 0.2.0.**
v0.2.1 (2026-10-18) shipped the per-tile stream-stats panel
(declared fps target on the wire as optional metadata — additive,
no protocol bump) and the set-once pickers disabled-not-hidden
mid-share (`6a81add`); all packages at 0.2.1.**
v0.2.2 (2026-10-21) shipped two client slices: the mobile-first
navbar right side (`116c902` — hamburger panel below `sm`, admins
regain `/admin` on phones) and BackLink (`3366bb6` — back is a
history operation, never a push; the Settings ↔ About ping-pong
is dead); no wire/protocol changes; all packages at 0.2.2.**
v0.2.3 (2026-10-23) shipped the security refresh: Docker base
pinned to node:24.22.1-slim (the 2026-10-21 Node security
release — Brotli decoder RCE + TLS/DNS bypasses + CA-store
updates), prod deps fastify 5.12.7 / better-auth 1.7.12 /
fastify-plugin patches (`a4d204e`), and the dev-chain refresh
(vitest 5, vite 8.3.5, transitive zod 4.6.7 + dompurify 3.4.17,
`194c98e`) — `pnpm audit --prod` clean; remaining audit findings
are docs-chain dev-only (vitepress 1.6.4 pins vite 5 — no patched
vite 5 exists; see HISTORY 2026-10-23); no wire or protocol
changes; all packages at 0.2.3.**
v0.2.4 (2026-10-25) shipped the touch-controls fix (`682cd2a`):
the per-tile control overlay is always visible below `sm` (touch
has no hover; the row wraps, the name chip parks top-left) and
hover-revealed from `sm` up — desktop pixels unchanged; no wire
or protocol changes; all packages at 0.2.4.**
v0.2.5 (2026-10-29) shipped the watch-side UX pair: multi-pin
spotlight (`d1f1e58` — any number of shares pin at once, the
pinned set sharing the stage as an equal-space grid while the
unpinned rest minimize to the strip) and compact strip controls
(`ec7e97d` — strip tiles carry mute/pin/PiP only; the slider,
fullscreen button, and stats wait for the stage); no wire or
protocol changes; all packages at 0.2.5.**
v0.2.6 (2026-11-01) shipped the pre-share dialog (`600d679`):
Share your screen / Try again opens a modal (native `<dialog>`,
ConfirmDialog pattern — Escape, backdrop click, and Cancel all
close) with the quality select and, when an Audio Layer is
connected, the app-audio picker (custom-styled radios/checkboxes);
the capture starts at Start sharing; the header quality/app-audio popovers and
their disabled-mid-share rule are gone (set-once by construction —
the dialog opens only from idle/failed); picks persist on change,
confirm calls the existing onStart; no wire or protocol changes;
all packages at 0.2.6.**
**v0.3.0 (2026-11-02, maintainer-directed) shipped the Amphitheater
Audio Layer — Task 12 closed: per-app audio for plain browsers via
a tiny Rust loopback tray daemon (`layer/`, own Cargo workspace,
Linux PipeWire + Windows WASAPI engines vendored) implementing the
AppAudioBridge contract (AL1, shared), the layer protocol + full
browser client (AL2: probe, share-dialog picker + connect states,
Settings diagnostic card that never holds the single-client slot),
the daemon itself (AL3–AL4: pairing + allowlist, tray,
Windows cross-build), and the release-pipeline `layer` job (AL5 —
first release carrying layer binaries; one-version ruling: the
layer protocol number, currently 1, is the only compatibility
signal). No main-wire or server changes in the tag itself; all
packages at 0.3.0 (layer Cargo stays its own 0.1.0).** The tag
run's layer job failed (MSVC STL clang floor — fix validated,
riding 0.3.1) and the tag predates the same-day server CSP
loopback allowance + Windows first-run fixes, so **v0.3.1
(2026-11-02, maintainer-directed) shipped all of it — `b803985`
static CRT + MessageBoxW pairing, `1f7ab6f` server CSP loopback
allowance (layer users must update the server image; default
port only), `c20a1d5` exe hygiene (VERSIONINFO/brand
icon/manifest via winresource), `1652698` GUI subsystem (no
console window), and the layer-job clang-19 CI fix (`60547a8`).
v0.3.0 left untouched, standing as the AppImage-only release;
all packages at 0.3.1 (layer Cargo its own 0.1.0).**
**v0.3.2 (2026-11-02, maintainer-directed) shipped the Audio
Layer's behavior pass — everything since the v0.3.1 tag:
`cae3c97` the CI layer-packaging fix, `7c4e3c3` the
install-linux.sh root fix, `8b4a7aa` layer shares were video-only
(the feeder never got the bridge — client fix), `3c5dfe0`
share-flow-only connect + the named busy refusal with retry,
and `ed69424` the pairing redesign (origins hand-added from the
tray's Add site…, network pairing machinery deleted) plus the
Windows tray fixes it surfaced (pump dispatch, %APPDATA% state
dir, logged TopMost add-site dialog). No server changes — the
server image is version alignment only; wire and layer protocol
unchanged (still 1). All packages at 0.3.2 (layer Cargo its own
0.1.0).**
**v0.3.3 (2026-11-02, maintainer-directed) shipped the layer
hygiene pair — everything since the v0.3.2 tag: `c187b56`
autostart removed outright (Defender's !ml verdict on the
unsigned + zero-reputation + Run-key bundle; the daemon
registers no persistence now — signing + the Microsoft FP
submission remain the real remedies; since BL2, 2026-12-01, the daemon DOES register a per-user URL-protocol ASSOCIATION — `amphitheater://`, `HKCU\Software\Classes\amphitheater` / a `.desktop` — which is not persistence: it fires only through a browser prompt) and `b6689ef` the layer
job's Windows asset is the bare versioned exe + sha256 (zip
dropped after the SmartScreen/Chrome flags). No protocol,
client, or server change. All packages at 0.3.3 (layer Cargo
its own 0.1.0).**
Gate counts at last full run (v0.6.1 release tree, 2026-12-27):
server 223, client 692 (620 at v0.6.0; +72 for the app-audio worklet
series — the 43-test characterization suite AW1 and the 28 module
tests AW2–AW4 — and +1 for the Settings probe guard), typecheck +
lint green (six pre-existing warnings, 0 errors), client + server +
docs build green; browser e2e 18/18 (re-run on this tree); layer
fmt/clippy `-D warnings` clean, 57 green (re-run on this tree — the
layer moved under OSS1–OSS4 since v0.6.0).
**2026-12-26, webcam series WC4 tree (branch `webcam`):** server 223,
client 620 (560 + 15 WC1 + 5 WC2 + 15 WC3 dialog tests + 25 of test
copy churn), typecheck + lint green (six pre-existing warnings, 0
errors), **browser e2e 18/18** (14 + the webcam path, the no-camera
path, the declined-camera path and the three camera releases — all
four in `e2e/test/room.test.ts`), docs build green; `docs/usage.md`
carries a "Sharing your webcam" section and the mic rule now names the
camera too.
**2026-11-30: multi-share series (MS, plan at `.scratch/MULTI-SHARE.md`;
branch `multi-share`, worktree `multi-share/`) — MS1 (`e3ae5b3`, wire +
server, protocol v7), MS2 (`fab897f`, a tile per share), MS3a
(`fe27d33`, the plural hook), MS3b (`2d225d4`, the visible feature) and
MS4 (`263a4b2`, app audio per stream — `openAudioTap`, the tap
router's union select + per-source demux, taken apps greyed out)
committed; MS5 (docs: usage, architecture/screensharing, audio-layer,
the capture checklist) implemented on the branch, pending review.
Gates at the rebased tip (2026-12-01, on `main` `c53102e` with chat): server
223 / client 514 / e2e 14/14 / typecheck + lint green; MS5 is prose only (docs build + typecheck green). No daemon
change, no wire change: `LAYER_PROTOCOL_VERSION` stays 1. Owed to the
maintainer: the real-hardware no-dropout row, the version bump
(0.4.1 → 0.5.0) and the release.**
**2026-11-03: desktop removal series (DR, plan at
`.scratch/DESKTOP-REMOVAL.md`; branch `desktop-removal`) — DR1
landed: the release pipeline no longer builds or ships the
AppImage; the `layer` job creates the GitHub Release. DR2
landed: the `desktop/` package is deleted (workspace entry, root
scripts, e2e desktop suite, gitignore rules, electron deps; the
layer icon source moved to `layer/brand/icon-512.png`, artifacts
byte-identical). DR3 landed: the client instance/auth model is
gone — `instance.ts` is same-origin plumbing only (apiFetch +
wsUrlFor), the picker/chooser UI, bearer vault, probe, and the
join frame's auth token are deleted, auth.ts is single-branch,
per-instance display names collapsed to the bare browser key.
DR4 landed: About is web-only (version + bundle licenses; the
notices bridge, shell version line, and curated-credits layer are
gone), main.tsx's shell boot log removed. DR5 landed: per-app
audio is layer-only — RoomLive sources `layer.bridge` alone,
`defaultCapture` requests `audio: true` always, the feeder module
is `media/appAudio.ts` (bridge required — it was always the
layer's worklet drain, misnamed desktop; shell fallback gone),
and `src/desktop.ts` + `fakeDesktopBridge` are deleted: nothing
in the client knows a shell ever existed. DR6 landed: the server
contract is gone — bearer plugin, set-auth-token gate + M2
hand-off, DESKTOP_ALLOWED_ORIGINS, CORS desktop origins +
exposedHeaders, the join-frame token road (shared
`JoinMessage.token` deleted; protocol stays v5 — the field was
optional and browser-unused); better-auth's origin check does NOT
403 non-http schemes, so the honest retirement pins are CORS
refusal, the ws origin gate, and set-auth-token never being
emitted. DR7 landed: the shared contract is buried —
`desktop.ts` → `appaudio.ts`, `DesktopBridge` + the
`window.amphiDesktop` typing deleted, exports map re-pointed,
all 16 importers follow. DR8 landed: the docs site drops its
desktop page (nav group "Desktop" → "Extras", the Audio Layer
alone; usage/architecture pages re-anchored on the layer —
per-app audio is layer-only everywhere prose speaks), README
loses the desktop bullet + dev:desktop, the capture checklist's
desktop sections are cut (the Task 8 real-host deploy row
rescued), this file's stale seams are rewritten, and
AGENTS.md rule 9 loses its moot "no default desktop instance"
clause (maintainer-approved in review; rule 5 unchanged). Series
COMPLETE — DR1–DR8, eight commits on `desktop-removal`. The v0.4.0
release is out: six package.jsons at 0.4.0, layer Cargo its own
0.1.0, notes at `.github/release-notes/v0.4.0.md`. The first tag
run's docker job died on a Dockerfile the DR series missed (stale
desktop COPY) — fixed, the tag re-pointed onto the fix commit
(maintainer-directed; no 0.4.1), and the release upload made
--clobber-idempotent for re-runs.
**v0.4.1 released 2026-11-08: the layer connect UX pair (`4bd5c15`)
— the LNA prompt belongs to the Connect click (no prompt without
one), granted users connect silently from the dialog's open, a
prompt denied mid-flight lands on remediation copy (never a false
absent), Firefox 150+ probed like Chrome with 147–149 hedged, the
button is "Connect to the Desktop Audio Layer", the connect
offer's legend matches the picker. Client-only: no wire, protocol,
or daemon change — the server image is version alignment; all
packages at 0.4.1 (layer Cargo its own 0.1.0).**
**2026-12-01: browser-launch series (BL, plan at
`.scratch/BROWSER-LAUNCH.md`; branch `browser-launch`) — the web
app will offer "Open Amphitheater Audio Layer" when no daemon
answers the probe, and the OS launches the daemon registered for
`amphitheater://` (AL0 §10.5's deferred cold-start scheme,
renamed). Rulings: launch URL `amphitheater://audio-layer`, INERT
(no origin, no action — the 2026-11-02 pairing ruling stands);
already running → quiet exit; no install wizard; both surfaces
get the button; none on touch-only devices; Linux self-registers
like Windows; DefaultIcon included; layer Cargo 0.1.0 → 0.2.0
with BL2. BL1 landed 2026-12-01: `LAYER_LAUNCH_URL` +
`is_launch_url` (protocol.rs; ASCII case-insensitive equality
with the constant or with its single-trailing-slash form — the
canonical spelling Windows hands any handler it launches, browsers
and MSIX activation alike; found on the VM 2026-12-28, in the
portable log back to 2026-12-01 — never parsed, never logged raw;
golden `launch_url`), clap takes
one optional positional `[URL]` (a launch logs `launch: started
from the browser`, a stranger's argument logs its length only;
either way a plain start), and `serve()` binds BEFORE the engine
with a typed `ServeError` (`Engine` | `Bind`, `is_port_in_use()`) —
port in use → one warn + exit 0 (was `fatal` + exit 1). No wire
change (protocol still 1). BL2 (2026-12-01): `layer/app/src/scheme.rs`
— the daemon registers itself for `amphitheater://` on every start
after the bind (read-compare first, write only on change, never
fatal, every outcome logged): Windows `HKCU\Software\Classes\amphitheater`
through windows-sys `Win32_System_Registry` directly (RegGetValueW /
RegCreateKeyW / RegSetValueExW; never reg.exe or a shell; own key
only; ASCII case-insensitive compare so a re-cased exe isn't a
moved one); Linux `$XDG_DATA_HOME/applications/amphitheater-audio-layer.desktop`
with `%u` + `MimeType` (current when the Exec program resolves to
the same file — the installer's symlink counts — AND the MIME type
is claimed). Self-heals on the next run after a move; and since ST1 (2026-12-28)
a packaged copy — a Microsoft Store MSIX install — registers nothing:
`ensure_registered` asks `GetCurrentPackageFullName` before any read and
logs `Skipped`, because the package manifest declares the scheme and a
write from inside a package lands in a private hive (the ST paragraph in
Status). Layer Cargo
0.1.0 → 0.2.0; `install-linux.sh` follows (`%u`, MimeType, the
brand icon path). BL3 (2026-12-01, client only, no wire change):
`shared/layer.ts` mirrors `LAYER_LAUNCH_URL`; `client/src/layer/launch.ts`
= `canLaunchFromPage()` (false only on a coarse primary pointer),
`waitForLayer` (1 s poll, 60 s budget, abortable); `layerBridge`
gains state `launching` + `launch()` — a no-op outside `absent`,
`openUrl(LAYER_LAUNCH_URL)` as the FIRST statement (before any await —
the gesture must be live), then a quick-probe poll (`{ quick: true }` →
SILENT_PROBE_TIMEOUT_MS), then the normal connect; budget spent →
`absent`, never an automatic re-navigation (Chrome's anti-flood);
`close()` aborts the wait. `useLayerAudio` → `launch` + `canLaunch`;
`LayerConnect` shows **Open Amphitheater Audio Layer** + hint in `absent`
(only when `canLaunch`) and "Waiting…" + Stop in `launching`. Copy:
`absent` revised, `open`/`openHint`/`launching` new. Client tests 404.
BL4 (2026-12-01, client only): `LayerStatusCard` — state `opening`,
props `openUrl` (default `location.assign`) + `canLaunch`; in `missing`
with `canLaunch`, **Open Amphitheater Audio Layer** next to *Check
again*; the click navigates synchronously, then `waitForLayer` over the
card's own probe (1.5 s) → `ready` / `missing`. **Check again ends the
wait** (abort, not disable) and so does unmount. `waitForLayer` hardened:
a throwing probe reads `absent` instead of leaving the promise unsettled.
Copy: `settings.layer.missing` revised ("Not running — open it, …"),
`open`/`opening` new. Client tests 409. BL5 (2026-12-01, docs):
`docs/audio-layer.md` gains "Starting it from the browser" (the
prompt, the always-allow box, what the registration is and where it
lives, keep-it-at-one-path, the manual undo) and loses two stale
lines (the Windows asset is a bare `.exe`; no start-with-system item
since v0.3.3); `docs/usage.md` no longer says the daemon is
Linux-only; `layer/README.md` gains "Launching from the browser
(BL1–BL2)" and its Add-site claim now matches `dialogs.rs` (PowerShell
+ a static WinForms script); CAPTURE-CHECKLIST has a "Browser launch
(BL)" section. **Series complete on `browser-launch`**: protocol
unchanged (still 1), layer Cargo 0.2.0, client tests 535 after the rebase onto main
(chat + multi-share in; 409 before it).
Layer cargo suites: 57 green (app 8, core 20, integration 22,
golden 7; the earlier "39" was a stale count, 45 at `5c7a8be`).
New gate for the app crate: `cargo xwin clippy -p
amphitheater-layer-app --all-targets --target x86_64-pc-windows-msvc
-- -D warnings` — compiles the registry backend on this box.**
**v0.5.0 released 2026-12-01: chat (Task 13, `c53102e`), several
streams per sharer (MS, `b88c44d`) and the browser launch (BL,
`010812a`) — plus the never-tagged 0.4.1 slice (`4bd5c15`): that
bump was committed 2026-11-08, but no v0.4.1 tag, Release or image
exists, so 0.5.0 is its first publication and the notes carry it.
PROTOCOL_VERSION 5 → 7 across the span (chat 6, multi-share 7) —
client and server deploy together; layer protocol still 1. All
packages at 0.5.0; layer Cargo its own 0.2.0. Notes at
`.github/release-notes/v0.5.0.md`. The BL Windows rows: the
maintainer tested the launch on Windows before the tag (2026-12-01);
the CAPTURE-CHECKLIST boxes are theirs to tick.**
**v0.5.1 released 2026-12-11: single-slice bugfix (`b805851`) —
per-stream viewer tile preferences (mute, remembered audible volume,
stats-panel open) lifted to `RoomLive`'s `useRoomTilePrefs` (keyed by
`shareId`, in memory per room tab) and `RoomStatus` unified across
`joined`/`reconnecting`, so mute/volume/stats/pins survive pin/unpin,
stage↔strip moves, reconnect blips, and server-restart republishes
under the same `shareId`. Client-only: no wire or protocol change
(still v7; layer protocol still 1). All six package.jsons at 0.5.1;
layer Cargo its own 0.2.0. Notes at `.github/release-notes/v0.5.1.md`.**
**v0.6.0 released 2026-12-26: webcam sharing (the WC series, plan
`.scratch/WEBCAM.md`, merged `--no-ff` as `4a0ae3b`) — the header reads
"Start sharing" idle and live (D2), the pre-share dialog has two tabs
(Share your screen, the default; Share webcam: a live mirrored preview
with Start sharing and Cancel), a camera shares as a stream of its own
(own tile "Your Camera", mirrored for the sharer alone; viewers see a
source-neutral stream, D7), VIDEO ONLY (`audio: false`, rule 9), and
a refusal is the tab's state with a Try again — never the header's
red line. Client-only: no wire or protocol change (still v7; layer
protocol still 1), nothing under `server/`, `shared/` or `layer/` —
a tab opened on 0.5.1 keeps working across the upgrade. WC5 (the
share's `source` on the wire) declined. All six package.jsons at
0.6.0; layer Cargo its own 0.2.0. Notes at
`.github/release-notes/v0.6.0.md`.**
**v0.6.1 released 2026-12-27 — the first public release: everything
since v0.6.0, none of it on the wire. Per-app audio steadied (the AW
series: the worklet ours, a 40 ms playout cushion under a drift
controller, the ITU-R BS.775 surround downmix), the Settings probe
race closed (`5f6902e`), MIT and the public repo (the OSS series),
and the docs site on Pages (DOCS-PAGES). Nothing under `server/` or
`shared/` changed but the `license` field and the regenerated
`THIRD_PARTY_NOTICES.txt`; no wire or protocol change (still v7;
layer protocol still 1) — a tab opened on 0.6.0 keeps working
across the upgrade. The bump moves a generated file: the server's
notices list `@amphi/shared@<version>`, so `pnpm run licenses` ran in
the release commit (one line — `licenses:check` would otherwise fail
the release `checks` job). All six package.jsons at 0.6.1; layer
Cargo its own 0.2.0 (the 0.6.1 daemon binaries are v0.6.0's engine,
built from the submodule, with the notice beside them). Notes at
`.github/release-notes/v0.6.1.md` — flip checklist step 6: they
name MIT and the MIT engine, and OSS3's notice rides along.**
**2026-12-27: app-audio-worklet series (AW, plan at `.scratch/APP-AUDIO-WORKLET.md`; branch `app-audio-worklet`, worktree `app-audio-worklet/`, off `04d59b9`) — AW1 (the harness `testing/audioWorklet.ts` + the 36-test characterization suite `media/appAudioWorklet.test.ts`, green on the byte-identical vendored worklet) COMMITTED `d1b58aa`. AW2 (the rewrite: `public/app-audio/{ring,downmix,source,processor}.js`, the entry as glue registering `amphitheater-app-audio`, `appAudio.ts`'s name, test 33 flipped, `media/appAudioModules.test.ts` +19) implemented, COMMITTED `9144785`. AW3 (the surround downmix, AW-D1) COMMITTED `e5d0fec`; the Firefox row's records `1e9490c` (Playwright Firefox 1543 installed with approval; headless against the served build, every number matching Chromium — once the port message is allowed to land before the offline render starts; Firefox's `OfflineAudioContext` begins rendering before a just-posted message is dispatched, a harness artifact, not the worklet's). AW-D2 RULED yes (40 ms, the proportional controller) and the stale unit fixed: AW4 (`source.js`'s gate + controller, `processor.js`'s `STALE_AFTER = 10` and `targetMs`, the entry forwarding it, the harness's source type; tests 41–43 new, 30–32 flipped, 34/34b rewritten, the AW1 suite on `targetMs: 0`; five module tests for the gate and controller) implemented, UNCOMMITTED, pending review. Gates on the AW4 tree: client 691 (620 + 43 + 28), typecheck + lint green; both engines, live against the served build, identical to the frame: the gate holds exactly 1920 frames (40 ms), the controller sheds a 1 s one-shot's excess at the cap. NOT run: the 5.1/7.1 endpoint row (PipeWire stereo here — unit-level only, the checklist says so) and the manual per-app capture rows (the maintainer's). Open at the close of AW4: the cushion's limit (a 50 ms stall breaks through 16 of 21 phases — a bigger target is the only answer if that matters); the plan's −2.42 dB roll-off is really −1.49 dB (`sinc²`); version, tag and the merge to `main` (now at `c86c7a8` with OSS1–OSS3; this branch is off `04d59b9`) are the maintainer's. HISTORY 2026-12-27.**
**2026-12-27: open-source series (OSS, plan at `.scratch/OPEN-SOURCE.md`; branch `open-source`, worktree `open-source/`, off `04d59b9`, rebased onto `main` after AW landed) — OSS1 COMMITTED `f2afb93` (the layer: the git submodule `layer/vendor/bnuuy-audio-capture` replaces the six vendored files + `ATTRIBUTION.md`; the shim moves to `layer/app/ffi/engine_ffi.{h,cpp}` as our C ABI; `build.rs` names the fix for an empty submodule). OSS2 `61161ae` (D5: our identifiers lose the private project's name — `BnuuyEngine`, `Bnuuy*Cb`, `bnuuy_engine_*`, `bnuuy_*_cb_t`, `BNUUY_ENGINE_FFI_H_`; a pure rename, verified line for line). OSS3 `c86c7a8` (the release `layer` job checks out the submodule and generates `THIRD_PARTY_NOTICES.txt` from its LICENSE + the pinned commit, into the Linux tar and beside the exe). OSS1–3 fast-forwarded onto `main` (`04d59b9 → c86c7a8`). OSS4 `9d06cf8` (D1: MIT — root `LICENSE`, `"license": "MIT"` in six manifests, README License section; `docs/audio-layer.md` drops the sign-in sentence) + addendum `5bbdc88` (the Cargo workspace: `license = "MIT"`, both crates inherit) + fix-up `376f50d` (the holder is Rhian Moraes; the exe's `LegalCopyright` follows). Also `fd249ba` — the server's `THIRD_PARTY_NOTICES.txt` regenerated after a three-month drift, with a three-legged guard (`pnpm run licenses:check`, the release `checks` job, AGENTS.md §3). OSS5 (this slice) — the rules stop encoding the old gate: AGENTS.md §5/§9 and the "Attribution & licensing situation" section below rewritten to the MIT truth; rule 5 retired. Nothing pushed; the flip (repo public, D2/D2b; first public tag; Pages URL in the README) is the maintainer's — the ordered checklist is the plan's last section.**
**2026-12-27: docs → GitHub Pages (DOCS-PAGES, plan at
`.scratch/DOCS-PAGES-GO-LIVE.md`; no long-lived branch) — PG1
`20a414f` the workflow switches on: `push` to `main` filtered on
`docs/**`, the lockfile, the workspace file and itself, plus
`workflow_dispatch`; `cancel-in-progress: false`; deploy only from
`main`. PG2 `a9141cd` the five pins to their current majors, each
SHA resolved from its tag; both fast-forwarded onto `main`
(`c2f3709 → a9141cd`). PG3 is this slice: the README's URL and this
section's dating. Pages was enabled with Source "GitHub Actions"
through the API (`build_type: workflow`) — which also locked the
`github-pages` environment to `main`. Smoke run from the branch
green; first deploy run `52192849218` green; the site is live at
<https://rhian-cs.github.io/amphitheater/> (curl-verified: 200s,
VitePress's 404, assets under `/amphitheater/`; the in-browser check
waits on a Playwright browser binary). The flip above is done — repo
public, history kept (D2), old release assets kept (D2b); what
remains of that checklist is the first public tag and the trademark
search, the maintainer's. HISTORY 2026-12-27.**
**2026-12-27: release-pins (branch `release-pins`, worktree
`release-pins/`, off `9c1af9d`; no plan doc — one slice) — the five
JavaScript actions in `.github/workflows/release.yml` move to their
node24 majors, each SHA resolved live from its tag: actions/checkout
v4.4.0 → v7.0.1 (×3; the SHA docs.yml already runs), pnpm/action-setup
v4.3.0 → v6.1.1, actions/setup-node v4.4.0 → v7.2.0 (both also
docs.yml's), docker/login-action v3.7.0 → v4.8.0, docker/build-push-
action v6.19.2 → v7.4.0. Why now: GitHub removed Node 20 from the
runners on 2026-09-23; a `node20` action is launched on Node 24 with
a warning on every run — the v0.6.1 release run carried it on all
three jobs (checks: three actions; docker: checkout + both docker
ones; layer: checkout) and stayed green. The crossed majors read
against this workflow's inputs: checkout v6's persisted-credentials
file is read by nothing here (`gh` takes `github.token` by env), the
v5/v6/v7 `allow-unsafe-pr-checkout` guard is `pull_request`-only;
login v4's Docker Hub OIDC is a new opt-in flow, username + password
unchanged; build-push v7 drops two `DOCKER_BUILD_*` envs and the
legacy export-build summary, none used (`context: .`, `push: true`,
`tags:` only). `dtolnay/rust-toolchain` untouched: a composite action
(no Node runtime), pinned to a since-passed commit of the moving `v1`
branch (tip now `d915a31`) — advancing it is a separate call; the
toolchain itself is pinned exactly (`1.98.1`). Gates: YAML parses; 8
`uses:`, all full-SHA with version comments; each of the five
re-resolved from its tag after the edit and `runs.using: node24` at
the pinned commit; prettier clean on release.yml; no source touched,
so the 0.6.1 gates stand. The real gate is the next tag —
release.yml has no dispatch trigger and builds the image people pull;
a misbehaving docker job would leave the next release with binaries
but no image (the `layer` job is a sibling), fixed by a tag re-point
or a patch. UNCOMMITTED on the branch; merge and the order of the
next tag are the maintainer's. HISTORY 2026-12-27.**
**2026-12-28: Store series (ST, plan at `.scratch/STORE-MSIX.md`;
branch `store-msix`, worktree `store-msix/`, off `83a3d97`) — the
Windows daemon as a Microsoft Store app (MSIX), the only route
Microsoft documents as never showing the SmartScreen download
warning. The GitHub `.exe` stays unsigned (nothing to sign on the
maintainer's side: WDSI closed the v0.6.1 submission 2026-12-27 with
no detection, SmartScreen has no submission route, EV no longer
bypasses, Azure Artifact Signing is US/Canada-only for individuals).
The maintainer has the individual developer account and the reserved
name; Partner Center identity `RhianMoraes.Amphitheater`,
`CN=890776BD-8F8B-4818-A6EE-7B04896CA83D`, PFN
`RhianMoraes.Amphitheater_wxhn21hw9gtfp`, Store ID `9MV4G5J4T66W`
(public values). Ruled: a separate `store-msix.yml` workflow (D1),
manual upload to Partner Center (D2), an ephemeral self-signed test
certificate (D3), `packagedClassicApp` (D4), 0.6.2 if in time else
0.6.3 (D5), the privacy policy as a docs page (D6). ST1 COMMITTED
`6a0eba2`: a packaged copy registers nothing — `ensure_registered`
asks `GetCurrentPackageFullName` before any registry read and logs
`Skipped`. ST2 COMMITTED `5fa214f`: `layer/store/`
(`AppxManifest.xml` with the identity values, `uap3:Protocol
Parameters="%1"`, `rescap3:MigrationProgIds`; `assets/`;
`pack.ps1` — `-Install` needs an elevated PowerShell and
`LocalMachine\TrustedPeople`), `layer/tools/gen-store-assets.py`,
`core/tests/store_manifest.rs`, and one code change the VM forced:
`is_launch_url` accepts the launch URL with one trailing slash —
Windows hands every handler it launches the URI's canonical form
(`amphitheater://audio-layer/`; the portable log has shown 27-byte
launch arguments since 2026-12-01). ST3 COMMITTED `dfc0f7e`:
`.github/workflows/store-msix.yml`
(`workflow_run` on `release`, green runs only, + dispatch with a tag,
empty = the latest release; one job `msix` on `windows-latest` =
Server 2025 with the Windows SDK 10.0.26100.0 on the image and an
elevated job; downloads the release's `.exe` + `.sha256`, never
builds; `pack.ps1 -Install`, `smoke.ps1 -Name <Identity Name read
from the manifest>`, untrust + remove with `if: always()`, a job
summary with the `.msix` SHA-256, artifact `msix-<tag>`; shell
`powershell` = 5.1, the scripts' shell; checkout v7.0.1 and
upload-artifact v7.0.2 `cf430e03…` pinned) and
`layer/store/smoke.ps1` (stops a leftover packaged daemon; starts the
installed copy by AUMID, alive 3 s, the log since the byte offset
says `packaged app (MSIX)` and the classic key is unchanged; starts
it through `amphitheater://audio-layer/` → `launch: started from
the browser`; `Remove-AppxPackage`; the protocol extension is under
`<Application><Extensions>` — found by XPath on local names). VM
evidence 2026-12-28 (`.scratch/STORE-MSIX.md`, "What the VM showed"):
ST2's rows all green, and the smoke passed end to end from the
desktop session (a scheduled task with `/IT`; session 0 cannot
activate an app). Gates: layer fmt + clippy `-D warnings` clean, 64
green (app 9, core 20, integration 22, golden 7, store_manifest 6 =
manifest 4 + ASCII-only + shell/pins). NOT run: the dispatch itself
— it needs the branch pushed (the maintainer's call); the runner has
no audio device, and the daemon's exit paths are state dir / runtime
/ bind only, so it should stay up. ST4 IMPLEMENTED, UNCOMMITTED,
pending the maintainer's wording: `docs/privacy.md` (135 lines,
public-safe prose, dated 2026-12-28 — the short version; the Audio
Layer app: what it reads, the two files under
`%APPDATA%\amphitheater-audio-layer\`, the loopback-only listener and
where the audio goes; the server: username-only accounts with the
synthetic `@users.amphi.internal` email, scrypt hashes, the 7-day
renewed `better-auth.session_token` cookie with IP + user agent on
the session row, rooms without names, 14-day traffic counts, the
request log, media never stored; what you control; GitHub Pages; the
Store's aggregate counts; changes + the issue tracker as contact) and
the VitePress "Extras" sidebar entry (`Privacy` → `/privacy`), COMMITTED
`932aaf9`. Every
claim was read off the code first (schema.ts, auth.ts, netHistory.ts,
allowlist.rs, main.rs, the client's storage keys; no analytics or
external host anywhere). Gates: `pnpm --filter @amphi/docs build`
(dead links fail it) and `typecheck` clean, prettier clean, docs lint
unchanged. NOT run: the live URL — `rhian-cs.github.io/amphitheater/privacy`
exists only after the merge. ST5 IMPLEMENTED, UNCOMMITTED, pending
review: `docs/audio-layer.md` ("Getting it" → Windows: the Store
first — `https://apps.microsoft.com/detail/9MV4G5J4T66W`, the Store
ID URL, deterministic before publication; ST6 verifies it resolves —
then the portable `.exe` with "More info → Run anyway", its own
heading for Linux; "Starting it from the browser" split in two: a
Store install declares the association in its package, nothing in
`regedit`, gone with the uninstall; the `.exe`/Linux self-register;
then **Coming from the portable `.exe`**: the Store copy picks up
the existing allowlist and log, handles `amphitheater://` from then
on, the `.exe`'s key can stay and takes over again after a Store
uninstall — all VM-proven 2026-12-28; a Privacy link in "Privacy
notes") and `.github/release-notes/v0.6.2.md` (the Store headline,
TA1/TA2's "no dead controls on a stream without sound", the privacy
page; Server: client-only, protocol still v7; daemon: same wire
(still 1), the browser-start log line fixed, the Store package built
from this very exe; the file NAME rides on D5 — rename to v0.6.3.md
if the release slips). Gates: docs build clean (the `/privacy` link
resolves; the Store URL renders), prettier clean on the notes; the
page keeps its pre-existing `*emphasis*` style (audio-layer.md was
never prettier-clean; reformatting it is out of scope). Spotted, not
fixed: README's feature list still says "Per-app audio (Linux)" —
the Windows daemon has shipped since 0.6.x; ST6 (the Store link in
the README) is the place. Next: review → commit; the dispatch
against `v0.6.1` (the maintainer's push); the merge; the Store
submission (ST6 after publication). **PUSHED 2026-12-28:**
`store-msix` = `428ab1d` on the remote; `main` still `83a3d97`.
The dispatch did not follow the push and could not: GitHub
triggers `workflow_dispatch` and `workflow_run` only for a workflow
file on the DEFAULT branch (its events reference says so for both;
`gh workflow list` shows only `docs` and `release`), so ST3's gate
needs the merge to `main` first — checklist step 6 corrected. Order
from here: merge → dispatch against `v0.6.1` → tag `v0.6.2` →
release → `workflow_run` → the artifact → Partner Center. MERGED to
`main` 2026-12-29 (fast-forward, `428ab1d`; the docs deploy ran,
`…/amphitheater/privacy` is live — 200 with and without `.html`; the
Store URL answers 410 until publication). **0.7.0 CUT 2026-12-29** —
the maintainer's call: a minor bump (0.7.0) in place of D5's 0.6.2,
to carry the tile-audio-controls too (on main since `83a3d97`). Six
`package.json`s 0.6.1 → 0.7.0 (root, server, client, shared, e2e,
docs), layer stays 0.2.0, the curated notes renamed `v0.7.0.md`
(retitled, image tag 0.7.0), `THIRD_PARTY_NOTICES.txt` one line
(`@amphi/shared@0.7.0`, byte-identical across two runs). Gates on the
release tree: typecheck PASS, lint 6 pre-existing warnings / 0
errors, client 698/698, server 223/223, client + server + docs build
green, browser e2e 18/18; layer fmt + clippy `-D warnings` clean, 64
green, Linux engine build + Windows cross build green. The Store
workflow's first real run is this release's `workflow_run` (the
dispatch gate was superseded by the release — checklist step 6).
Next: the tag push → release → `msix-v0.7.0` → Partner Center
(checklist 7–12) → ST6. `main-worktree` is one pull behind (the
maintainer's). HISTORY 2026-12-29 (the release entry).**
Task 10 (host mode) is PARKED — built slices live on the
`auto-hosted` branch.**
**2026-11-03 (same day, after DR): app-audio picker is
checkboxes-only (maintainer-directed) — the none/all/pick mode
radios are gone from the pre-share dialog; the checklist is the
whole choice (checked = tapped, nothing checked = selection
`{mode:"none"}`, no feeder spins up); `ShareAudioMode` deleted,
`amphi.shareAudio` v2 `{picked}` with a migration that carries
checks only from a v1 "pick" choice (none/all start fresh —
"all" has no checkbox equivalent); layer protocol untouched
(wire mode "all" stays legal, this client never sends it);
i18n keys none/all/pick removed; client 380, typecheck + lint
green.**
(lint warnings pre-existing or mirroring the sanctioned
set-state-in-effect pattern).
**2026-10-12: host mode promoted from backlog to Task 10** —
maintainer direction; plan in `.scratch/HOST-MODE.md` (PARKED
2026-11-03 with the desktop removal — see the DR status line).
**2026-10-18: Task 11 (room persistence + reconnect, ROOM series)
started — ROOM1 (room identity/TTL persisted; deploys stop killing
rooms) landed `2f4460e`; ROOM2 (protocol v5) landed `5d63d3e`; ROOM3
(server grace + resume + heartbeat) landed `3867779`; ROOM4+5
(client reconnect + survival: retry loop with resume tokens and
60 s countdown, frozen-room banner, presence icons) + ROOM4b
(close-code honesty: 1000/1001 leave at once, no grace ghosts;
recovery closes tagged 4002; heartbeat 5 s/8 s) implemented, pending
review.** Plan in `.scratch/ROOM-PERSISTENCE.md`; ROOM6 (restart
e2e + offline-blip e2e + share re-publish + watcher identity reset,
docs de-"ephemeral"ed) landed `227b70a` after review; series merged
to main, followed by the maintainer's share-pipeline fixes
(`5525985` stopped share frees the send transport, `d95f2fa` failed
pipelines can't strand state). **Task 11 closed: v0.2.0 released
2026-10-18.** **2026-11-30: Task 13 (ephemeral room text chat, CHAT
series) DONE on branch `chat` — CHAT0 `839c389` (scope), CHAT1
`fe55d02` (wire v6 + relay), CHAT2 `d2d07ba` (client log/send),
CHAT3 `9ba70a3` (panel components), CHAT4 `ef8fda6` (mount: toggle,
badge, dock, sheet), CHAT5 `460b30b` (e2e + docs), CHAT6 (the dock
resizes by its edge — a post-review ask); maintainer direction moved
chat, a binding non-goal, into scope first (rule 9 and the non-goals
list below lost it). Merge and version are the maintainer's call.**
Plan at `.scratch/CHAT.md`.
Outstanding manual capture rows:
`.scratch/CAPTURE-CHECKLIST.md` (new: taskbar brand-icon check). Human
queue (maintainer): trademark search; a courtesy message to the
upstream author (D2) — nice to have, not a gate. The first public
release tag is v0.6.1 (2026-12-27 — the flip checklist's step 6; the
flip itself is done: repo public, old release assets kept, the Pages
URL in the README; nothing license-related gates any more, OSS5).
Publishing home
settled for v0.1.0 — see Deployment + Attribution.

Full design rationale lives in the predecessor project's notes (outside
this repo); the slice-by-slice build plan lives in local, uncommitted
scratch (`.scratch/` — if missing, ask the maintainer).

## What this is

**Amphitheater** — a very small, self-hosted screen sharing app; the
production-grade, clean-room rewrite of `simple-central-screenshare`
(a private Screego replacement). Two inherited values:
**observability** (every join/leave/share/stop/state change logs to
stdout — an event that isn't logged didn't happen) and **simplicity**
("very very simple" is a requirement, not a mood).

The shape: a **sharer** publishes their screen (+ screen audio only) —
or their camera, VIDEO only (`media/cameraCapture.ts`, WC1; its dialog
tab is WC3) — to the server; a centralized **SFU** (mediasoup) fans it
out to everyone on
the room page (`/r/<id>`). Room identity + TTL bookkeeping persist
across restarts (survives deploys); rosters and media rebuild from
rejoins. Accounts
gate room _creation_; joining needs only the link — the room id is the
capability. A React SPA serves browsers — the only client (the Electron
desktop shell was removed 2026-11-03, DR1–DR8; its native powers
are covered by browser portal capture and the Audio Layer).

## Hard limits and non-goals

- **Microphone audio: never.** The only audio this app ever carries is
  screen audio (tab/system) captured as part of a screen share. No mic
  capture anywhere, browser or layer; mic paths in the capture engine
  stay unwired. A webcam is VIDEO ONLY — the client's one `getUserMedia`
  call passes `audio: false`, and a test pins it (WC1, ruled 2026-12-26).
- **No p2p mesh in v1** — centralized SFU only (may return post-v1 with
  its own room-id prefix).
- No recording, reactions, mobile native apps, TURN. Chat is the one
  entry that left this list: the maintainer moved it into scope on
  2026-11-30 (Task 13) as an **ephemeral** room text chat — nothing
  persists, nothing replays — so "in-memory by default" still holds.
- No multi-server scaling. Persistence is users/sessions, **room
  identity/TTL** (survives restarts — ROOM1), and **network history**
  (per-room traffic samples + room lifetimes, node:sqlite, 14-day
  retention — maintainer moved it into scope for Task 9c: the
  "provider traffic alert — which rooms did it?" question needs
  after-the-fact answers). Peer rosters and media state stay
  in-memory.
- Closed registration: the first user is admin; the only way in
  afterwards is admin-created accounts.
- The only third-party source is the capture-engine submodule
  `layer/vendor/bnuuy-audio-capture` (MIT, pinned by commit); the
  daemon talks to it through one narrow, documented interface —
  `layer/app/ffi/engine_ffi.{h,cpp}` → `engine_ffi.rs` (AGENTS.md
  rule 5).

## Concepts

- **Room** — a page at `/r/<id>`, deleted on TTL (default 1 h, carried
  over from the prototype) after the last peer leaves. Identity + TTL
  bookkeeping persist in the app db (write-through; occupied-at-shutdown
  rooms restore with a fresh TTL window), so a deploy doesn't kill
  rooms — peers/rosters rebuild as clients rejoin. A dropped socket is
  not a leave: the peer's seat lives through SERVER_GRACE_MS (75 s),
  flagged `connected: false`, hoping a resume token re-attaches it
  (same id/name/media); expiry runs the old teardown cascade. A
  DELIBERATE leave skips grace — the seat goes at once, no ghost
  row: a ws close of 1000/1001, or the leave receipt (`POST
  /api/rooms/:id/leave`, a keepalive beacon from pagehide carrying
  the seat's resume token — browsers don't guarantee ws close
  frames survive page death).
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
- **Instance** — a deployed Amphitheater server; a client is
  same-origin with it by construction (the desktop multi-instance
  model — picker, vault, probe — died at DR3).
- **Host mode** (Task 10 — PARKED 2026-11-03 with the desktop
  removal: host mode WAS the desktop app running its own sidecar
  server + reverse proxy; built slices live on the `auto-hosted`
  branch as the archive, plan in local scratch).

## Architecture (built slice by slice)

pnpm workspace at the root, tooling deduped to the root
(`tsconfig.base.json`, oxlint, prettier, `.editorconfig`). Rows below
are purpose + entry points + invariants; the story of how each got here
is HISTORY's job, not this table's.

| Package    | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `client/`  | React 19 + Vite SPA. Tailwind v4 design tokens (`primary`/`primary-strong`/`primary-soft` @theme aliases over the amber ramp — components never name colors), Inter Variable self-hosted, lucide-react icons. Pages: landing (join row parses bare id or full link; foreign-instance notice; Create room for accounts), room `/r/:id` (roster popover; ShareControls = THE share button — "Start sharing" idle and live alike (D2, ruled 2026-12-26: `toShareControl` has no "more" kind any more; every start is its own pre-share dialog) — which opens the pre-share dialog (`ShareDialog.tsx`, native `<dialog>`, and since WC3 two ARIA tabs with MANUAL activation: "Share your screen", the default on every open, and "Share webcam" — `WebcamPanel.tsx`, a MIRRORED live preview (`-scale-x-100` on the `<video>` alone, D5) or a `role="status"` line + Try again on every dead end (denied / no-camera / failed / unsupported, via a typed `DEAD_END_KEYS` map); Start sharing is enabled only once the preview is live; arrows move focus, the click requests — the one `getUserMedia` runs synchronously inside that click, never from an effect — so the camera is on exactly while its tab shows, Cancel/Escape/backdrop/tab-back release it on the spot, and the confirm TAKES the stream unstopped as `ShareIntent { source: "camera", stream }` (or `{ source: "screen" }`) → `RoomHeader.onStart` → `RoomStatus.onStartShare` → `RoomLive`, which calls `start(CAMERA_PROFILE, { source, stream })` or the screen start; opening the dialog never asks for the camera, and a refusal is the TAB's state, never the header's red line; the screen tab — quality select, six presets in `media/shareProfile.ts`, default 1080p30, plus, when an Audio Layer is connected, the app-audio checklist — checked apps are tapped, nothing checked is no app audio (custom-styled checkboxes; the none/all/pick radios were removed 2026-11-03); browsers without one see quality alone plus the layer's Connect offer (`LayerConnect.tsx`: a GRANTED local-network permission auto-connects from the dialog's open — silent by definition, returning users never see a button; every other state connects on the Connect click, and the prompt fires there, NEVER on the dialog's open, so layer-averse users never meet a permission dialog; while probing with the permission not granted the copy says to accept the pending prompt, and a prompt denied mid-flight re-queries into `denied` on queryable browsers (Chrome 142+/Firefox 150+) while unqueryable prompters (Firefox 147–149) get a hedged absent copy — the probe waits 90 s while a prompt may be pending, 1.5 s when granted; since BL3 2026-12-01 an ABSENT probe also offers Open Amphitheater Audio Layer wherever the primary pointer is fine — the click's `location.assign("amphitheater://audio-layer")` starts the registered daemon through the OS prompt, `layer/launch.ts` polls the quick probe every second for up to 60 s (`launching` state, Stop connecting aborts, the navigation is never retried on its own), then the normal connect); picks persist on change and ride the confirm — since v7 EVERY start opens the dialog afresh (idle, Share more screens, Try again), so each stream picks its own quality and app audio; the header button never stops a stream); tiles unmuted-by-default (browser autoplay refusal falls back to muted) with per-tile volume/fullscreen/feature-detected PiP and a per-tile stream-stats toggle — the mute/volume pair only on a stream that carries audio: `WatchedShare.audio` once the share's audio consumer lands, or its `isAudioPending` while an announced audio producer's consumer is still in flight (TA2 — the pair shows WITH the tile, never pops in after it; a failed consume emits so the flag retracts); a webcam never has either (rule 9), and neither does a screen picked without sound — keyed on the audio, never on a kind: nothing on the wire says "camera", D7; TA1–TA2, 2026-12-27) — per-stream viewer preferences (mute, remembered audible volume, stats-panel open) live in `RoomLive`'s `useRoomTilePrefs` (pure transitions + dB gain curve in `tilePrefs.ts`, keyed by `shareId`, in memory only, threaded `RoomLive → RoomStatus → JoinedRoom → ShareTiles → ShareTile`, and `RoomStatus` shares one wrapper tree across `joined`/`reconnecting` so `JoinedRoom` never remounts on a reconnect blip — audio/volume/stats/pins survive pin/unpin, stage↔strip moves, reconnect blips, and server restarts that republish under the same `shareId`; `useTileAudio` applies muted/volume in `useLayoutEffect` before `useShareVideo` attaches `srcObject` so remounted muted tiles never blip audio, and strip tiles suppress stats polling/rendering while keeping `isStatsOpen` remembered); the control overlay is ALWAYS visible below `sm` (touch has no hover; the row wraps, and the name chip parks top-left to clear the corner) and hover-revealed from `sm` up (Activity button → top-right panel via `TileStatsPanel`: resolution, FPS current/declared-target, bitrate, jitter, loss, codec per kind, 1 s poll while open — `media/streamStats.ts` parses+diffs consumer `getStats()`, `watchClient` exposes it as `share.readStats()`, `useTileStats` owns the polling; the target is declared by the sharer's produce frame and rides `ProducerView` to every viewer), multi-pin (any number of shares) → equal-space stage grid + strip layout (strip tiles carry a compact control set: mute/pin/PiP only), veiled "Your Stream" SelfTile (a camera stream's reads "Your Camera" and is MIRRORED since WC2 — `-scale-x-100` on its `<video>` alone, the veil's text and the Stop never flip; ruled 2026-12-26; its Stop is top-right, always visible, outside the veil; header = Room ID + copy-full-link), login (setup vs sign-in), admin (5 s poll + immediate refetch on writes; one-time-password hand-off card; three-dots menu + ConfirmDialog; phase-1 VitalsCard — uptime, ONE stacked system-memory bar (node + mediasoup amber family, other = rest-of-system gray, empty track = free, legend with peaks + host line), CPU rows, idle-worker honesty), settings + about (back affordances are ONE shared `components/BackLink.tsx`: history-back when app history exists, fixed-parent push only on a deep-linked first entry — a back must NEVER push, a pushed "back" ping-pongs against every history-back), Identity: versioned storage layer `src/storage.ts` (envelopes + ordered migration chain; NEW keys go through it, never raw localStorage) under `amphi.*`. Accounts join rooms under their SERVER-STAMPED name (audit L3, protocol v4): `useRoomSocket` resolves the session and takes `welcome.you` as truth — name AND `isSelfVisitor`; the session gate LATCHES once per mount (connection lifetime keys to identity, never to better-auth's `isPending` fetch state — a visitor's focus refetch flips it true mid-flight and, pre-latch, tore down live room sockets on every tab refocus); the frame→state translations are PURE functions in `roomState.ts` (connectionFromWelcome/applyPeerJoined/Left/Renamed/applyClosed/applyProducerEvent/applyChatMessage — unit-tested directly; the chat log (task 13) is the session's: newest `MAX_CHAT_ENTRIES` = 10,000 `chat-sent` entries with monotonic keys, `isCropped` latched on the first drop, reset beside `setProducers([])` and deliberately NOT on resume; its UI — `ChatPanel` = a `role="log"` list that sticks to the bottom only while the reader is within 40 px of it + `ChatComposer` (Enter sends, Shift+Enter is a newline, an IME Enter is ignored, `maxLength` 500), `ChatEntryRow` (name + `(visitor)`/`(you)` tags, time right-aligned, plain text below), `chatTime` (Intl in the UI language: time / date / date+year by day; formatters cached per locale — a fresh `Intl.DateTimeFormat` is ~46 µs vs ~1 µs per format); `ChatEntryRow` is `memo`-ized — entries keep their identity across appends, so a new message renders one row, not the retained log). Mounted by `RoomLive`'s `useRoomChat` (`RoomChat`: `log`, `you`, `isOpen`, `unseenCount`, `toggle`, `close`, `send` — unseen DERIVED from the log — the entries after the one latched by identity at the last close, never by key (keys replay from 0 on a reset; CHAT5's e2e caught a first message keyed 0 reading as "nothing seen"), open = seen, in memory only, so it survives the `JoinedRoom` remount), threaded `RoomLive → RoomStatus → JoinedRoom → RoomHeader` like `audio`/`layer`: the header's `ChatButton` (the `Popover` button look via exported `POPOVER_BUTTON_CLASS`, `aria-expanded`, red `bg-red-600` badge capped at 99+ while the name says the exact count) beside the roster; `JoinedRoom` picks the shell with `useMediaQuery("(min-width: 640px)")` — never CSS, a shown modal `<dialog>` is inert-making even at `display: none` — `ChatDock` (an `<aside>` beside the stage, `w-80` by default and resizable by its splitter — `chat.dockWidth`, 240 px to 45% of the viewport, clamped live through `useViewportWidth`; no X: the button or Escape closes, never an outside click) or `ChatSheet` (a native `<dialog>` on the ShareDialog pattern, `90vw × 90dvh`, X / backdrop / Escape close), both mounting only while open and both wrapping the same `ChatPanel`. `useMediaQuery` is `matchMedia` + `useSyncExternalStore` (one `MediaQueryList` per query, cached); tests stub jsdom's missing `matchMedia` with `testing/fakeMatchMedia.ts`); roster rows + tile chips render the `(visitor)` tag on anonymous peers, so a badge-less name is server-guaranteed; `accountDisplayName()` (shared `accountWireName`) only pre-fills the join frame; visitors keep the adjective-noun identity + navbar pencil rename (bridged to live rooms), accounts cannot rename. The navbar's right side is `components/NavbarMenu.tsx`, mobile-first: below `sm` everything (identity, admin, settings, auth) sits behind a hamburger panel — outside-click/Escape dismiss, closes on row navigation — and from `sm` up the items sit inline; both layouts share the same item components (AGENTS rule 10). `useSessionUser`'s `user` projection is memoized — it feeds effect deps, and a per-render object would churn them; better-auth's session focus refetch is OFF (`sessionOptions.refetchOnWindowFocus: false`, both client branches — mount fetch + mutation/broadcast triggers cover freshness; the default-on refetch once churned visitor room sockets pre-SESSION1 and stays pure chatter). Media `src/media/`: `shareClient` (getDisplayMedia video + screen audio — a mic never appears — through a mediasoup-client Device + send transport — one per stream, each created for its own `shareId` (v7: minted at start, kept across a republish); → capture, maxBitrate → video encodings), `watchClient` (one lazy Device + ONE shared recv transport; one consumer per other-peer producer, grouped per stream (v7: the pair (sharer, `shareId`) is a tile — one sharer's two streams are two tiles under one name); shares carry `readStats()` — both kinds' raw consumer `getStats()` for the tile panel — and `isAudioPending` while an announced audio producer's consumer is still in flight (TA2; claimed-but-unlanded entries join their stream's group, a tile still needs a landed consumer to appear, and a failed consume emits so the flag retracts)), `useScreenShares` (plural since MS3a: `shares: LiveShare[]` — one pipeline per stream under its `shareId`, each carrying a required `source` — "screen" or "camera" (WC2) — plus `attempting` and `failure`; since WC2 `start(profile, { source, stream })` admits a HELD stream, the dialog's camera preview, through the starter's `capture` seam — no picker opens, and the pipeline owns its tracks from the settle on like any capture's; ONE start in flight with a 30 s watchdog and working Cancel; every end — stop(shareId), stopAll, the browser stop bar, a failed republish — leaves through the pipeline's `onEnded`; `republish()` walks the streams sequentially; the header's ONE button reads the collection through `toShareControl` — attempt → Cancel, the cap → disabled "Stream limit reached" (number-free), failure → Try again (even beside a live stream), live or idle → "Start sharing"; it never says Stop — each own SelfTile carries its always-visible top-right Stop, reporting its `shareId`; with several own tiles the label and the Stop take an ordinal, "Your Stream · 2" / "Stop sharing stream 2"), the webcam capture (WC1 — `cameraCapture`: the client's ONE `getUserMedia`, `{ video: 720p30, audio: false }` — VIDEO ONLY, rule 9 — typed `CameraCaptureError` codes `denied | no-camera | failed | unsupported`, the call made BEFORE its first await so a click's gesture is live; `useCameraPreview`: holds a camera for a pre-share preview — `request()` from a click never an effect, `release()` on every exit, `take()` hands the LIVE stream to the pipeline without stopping it, a late capture for a released generation is stopped on arrival, an `ended` track → `failed` never an auto re-request; no UI imports it until WC3), app audio per stream (v7, MS4 — `AppAudioBridge.openAudioTap(selection) → { setHandler, close }` replaced the single-session startShareAudio/stopShareAudio/setAudioDataHandler; `layerBridge`'s tap router keeps the daemon selecting the UNION of open taps — an unchanged union is not re-sent, so stream A's taps are never touched when B comes or goes; the last close selects none — and routes each frame by `sourceId` to every tap that claims it, dropping the rest; `createAppAudioTrack` owns one tap and `dispose()` closes only it; `LiveShare.audio` records what a stream taps so `useAppAudioChoice(bridge, shares)` greys out taken apps in the next picker (disabled, unchecked, "In another stream") and excludes them from the next selection — no two streams tap one app; the persisted picks keep them for later); the app-audio worklet is OURS since AW2 (2026-12-27; the author's file replaced in place): `public/app-audio-worklet.js` is glue — imports and registers `amphitheater-app-audio` (AW-D4) — over pure ES modules with no worklet globals in `public/app-audio/`: `ring.js` (a power-of-two Float32Array with monotonic frame cursors, rebased at an exact drain; `fill()` reproduces the vendored interpolation expression for expression), `downmix.js` (the channel table: AW3's ITU-R BS.775 by count; an unknown count falls back to the first two), `source.js` (one tapped app: the 1.5 s cap → skip to 0.25 s, a 2 s ring; since AW4 the playout target — a 40 ms cushion gated before playback, re-gated after a drain — and the drift controller, proportional on a smoothed fill error, ±0.1 % on the step; `targetMs: 0` switches both off), `processor.js` (sources by id, re-anchor, clamp, the sweep on every 400th `process()` with outputs, threshold 10 s — AW4 fixed the vendored seconds unit that AW1–AW3 had pinned at 10,000); two suites — `media/appAudioWorklet.test.ts`, 43 characterization tests through the fake worklet scope (the AW1 pins run with the target off, as AW1–AW3 saw them; 3, 34, 34b and 41–43 run it on), pinning pass-through, the channel map (AW3, 2026-12-27: ITU-R BS.775 by count — FL/FR at unity, the center and every surround at −3 dB into both buses, the LFE dropped; AW1's 9–11 pinned the center-drop and were replaced by 35–38; 40 pins stereo and mono bit-identical across the table change), linear-interpolation roll-off (`sinc²(π f / fs)`, −1.49 dB at 10 kHz from 44.1 kHz), mixing, backpressure, the stale sweep (10 s since AW4) and the 44.1 kHz-packets-vs-10.67 ms-bursts cadence (before the target: jitter-free 0 of 21 phases on a zero-slack edge, 0.5–5 ms of jitter → 4 to 18 of 21; since AW4: 0 in every row through 10 ms, and a three-packet stall — a 40 ms gap — held in every phase where the bare stream drops out in every phase; 50 ms breaks through: the cushion's honest limit), `roomSocket.mediaRequest` = FIFO with one outstanding request — the media error codes are request-scoped, they never end the connection. Chat plumbing (task 13): `RoomSocket.chat(text)` normalizes the draft first (`normalizeChatText` — CR→LF, tab→space, other C0/DEL dropped, trimmed) and drops locally what still fails `isValidChatText`, because a refused frame is FATAL server-side; `onChat` folds `chat-sent` into `chatLog`. ALL server calls go through `apiFetch`/`wsUrlFor` (`src/instance.ts`: same-origin always — the desktop instance model, bearer vault, and probe/picker died at DR3; the join frame's auth `token` field went with it, the ROOM4 resume token stays). All user-facing copy via i18next typed keys. Client-only deps: mediasoup-client, radix dropdown-menu, recharts (admin network graph — hover/tooltip/axes are library territory, not product logic; ~50 KB gz tree-shaken, no build scripts). |
| `server/`  | Fastify; `src/app.ts` is the composition root (`auth` + `db` required — never conditionally wired; tests use `buildTestApp()` = fresh `:memory:` db + `bootstrapAdmin`). Routes in `src/routes/`, one file per family: health (identity + version), setup, auth (Better Auth: username plugin + synthetic emails, closed registration, first-user-is-admin via an atomic db-hook CLAIM — one statement, "me, and only if no admin exists"; the registration gate stays best-effort (a setup-window racer can mint one stray plain account, never an admin — L4 residual, accepted), last-admin guard; cookie-only — the bearer plugin, the app://shell trusted origin, and the set-auth-token hand-off died with the desktop at DR6, browsers keep the httpOnly cookie), rooms (mint with session; slim view; 503 at cap), admin (rooms + users views + phase-1 `GET /api/admin/vitals` — memory/CPU/uptime from `src/stats.ts` (host totals only — the cgroup container machinery was removed with the meter UI that consumed it), fail-soft, worker null while media idles via `media.currentWorker()`; create account → 12-char one-time password returned once, stored hashed; role change/delete behind last-admin guard), roomWs = the ws endpoint + per-connection state machine (`routes/roomWs.ts`; split: `routes/wsJoin.ts` the handshake — Session/JoinIdentity types, credential choice + name stamping + arrival announce; `routes/wsFrames.ts` post-join frames — sliding-window limiter, ping answer, chat relay (task 13: registry-stamped name + visitor flag, the connection's clock as `sentAt`, fan-out incl. the author, a gone seat → `invalid-state`, metadata-only debug log), media dispatch (`isMediaClientMessage` is an allow-list by type), rename with the account-join refusal; audit L3: join rides the browser's upgrade cookie through `createJoinIdentityResolver` in `src/session.ts` (the ONE session seam alongside `readSession`; the join-frame bearer token died with the desktop at DR6) and the join is STAMPED: server-set account name + `isVisitor: false` on every PeerView; unresolvable credentials degrade to a visitor join; the async handshake guards early frames and closed-mid-resolution sockets; account joins cannot rename → `invalid-state`; `wire.ts` owns POLICY_CLOSE_CODE + rejectConnection); `welcome` snapshot incl. live producers; peer-joined/left/rename/chat-sent fan-out; 64 KiB frame cap; origin gate; 10 s join timeout; sliding-window rate limit — media and chat frames ride the same limiter), static (`client/dist` + SPA fallback; `/api` misses are JSON 404s). `src/rooms.ts` registry (TTL reaping re-armed on last leave) + `src/session.ts` shared gate. Media: `src/media/` is socket-blind (outcomes + teardown results, never frames) — lazy one-worker-one-router; per-peer one recv transport and ONE SEND TRANSPORT PER SHARE (v7: the `shareId` rides the transport and its producers inherit it; at most `MAX_SHARES_PER_PEER` live shares; the last producer of a share retires THAT share's transport and no other; every EMPTY send transport is swept by the next send create, so an abandoned start never strands one), one producer per kind per share, 1 consumer per producer (re-consume closes and replaces — silent swap, fresh consumerId); Opus + VP8, consumers created unpaused; self-consume reads as unknown-producer (sharers preview locally). `src/mediaSignaling/` frame handlers + `src/wire.ts` OPEN-guarded fan-out. DB: `node:sqlite` via Drizzle, boot-time `migrate()`; TWO independent databases — the **app db** (`openAppDatabase`, `AMPHI_DB_PATH`, `drizzle/` chain, `schema.ts`: accounts/sessions) and the **metrics db** (`openMetricsDatabase`, `AMPHI_METRICS_DB_PATH`, `drizzle-metrics/` chain + `db:generate:metrics` script, `metricsSchema.ts`: network history today, further metric families later — disposable in backups by design; neither knows the other's location). `src/netHistory.ts` samples transport counters every 10 s — IN = send-transport bytesReceived, OUT = recv-transport bytesSent, diffing cumulative counters; occupied-but-transportless rooms get zero rows (occupancy is half the forensic answer); retention via `AMPHI_METRICS_RETENTION_DAYS` (default 14, pruned at boot + daily); orphaned live sessions closed at boot; `window=all` spans from earliest stored evidence. `src/rooms.ts` registry (TTL reaping re-armed on last leave; `onCreate`/`onReap` hooks feed the session log). Env knobs: see Running & developing + Deployment. |
| `shared/`  | `@amphi/shared` — protocol types + constants; the ONLY import crossing package lines. `PROTOCOL_VERSION` = 7 (v7, 2026-11-30 — multi-share: a send transport is created FOR a share, `create-transport { direction: "send", shareId }`, and every producer view / `new-producer` carries the `shareId` it belongs to, so tiles can group per stream; `isShareId` pins the id pattern, 1–64 of `[A-Za-z0-9_-]`); room-id 16-hex pattern + `isRoomId`; caps (`MAX_ROOMS`/`MAX_PEERS_PER_ROOM`/`MAX_SHARES_PER_PEER` (5 — maintainer ruling 2026-11-30; a sixth answers `share-limit-reached`)/`ROOM_TTL_MS`/`MAX_MESSAGE_BYTES`/rate-limit pair — `RATE_LIMIT_MAX_MESSAGES` 20 → 100 per 10 s with v7, sized against the stream cap: a start is five frames, a stop two, and crossing the limiter is fatal); `RoomView` + admin API shapes; display-name rules + `generateDisplayName`; ws message unions incl. rename/peer-renamed, chat/`chat-sent` (v6, task 13 — `isValidChatText` is the shared text rule: 500 UTF-16 units, trimmed, `\n` the only control character allowed), the seven media pairs (`create-transport`…`get-router-capabilities`), `new-producer` fan-out, welcome's `producers` late-join snapshot, `MEDIA_ERROR_CODES` (the request-scoped/fatal split both ends of the wire enforce; five since v7 — `share-limit-reached` joined the four); produce frames and producer views may carry an optional `targetFps` (the sharer's declared fps ideal — viewer stats metadata, additive so v5-compatible, nothing enforces it); RTP/DTLS structs are opaque `object`s on the wire — mediasoup owns and validates their shape; `parseClientMessage`/`parseServerMessage`; the app-audio contract (`appaudio.ts` — `AppAudioBridge`
+ `DesktopAudioApp/Selection/Frame`, the names history kept; the
shell-only `DesktopBridge` half and its `window.amphiDesktop`
typing died with the shell at DR7). |
| `e2e/`     | `@amphi/e2e` — Playwright web e2e against the **served build** (root `test:e2e` builds shared → server → client, then boots the built server on :4318 with static serving and a throwaway database — the wipe lives in the webServer command, NOT config top level, because Playwright loads the config module in every worker). Setup bootstraps the admin via the real setup screen (display name "E2E Admin") + storageState. Tests: authed room flow (create → deep-link join → both rosters show the account name → rename → part), admin pane end-to-end (one-time password signs in → not-admin → last-admin guard), bad-link page, denied/cancelled capture paths, and the full media pipeline (synthetic canvas share → real mediasoup handshake → second page watches a live tile, late-join snapshot; the canvas must keep painting). `E2E_REUSE=1` runs the suite against an already-running server (the container recipe, below). |
| `docs/`    | `@amphi/docs` — VitePress 1.6.4 site (dev-deps only; never in the Docker image — its install is filtered; joins root `-r typecheck`/`build`). Mermaid via `vitepress-plugin-mermaid` + mermaid's five UNDECLARED runtime deps declared in-package (strict pnpm, no hoisting) + `vite.optimizeDeps.include: ["mermaid"]` (CJS interop). `base: /amphitheater/` (the GH Pages URL); head favicon link is
base-prefixed BY HAND (`head` entries don't get `withBase`; logo/
hero images do); `.github/workflows/docs.yml` deploys the site to GitHub Pages (Source: GitHub Actions, set 2026-12-27) on every `main` push touching `docs/**`, the lockfile, the workspace file, or itself; a dispatch from another branch builds the artifact and never deploys. Live at <https://rhian-cs.github.io/amphitheater/> since 2026-12-27; the `github-pages` environment is locked to `main` — by GitHub, at enablement. Root `pnpm docs:dev`. CI actions pinned to full commit SHAs with version comments (audit L5, both workflows; bump SHA + comment together). |

Brand assets: the two logo originals live in `brand/` (repo root); all
derivatives (favicon 512, navbar white mark 128, docs logo 512 +
favicon 256, README logo = the original, and the layer's tray/exe
icon source at `layer/brand/icon-512.png`) are generated from them
and never hand-edited.

Data & realtime: Better Auth (username plugin, closed registration) on
Drizzle + `node:sqlite` (users, sessions, room rows — identity +
TTL, ROOM1); mediasoup v3 SFU with plain `ws` JSON signaling
(protocol v5 in `welcome` — skew gets a clean "upgrade your client"
error). The room socket survives drops both ways: server holds
seats 75 s for token resumes, client retries 60 s under the same
identity, ping/pong catches half-open links.
`GET /api/health` carries instance identity (name + version) — the
About card and deploy smoke checks read it.

Testing: vitest (unit + integration incl. `app.inject()`) per package,
Playwright web e2e against the served build; the app-audio worklet runs
under a fake `AudioWorkletGlobalScope` (`client/src/testing/audioWorklet.ts`
— the four globals the worklet reads defined on `globalThis`, the entry
imported with a cache-busting query, `currentTime = frame / sampleRate`,
instant and burst-mode rendering where port messages land only at burst
starts, one clock per load) with signal helpers beside it (sine, ramp,
Goertzel, RMS, underrun detectors); `media/appAudioModules.test.ts` (19)
imports the pure modules in `public/app-audio/` directly (white-box). `getDisplayMedia` stays out of CI (manual capture checklist:
`.scratch/CAPTURE-CHECKLIST.md`; e2e covers the denied-capture path
headless — plus one full-pipeline test where a SYNTHETIC canvas capture
(injected getDisplayMedia) flows through real ICE/DTLS/SRTP to a second
page's live tile; the canvas must keep painting — captureStream captures
on paint).

### Media plane wiring

User-facing diagrams live in the docs (share-session sequence in
`docs/architecture/screensharing.md`; two-plane topology in
`docs/architecture/networking.md`). Agent-relevant wiring:

- Worker + router spawn lazily on first `create-transport` — idle
  servers and non-media tests pay nothing.
- `welcome` carries the live-producers snapshot (late joiners);
  `produce` fans `new-producer` out; stop/leave close producers and
  their consumers room-wide.
- Client side: one lazy Device per capability; sharers get one send
  transport per stream (v7 — each created for its own `shareId`);
  viewers share ONE recv transport with one consumer per producer,
  tracks grouped per stream (v7: `(peerId, shareId)` is a tile's
  identity — two of a sharer's streams are two tiles under one name,
  keyed and pinned apart by `shareId`, the chip by `peerId`).
- RTC plane env: `AMPHI_MEDIA_LISTEN_IPS` +
  `AMPHI_MEDIA_ANNOUNCED_IPS` (PLURAL — renamed from the singular
  v0.1.0 names when they learned comma pairs; clean break, no alias)
  take a single address or a comma pair — dual-stack hosts listen
  `0.0.0.0,::` and announce `<ipv4>,<ipv6>` (one ICE candidate per
  family, the predecessor's dual-stack deployment model; resolved/validated at boot
  by `media/listenIps.ts` — mismatched pairs crash with the fix
  named, never mid-share; announced-only derives the bind wildcard
  per family; neither = loopback dev default), and
  `AMPHI_RTC_MIN_PORT`/`AMPHI_RTC_MAX_PORT` (default 40000–40100 —
  firewall-friendly, ~2 ports per peer ≈ 50 peers, the predecessor's
  window and what cloud firewalls commonly allow; widen freely;
  validated boot-loud by `media/rtcPorts.ts`, whose exported defaults
  are the single truth routerResource falls back to).

## Running & developing

Prerequisites: Node.js ≥ 24 and pnpm (e.g. `corepack enable`).

```bash
pnpm install          # workspace install; only esbuild runs a build script
pnpm dev:server       # tsx watch → http://127.0.0.1:3000 (loads .env if present)
pnpm dev:client       # vite dev → http://localhost:5173 (proxies /api to the server)
pnpm docs:dev         # VitePress docs site (docs/)
pnpm test             # pnpm -r test (server: vitest + app.inject; client: vitest)
pnpm test:e2e         # builds shared+server+client, then Playwright Chromium
                      # against the built server on :4318 (fresh throwaway DB;
                      # needs `playwright install chromium` once)
pnpm typecheck        # builds @amphi/shared, then tsc per package (docs included)
pnpm lint             # oxlint at the root
pnpm build            # all packages (client → vite dist, server → tsc dist,
                      # docs → vitepress dist; docs build FAILS on dead links)
```

Local dev = two processes: `dev:server` + `dev:client`; Vite proxies
`/api` **and room ws** to the server so the browser sees one origin. The
proxy target honors `AMPHI_DEV_SERVER` (default `http://127.0.0.1:3000`)
when something else occupies 3000. Note Vite's dev server binds
`localhost` as IPv6-only (`[::1]`) by default.

**Database + secrets:** users/sessions and room rows (identity +
TTL — ROOM1) live in SQLite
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
(solution file referencing every package) exists so language servers
starting at the repo root associate every file with its real project —
without it, editors can check `client/src/*.tsx` outside
`tsconfig.app.json` and lose the `jsx` setting (symptom: `Cannot find
name 'h1'`).

Server env knobs: `PORT` (default 3000), `HOST` (default `127.0.0.1` —
loopback-behind-proxy is the reference deployment; override for
containers), `LOG_LEVEL` (default `info`; logs are pino JSON on stdout),
`AMPHI_ALLOWED_ORIGINS` (comma-separated extra origins allowed to open
room sockets — same-host and the Vite dev origin `http://localhost:5173`
are always allowed).

## Deployment (Docker)

User-facing guide: `docs/getting-started/docker.md` (pull-first: a
one-command `docker run` taste, a complete copy-paste compose file
with inline environment, the full single-site Caddyfile, env table,
firewall, updating, data location) + `docs/getting-started/duckdns.md`
(domain; its env snippet now points at the compose environment block).
This section keeps the internal notes.

- **One image serves everything** — API, SPA, room ws, RTC plane
  (deploy-time unity: the client build ships inside, and `welcome`'s
  protocol version is the skew backstop). `docker compose up -d --build`
  with the checked-in `compose.yaml`.
- **Image**: multi-stage. Builder carries python/pip/gcc/make because
  mediasoup's worker compiles at install; runtime is `node:24.22.1-slim`
  (pinned — the security floor; bump on Node security releases)
  with the server's `pnpm deploy` output + built client at
  `/app/client/dist` (exactly what `routes/static.ts` resolves — zero
  code changes). Non-root `node` user, `HEALTHCHECK /api/health`,
  `AMPHI_DB_PATH=/data/amphi.db` baked, ~500 MB.
- **compose**: `network_mode: host` — bridge NAT + publishing the
  ~10 000-port UDP range + ICE is a non-starter. HTTP listener binds
  loopback for the host's Caddy (ws upgrades pass through); RTC binds
  real interfaces natively. IPv6-only hosts are the first-class pattern
  (DuckDNS AAAA + `AMPHI_MEDIA_ANNOUNCED_IPS` = public v6). SELinux
  hosts: bind mounts need the `:Z` label (the named volume doesn't).
- **Proxy-aware auth**: `AMPHI_TRUSTED_PROXIES=127.0.0.1, ::1` keeps
  better-auth rate limiting per-client via X-Forwarded-For (fallback =
  one shared bucket, logged on first hit); `BETTER_AUTH_URL` (public
  origin) silences better-auth's base-URL warning. Verified in-container.
- **Release pipeline** (`.github/workflows/release.yml`, tag push
  `v*`): `checks` (full install → typecheck + lint + test + the
  third-party notices current) gates the
  two publishers — `docker` pushes `rhianmoraes/amphitheater:<version>`
  + `:latest` (Docker Hub repo is PUBLIC, maintainer call 2026-10-10)
  and `layer` (pinned
  `ubuntu-24.04`), which builds the Rust daemon twice — native Linux
  (PipeWire engine) and Windows cross via cargo-xwin — the engines
  are the `layer/vendor/bnuuy-audio-capture` submodule since OSS1
  (2026-12-27), checked out by this job alone since OSS3 (2026-12-27,
  `submodules: recursive` — `checks`/`docker` never read `layer/`) —
  CREATES the GitHub Release once its own gates pass (release notes:
  curated `.github/release-notes/<tag>.md` wins, `--generate-notes`
  falls back) and uploads the Linux tar.gz, the Windows exe BARE (no
  zip wrapper — maintainer call 2026-11-02 after the SmartScreen/zip
  flags), both sha256s and `THIRD_PARTY_NOTICES.txt` into it (the
  assets have downloaded without a GitHub sign-in since the repo went
  public, 2026-12-27) — the notice is generated at
  package time
  from the submodule's own LICENSE + the pinned commit, never
  hand-edited, and rides inside the Linux tar too (the bare exe's
  MIT condition); the cross needs `clang-cl` ≥ 19 (MSVC STL floor; noble's
  default is 18 — apt `clang-tools-19`/`llvm-19` symlinked to the
  plain names, the v0.3.0 first-run fix). The Windows exe carries
  embedded resources — build.rs via `winresource`, compiled by
  `llvm-rc` (from the same `llvm-19` install as `llvm-lib`):
  VERSIONINFO
  (CompanyName `rhian-cs`, FileDescription/ProductName
  `Amphitheater Audio Layer`, versions from layer Cargo), the brand
  `.ico` (regen: `tools/gen-tray-icons.py`, then `cargo fmt`), and
  the asInvoker/PerMonitorV2 manifest incl. the comctl32-v6
  dependency that re-enables a future TaskDialog (dialogs.rs). This
  is unsigned-exe hygiene — SmartScreen/AV heuristics key on
  missing metadata; the exe stays UNSIGNED by design (ruled
  2026-12-28, the ST series): SmartScreen has no submission route
  (WDSI closed the v0.6.1 submission with no detection), EV no longer
  bypasses it, Azure Artifact Signing is US/Canada-only for individuals
  — the Microsoft Store MSIX is the signed Windows channel instead
  (`.scratch/STORE-MSIX.md`). Versions move in all seven
  package.jsons together; root drives `/api/health` + About.
  amd64-only for now. Prerequisites
  (maintainer, one-time): Docker Hub repo + access token, secrets
  `DOCKERHUB_USERNAME`/`DOCKERHUB_TOKEN`.
- **Store pipeline** (`.github/workflows/store-msix.yml`, ST3,
  COMMITTED `dfc0f7e` on the `store-msix` branch, not pushed): `workflow_run` on `release`
  (green runs only) or dispatch with a tag (empty = the latest
  release); one job `msix` on `windows-latest` (Server 2025: Windows
  SDK 10.0.26100.0 on the image, the job elevated, MSIX install
  supported); shell `powershell` = Windows PowerShell 5.1, the
  scripts' shell. Downloads the release's Windows `.exe` + `.sha256`
  (`gh release download`; it never builds), `pack.ps1 -Install`,
  `smoke.ps1 -Name <Identity Name, read from the manifest>` (start by
  AUMID → alive 3 s → the log since the offset says
  `packaged app (MSIX)`, classic key unchanged; start through
  `amphitheater://audio-layer/` → `launch: started from the browser`;
  `Remove-AppxPackage`), then untrust + remove under `if: always()`,
  a job summary with the `.msix` SHA-256, and the artifact
  `msix-<tag>` (`.msix` + `.cer`). Checkout v7.0.1 and
  upload-artifact v7.0.2 pinned by SHA; `core/tests/store_manifest.rs`
  holds the three files to ASCII, the shell, and the pins. The
  Partner Center upload after it is manual (D2).
- **Container verification (reusable recipe)**: run the image with host
  networking on the e2e port (`PORT=4318`, narrow RTC range,
  `AMPHI_MEDIA_ANNOUNCED_IPS=127.0.0.1`, throwaway secret) and
  `E2E_REUSE=1 pnpm --filter @amphi/e2e e2e` — the suite runs against
  the container instead of spawning its own server.
- **Fresh-install lessons** (first fresh-lockfile install ever ran in
  the image): `ws` must be a prod dep (was devDep-imported by shipping
  code); pnpm 12 needs `allowBuilds` entries for auto-installed peers
  (`@prisma/client`, `better-sqlite3` — better-auth/drizzle peers) — a
  warm local store hides both.

## Dependency philosophy & working agreement

- Battle-tested libraries over hand-rolled code; fewer maintained lines
  beats fewer dependencies; **never hand-roll auth/security/crypto**.
  Hand-written code is for product logic only. Every new dependency
  needs a one-line justification.
- pnpm pinned via `packageManager`; strict `node_modules` (no phantom
  deps — the shared/-boundary is enforced mechanically); pnpm 12's
  default-deny build scripts with an explicit `allowBuilds` map +
  `ignoredBuiltDependencies` list (fresh installs evaluate every
  script — even auto-installed peers — so every script-bearing dep in
  the lockfile needs an entry; see the Task 8 Docker note).
- Every slice: review-sized, one topic, tests ship with the code,
  typecheck + lint + tests green before review, the maintainer reviews
  everything before it counts as landed.

## Attribution & licensing situation

- Repo license: **MIT** (ruled 2026-12-27, OSS4; `LICENSE` at the
  root, `Copyright (c) 2026 Rhian Moraes`; `"license": "MIT"` in the
  six `package.json` manifests and `license = "MIT"` in the Cargo
  workspace). The pre-OSS4 "deferred" stance and rule 5 (no public
  release of Relay-derived builds) are retired (OSS5).
- The Audio Layer's capture engines are the git submodule
  `layer/vendor/bnuuy-audio-capture` (`@ventsin/audio-capture`, MIT,
  pinned `d39b7e7`) — the only third-party source in the tree, the
  vendored copy gone since OSS1 (2026-12-27); the notice ships in
  every layer release (`THIRD_PARTY_NOTICES.txt`, generated in CI
  from the submodule's own LICENSE + the pinned commit, OSS3). Our C
  ABI to it: `layer/app/ffi/engine_ffi.{h,cpp}` →
  `layer/app/src/engine_ffi.rs`; the identifiers carry the upstream
  package's name (OSS2).
- The per-app audio worklet is ours
  (`client/public/app-audio-worklet.js` + `public/app-audio/`), built
  test-first (AW series, 2026-12-27); design informed by ventsin's
  appAudioWorklet, credited in the entry file.
- Publishing state: Docker Hub repo `rhianmoraes/amphitheater` is
  PUBLIC (maintainer call 2026-10-10); the GitHub repo is PUBLIC
  since 2026-12-27 — the go-public flip, history kept (D2), old
  release assets kept (D2b). The docs site is live at
  <https://rhian-cs.github.io/amphitheater/> the same day (the
  DOCS-PAGES series; `docs.yml` deploys it). A courtesy message to
  the upstream author (D2) is nice to have, not a gate.
- Attribution design: build-time generated license files
  (rollup-plugin-license → `dist/third-party-licenses.txt` in the Vite
  build, served by Fastify static, fetched by the About page —
  regenerated on every build, it cannot drift; generate-license-file →
  committed `server/THIRD_PARTY_NOTICES.txt`, copied into the image by
  `COPY server server`, root `pnpm run licenses` regenerates it —
  hand-regenerated, so it drifted for three months once; since
  2026-12-27 `pnpm run licenses:check` and the release `checks` job
  fail on a stale copy, and AGENTS.md §3 makes the regen part of any
  slice that moves `server/package.json` or the lockfile). The
  curated-credits layer
  and the shell's THIRD_PARTY_NOTICES bridge died with the desktop
  (DR4) — every entry was desktop-only (Electron, Relay modules).
