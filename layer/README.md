The Amphitheater Audio Layer (Task 12).

The layer/ workspace is subject to the repository's rules
(../AGENTS.md). Its real capture engines are the git submodule
`vendor/bnuuy-audio-capture` (`@ventsin/audio-capture`, MIT) — what
it is, the pinned commit and how to bump it: `vendor/README.md`.
Only its `native/` directory is compiled; everything else here is
ours.

## Building

The engines are a submodule, and a submodule is a pointer, not a
copy: `git clone` and `git worktree add` both leave it empty. Step
one, always:

    git submodule update --init

Only the `--features engine` build needs it — `cargo build` and
`cargo test` run without it, and `build.rs` names the command when
it's missing.

Default build (mock engine, no system dependencies):

    cargo build --release -p amphitheater-layer-app

Real capture engine (PipeWire on Linux, behind the `engine` cargo
feature) needs the PipeWire development headers — the pkg-config
file it probes for is `libpipewire-0.3` (still the name under
PipeWire 1.x):

    # Fedora
    sudo dnf install pipewire-devel

    # Debian / Ubuntu / Mint
    sudo apt install libpipewire-0.3-dev

    # Arch (headers ship with the main package)
    sudo pacman -S pipewire

    cargo build --release -p amphitheater-layer-app --features engine

A C++17 toolchain (g++/clang++) is required for the engine build
only; everything else is Rust. Manual smoke against a running
daemon: `node dev-client.mjs <port>`.

## Windows exe resources

The Windows build embeds version info, the brand icon, and a
manifest (`.rsrc`) via `winresource` in `app/build.rs` — an
unsigned, metadata-less cross-compiled exe is exactly what
SmartScreen/AV heuristics flag hardest. The exe is still unsigned
(reputation stays per-hash); Authenticode signing is a separate,
pending decision. The manifest carries the comctl32-v6 dependency a
native TaskDialog would need, should the Add-site input ever move
off PowerShell. The icon source is `brand/icon-512.png` (the brand
logo at 512, self-contained in this workspace): regenerate with
`python3 tools/gen-tray-icons.py`
(then `cargo fmt` — rustfmt wraps the generated array), which also
re-emits `icons.rs` and `app-32.png`. Cross-compiling needs
`llvm-rc` on PATH for the resource step (Fedora: comes with
`clang`; CI symlinks `llvm-rc-19`).

## The tray (AL4)

