# layer/vendor — the capture-engine submodule

`bnuuy-audio-capture/` is a git submodule of
<https://github.com/ventsin/bnuuy-audio-capture> — the per-app audio
capture engines the daemon links behind the `engine` cargo feature:
PipeWire on Linux, WASAPI process loopback on Windows. Published as
`@ventsin/audio-capture`; **MIT, Copyright (c) 2026 ventsin** (the
submodule's own `LICENSE`). It is the only third-party source in this
tree.

- **Pinned commit:** `d39b7e78da3d62d50b6667c9501fbb7a8bb8ca1f`
  (upstream `main`, 2026-12-27; the npm package's 0.1.0). Upstream has
  no tags — the SHA is the pin. `.gitmodules` records `branch = main`
  so a bump is a deliberate `--remote`, never a blind one.
- **What we compile:** `native/` — `engine.h`,
  `pipewire_engine.{h,cpp}`, `wasapi_engine.{h,cpp}` — and nothing
  else. The N-API `addon.cpp`, the `.node` prebuilds, the TypeScript
  and the examples are upstream's own business; the root tooling
  ignores this directory (`.oxlintrc.json`, `.prettierignore`), so
  lint and format never touch it.
- **Our side of the boundary:** `app/ffi/engine_ffi.{h,cpp}` — a plain
  C ABI over `bnuuy_audio::AudioEngine`, linked from Rust by
  `app/src/engine_ffi.rs` and compiled by `app/build.rs`. The engines
  are never edited here; a change to them is a bump, below.

## Fresh clones and worktrees

A submodule is a pointer, not a copy: `git clone` and `git worktree
add` leave this directory empty. Step one, always:

    git submodule update --init

Only `--features engine` needs it — `cargo build` and `cargo test`
run without it, and `build.rs` fails with this very command when it's
missing.

## Bumping the pin

Deliberately — review the upstream diff, never `git submodule update
--remote` blindly:

1. Inside the submodule, fetch and read what moved:
   `git -C layer/vendor/bnuuy-audio-capture fetch origin &&
   git -C layer/vendor/bnuuy-audio-capture log --oneline HEAD..origin/main`.
2. Read the diff of `native/` — it is the whole surface we compile. A
   renamed class, callback signature or namespace is a change to our
   shim too (`app/ffi/engine_ffi.cpp`).
3. Check the new commit out inside the submodule, `git add` the
   gitlink, and update the pinned SHA above in the same change.
4. Run the OSS1 gate set: `cargo fmt --check`; `cargo clippy
   --workspace --all-targets -- -D warnings`; `cargo test`; the native
   `cargo build --release -p amphitheater-layer-app --features engine`;
   the cargo-xwin Windows cross-build; then one live tap per platform
   (the capture checklist's per-app audio rows) before it ships.

## License

MIT — the submodule's `LICENSE` governs `native/`. The notice must
ride with every layer binary (MIT's condition): the release job is to
write `THIRD_PARTY_NOTICES.txt` from that LICENSE — never
hand-maintained — beside the Linux tar and the bare Windows exe
(planned, OSS3; not landed at the time of this pin).
