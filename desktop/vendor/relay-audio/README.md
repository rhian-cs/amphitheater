# @relay/audio

Selective **application-audio capture** for the Relay desktop client — tap a specific
app's audio non-invasively ("share this window's sound", "all sound except Relay").
Native C++ N-API addon: **PipeWire** (Linux) and **WASAPI process loopback** (Windows).

## API

```ts
import { AudioCapture } from "@relay/audio";

const cap = new AudioCapture();
cap.on("sources", (srcs) => console.log(srcs));      // app audio appears/leaves
cap.on("data", (f) => /* f.samples: Float32Array, interleaved */);  // f.channels, f.sampleRate
cap.on("error", (e) => console.error(e));
cap.start();
cap.setSelected([src.id]);   // tap source(s) by id (node-id on Linux, PID on Windows)
// …
cap.setSelected([]);         // un-tap
cap.stop();
```

`id` is a string: PipeWire node global id on Linux, the Windows PID on Windows.

## Building & prebuilts

The addon is **N-API (ABI-stable)**, so one binary per `(platform, arch)` works across
every Node and Electron version. Prebuilts ship committed under `prebuilds/<plat>-<arch>/`;
the runtime loader (`src/loader.ts`) prefers the prebuilt and falls back to a cmake-js
source build when none is present.

**Linux (dev machine):**
```bash
cd audio && npm install && npm run build      # compiles native + TS (source-build path)
npm run prebuild                               # → prebuilds/linux-x64/relay_audio.node
```

**Windows (run on the Windows box — WASAPI can't be cross-built from Linux):**
```powershell
cd audio ; npm install ; npm run build
npm run prebuild                               # → prebuilds/win32-x64/relay_audio.node
```
Copy the produced `prebuilds/win32-x64/relay_audio.node` back into the repo and commit it.

Consumers then `import { AudioCapture } from "@relay/audio"` with **no toolchain** — the
prebuilt for their platform loads directly.

## Examples

`examples/headless.ts` taps the first source and records ~4 s to a float WAV;
`examples/tui.ts` is the interactive blessed picker. Both run via tsx:
```bash
npm run example   # or: npm run tui
```

## Layout

- `native/` — `engine.h` (platform-neutral base), `pipewire_engine.*`, `wasapi_engine.*`,
  `addon.cpp` (N-API, `#ifdef _WIN32` selects the backend), `CMakeLists.txt`.
- `src/` — `index.ts` (typed `AudioCapture` wrapper), `loader.ts` (prebuilt/source-build resolver).
- `prebuilds/` — committed per-platform binaries.
- `examples/` — headless + TUI demos.
