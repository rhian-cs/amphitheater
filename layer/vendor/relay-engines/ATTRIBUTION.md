# ATTRIBUTION — vendored Relay capture engines

The C++ sources in this directory (minus `engine_ffi.h` / `engine_ffi.cpp`,
which are Amphitheater's) are copied verbatim from the **Relay** project
(`audio/native/` in the upstream repository). They are the same
PipeWire (Linux) and WASAPI process-loopback (Windows) capture engines
the Electron shell loads through the N-API prebuilds
(`desktop/vendor/relay-audio`).

- Upstream: Relay — private project of its author; **UNLICENSED**.
  Private use is fine; per repo rule 5 (AGENTS.md), nothing containing
  this code may be publicly released — packages, repos, installers —
  until licensing is resolved with the upstream author. Development
  and private builds are unaffected.
- Amphitheater additions: `engine_ffi.h` / `engine_ffi.cpp` — a plain
  C ABI over `relay_audio::AudioEngine` so the Rust daemon
  (`layer/`) links the engines without any Node runtime. Compiled by
  `layer/app/build.rs` behind the `engine` cargo feature.
- The engines only ever tap application *playback* streams. There is
  no microphone path in this code, and none is added around it
  (AGENTS.md rule 9).