The daemon ships a tray icon by default: state overlays (idle /
connected / capturing-with-a-live-dot / error), the Allowed-sites
submenu (Add site… to allow a pasted URL — parsed to its origin —
plus per-site revoke; revoking kills that origin's live capture),
Open logs…, and Quit. `--no-tray` runs headless (add
sites with `--allow-origin`).

- Linux: StatusNotifierItem over D-Bus (ksni, pure Rust — no GTK
  build dependencies). Native on KDE; GNOME needs the AppIndicator
  extension, and without any SNI host the daemon logs it and runs
  headless.
- The Add-site input is the DE's own: zenity (GNOME) or kdialog
  (KDE) on Linux; on Windows, PowerShell runs a static WinForms
  script (`add-site.ps1`, `include_str!`d — nothing to quote,
  nothing hand-rolled) and shows the OS's own input form; a notice
  is the OS's own `MessageBoxW`. No dialog tool available → log,
  nothing added. Every hop logs.
- Logs: stdout plus the state dir's `layer.log` —
  `$XDG_DATA_HOME/amphitheater-audio-layer/` on Linux,
  `%APPDATA%\amphitheater-audio-layer\` on Windows ("Open logs…"
  opens it). The allowlist persists beside it as `allowlist.json`.
- Tray strings are EN-only v1 (plan ruling D11).

Installing the Linux build the way the AppImage installs:

    pnpm install:layer:linux

(builds with the real engine, then `install/install-linux.sh`:
~/.local/opt payload, ~/.local/bin link, menu entry — claiming the
scheme — + icon).

## Launching from the browser (BL1–BL2)

A page can start the daemon. When nothing answers the health probe,
the share dialog and Settings offer **Open Amphitheater Audio
Layer**: a navigation to `amphitheater://audio-layer` — inert, no
origin, no action (`LAYER_LAUNCH_URL` in `core/src/protocol.rs`,
mirrored in `shared/src/layer.ts`). Two things make it work:

- **The daemon takes a launch.** clap accepts one optional
  positional `[URL]`: the launch URL, recognized by ASCII
  case-insensitive equality — also with the single trailing slash of
  the canonical form Windows hands any handler it launches — never
  parsed, never logged raw (a
  stranger's argument logs its length only; either way a plain
  start, logged `launch: started from the browser`). `serve()`
  binds the port BEFORE the engine starts, and a port already in
  use is one warn line and exit 0 — a second launch while the
  daemon runs is quiet, never a second engine.
- **The daemon registers itself** (`app/src/scheme.rs`) for
  `amphitheater://` on every start, right after the bind — so only
  the instance that became the daemon ever writes. Read-compare
  first, write only on change, never fatal (a daemon that can't
  register still works started by hand); every outcome a log line
  (`Current` | `Written { previous }` | `Skipped`). Windows:
  `HKCU\Software\Classes\amphitheater` — `(Default)` "URL:Amphitheater
  Audio Layer Protocol", `URL Protocol`, `DefaultIcon` "<exe>,1",
  `shell\open\command` "<exe>" "%1" — through the windows-sys
  registry API directly: no reg.exe, cmd.exe or PowerShell, own
  key only, never HKLM, never another scheme's key. Linux:
  `$XDG_DATA_HOME/applications/amphitheater-audio-layer.desktop` with
  `%u` and `MimeType=x-scheme-handler/amphitheater;`, plus a
  best-effort `update-desktop-database`. An entry counts as current
  when its Exec program resolves to the same file (symlinks
  canonicalized — the installer's `~/.local/bin` link IS the
  payload, so the installer's file is never rewritten) AND it
  passes `%u` AND claims the MIME type; an older installer entry
  without the MIME type is stale however right its path looks, and
  is rewritten on the next start.

The registration is an association, not persistence: it starts
nothing by itself — no autostart, service or scheduled task (the
v0.3.3 removal stands). It follows the exe when it moves: run it
once from the new place and the entry is rewritten, logged with the
previous command. Two copies on disk follow whichever ran last.
The daemon's version is the product's — the same `X.Y.Z` as the
release, so the Store package (`X.Y.Z.0`) and the log's first line agree;
the wire protocol keeps its own number (1).

**A packaged copy registers nothing (ST1).** The Microsoft Store build
is an MSIX package: its manifest declares the `amphitheater` protocol
(`uap3:Protocol Name="amphitheater" Parameters="%1"`), and Windows
registers that with the package and removes it with the package. From
inside a package the daemon's own registry write would land in a
per-app private hive no browser reads, pointing at an exe path the
next Store update replaces — so `ensure_registered` asks Windows for
package identity first (`GetCurrentPackageFullName`, the size query
with a null buffer) and a packaged daemon logs
`scheme: registration skipped — packaged app (MSIX) …` without
reading or writing. The bare `.exe` is unchanged. A Store install's
state is package-private for the same reason: its allowlist and log
live under
`%LOCALAPPDATA%\Packages\<package family name>\LocalCache\Roaming\amphitheater-audio-layer`.

## Protocol compatibility

One number governs the wire: the protocol version (the WS
subprotocol is derived from it). A client offering a different
number still completes the handshake — the daemon sends one
`unsupported-protocol` frame naming its own number and closes, so
the page can say which side is stale ("update the layer" vs "reload
the page"). That talk is gate-addressed: it answers allowlisted
origins; a mismatched offer from an origin you haven't allowed is a
plain 403 (the frame is undeliverable anyway — subprotocol
negotiation would fail first). A subprotocol outside the
`amphitheater-audio-v*` family is a plain 400: not our tenant.

## Windows cross-build

From Linux, no wine (plan §5.4). The Rust-only build (mock engine)
needs just the toolchain:

    rustup target add x86_64-pc-windows-msvc
    cargo install cargo-xwin
    cd layer && cargo xwin build --release -p amphitheater-layer-app --target x86_64-pc-windows-msvc

The real WASAPI engine adds a C++ cross toolchain — build.rs picks
clang-cl (compiler) and llvm-lib (archiver) automatically when the
target is Windows and the host isn't; cargo-xwin supplies the
MSVC CRT/SDK headers:

    # Fedora (clang compiles, llvm provides llvm-lib)
    sudo dnf install clang llvm

    cargo xwin build --release -p amphitheater-layer-app \
        --features engine --target x86_64-pc-windows-msvc

No environment variables needed (verified on Fedora 44: a ~3.9 MB
.exe with the WASAPI engine linked). The CRT is linked statically
(`.cargo/config.toml` + `/MT` for the C++): the .exe needs no VC++
redistributable on the machine.

## The Store package (ST2)

The Windows daemon also ships as a Microsoft Store app (MSIX): the
Store signs the package at publish, the one route Microsoft documents
as never showing SmartScreen's "unrecognized app" warning. `store/`
holds what the package is made of:

- `AppxManifest.xml` — the package identity (public values; they sit
  in every installed copy) and the `amphitheater://` declaration with
  `Parameters="%1"`: Windows hands the daemon the launch URL as its
  first argument, as the bare `.exe`'s own registration does. The
  committed `Version` is a placeholder; `pack.ps1` stamps it.
  `rescap3:MigrationProgIds` names the bare `.exe`'s key so Windows
  hands the association to the package at install.
- `assets/` — the three PNGs the manifest names, generated from the
  brand logo by `tools/gen-store-assets.py` (pure stdlib, like the
  tray icons).
- `pack.ps1` — packs and signs on any Windows machine with the
  Windows SDK installed, with no Microsoft account:

      cd layer\store
      .\pack.ps1 -Exe ..\target\x86_64-pc-windows-msvc\release\amphitheater-layer-app.exe -Version v0.6.2 -Install

  `MakeAppx` packs, a self-signed certificate whose subject is the
  manifest's `Publisher` signs (`signtool`, SHA-256, no timestamp),
  and the output lands in `store\out\`: `AmphitheaterLayer-<version>.msix`
  and the certificate's public half, `.cer`. `-Install` (an elevated
  PowerShell) trusts the certificate in `LocalMachine\TrustedPeople`,
  replaces any installed copy of the package and installs the new
  one, then prints the launch line and the uninstall command.

The signature is a test signature: it installs only where that
certificate is trusted (the per-user `TrustedPeople` store is not
enough — `0x800B0109`). The Store replaces it at publish, so there
is nothing to protect — the private key stays in the packing user's
`CurrentUser\My` store with no password. The version is the release
tag plus `.0` (`v0.6.2` → `0.6.2.0`); every Store submission must be
higher than the last one published.

What the VM showed (Windows 10 22H2, 2026-12-28): a packaged copy
registers nothing (`scheme: registration skipped — packaged app
(MSIX)` in the log), and once the package is installed it handles
`amphitheater://` whether or not a portable `.exe`'s key is still
there, live or stale. The launch URL arrives as
`amphitheater://audio-layer/`, the canonical form Windows hands any
handler it launches (the portable `.exe` has logged the same
27-byte argument since 2026-12-01), which `is_launch_url` accepts. A Store install
on a machine where the portable `.exe` ran keeps using the existing
`allowlist.json` and `layer.log` (AppData fall-through: a file that
already exists is opened in place, not copied into the package's
private folder).

`core/tests/store_manifest.rs` keeps the manifest honest: identity
values, the protocol name against `LAYER_LAUNCH_URL`, the executable
name against the app's package name, the three icon sizes.

## The Store workflow (ST3)

`.github/workflows/store-msix.yml` packages a **published** release for
the Store; it never builds. It runs after the `release` workflow
finishes green (`workflow_run`) or on dispatch with a tag (empty: the
latest release), on `windows-latest` — Server 2025, the Windows SDK on
the image, the job elevated. One job, `msix`:

- `gh release download` fetches the release's Windows `.exe` and its
  `.sha256`; `pack.ps1 -Install` verifies the checksum, stamps the
  version from the tag, packs, signs with a certificate it creates for
  the runner's user, and installs the package.
- `smoke.ps1` exercises the installed copy from the runner's desktop
  session: starts it by its AUMID, waits three seconds, and asserts
  the log written since says `packaged app (MSIX)` — the copy
  registered nothing — with the classic `HKCU` key as it was; starts
  it through `amphitheater://audio-layer/` and asserts
  `launch: started from the browser`; then removes it and asserts the
  registration is gone. The log is read from the byte offset it had
  before each start, so a machine with portable state (the real
  `%APPDATA%` log) and a clean one (the package's private copy) both
  work. A packaged daemon left over from an aborted run is stopped
  first: it would make the next start the quiet "port in use" exit.
- The `.msix` and `.cer` are uploaded as `msix-<tag>`, with the
  package's SHA-256 in the job summary. The upload to Partner Center
  is manual; the Store re-signs the package.

Both scripts and the workflow are ASCII-only: Windows PowerShell 5.1
— the job's shell, and the Appx cmdlets' own — reads a script without
a BOM as the machine's ANSI code page. `core/tests/store_manifest.rs`
holds them to that, and to the pinned actions.

To try a package on a Windows machine: `pack.ps1 -Install`, then
`smoke.ps1 -Name RhianMoraes.Amphitheater` from a desktop session (it
removes the package at the end; `-Keep` leaves it installed). Over
SSH the session has no shell to activate the app — run the smoke
through a scheduled task created with `/IT` instead.
