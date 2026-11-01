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
