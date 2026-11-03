The Amphitheater Audio Layer (Task 12).

The layer/ workspace is subject to the repository's rules
(../AGENTS.md) — notably rule 5: it links vendored upstream Relay
engines (vendor/relay-engines/, UNLICENSED upstream), so binaries
from this tree inherit the same publication gate as the AppImage:
no public release until the upstream license conversation resolves.
Private builds and development are unaffected.

## Building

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
pending decision. The manifest carries the comctl32-v6 dependency
`dialogs.rs` documents as the prerequisite for ever restoring
TaskDialog. The icon source is `brand/icon-512.png` (the brand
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
  (KDE) on Linux; on Windows a classic dialog built from an
  in-memory template (MessageBoxW has no input flavor, TaskDialog
  needs a manifest — the AL4 lesson). No dialog tool available →
  log, nothing added.
- Logs: stdout plus the state dir's `layer.log` —
  `$XDG_DATA_HOME/amphitheater-audio-layer/` on Linux,
  `%APPDATA%\amphitheater-audio-layer\` on Windows ("Open logs…"
  opens it). The allowlist persists beside it as `allowlist.json`.
- Tray strings are EN-only v1 (plan ruling D11).

Installing the Linux build the way the AppImage installs:

    pnpm install:layer:linux

(builds with the real engine, then `install/install-linux.sh`:
~/.local/opt payload, ~/.local/bin link, menu entry + icon).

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
redistributable on the machine. Binaries inherit the rule-5
publication gate.
