# Attribution — Relay

Modules in this directory derive from the upstream Relay project.
Per repo AGENTS.md rule 5 they live in their own module directory
with this attribution intact, and core code talks to them only
through the narrow interfaces their file headers document.

## `displayCapture.ts` (5c slice 1)

- Files of origin: `client/src/main/index.ts` (command-line switches,
  permission handlers, `setDisplayMediaRequestHandler`,
  `pickSourceWithMenu`) and `client/src/main/platform.ts` (Wayland
  detection).
- Adapted: ES-module TypeScript port, structural DI types so the
  module is unit-testable without booting Electron, our logging (an
  event that isn't logged didn't happen), and the
  `autoplay-policy=no-user-gesture-required` switch is NOT carried
  over — Electron's default already allows autoplay without a gesture,
  and our tiles start muted by design, so the switch stated nothing
  true.
- Loopback audio deliberately omitted (Windows-only system mix that
  would echo received playback back into the room — Relay's lesson).
  Screen audio on Linux comes from the per-app audio module (5c), not
  this path.

## `appAudio.ts` + vendored runtime (5c slice 2)

- Files of origin: the wrapper derives from the predecessor's
  `desktop/src/relay-app-audio.js` (selection semantics, own-stream
  tagging, the kind filter), which itself derives from the upstream
  Relay client's audio wrapper around `@relay/audio` (its
  `audio/src/index.ts` + `loader.ts`).
- Adapted: ES-module TypeScript, structural `AudioCaptureLike` DI so
  tests fake the addon without loading it, lazy addon loading (a
  missing prebuilt degrades to "no app audio", never a dead shell),
  and our observability logging.
- Ours, not upstream's: the PID→`/proc/<pid>/comm` naming and
  per-process grouping (stream names are app self-reports — "WebRTC…"
  is Chromium's naming, not the app's), unknown-pid fallback grouping
  by self-reported name, sorted stable group order.
- Vendored runtime: `desktop/vendor/relay-audio/` is a runtime-only
  copy of upstream `@relay/audio` (dist + linux-x64 prebuild; the
  win32 prebuild is dropped for v1 — Windows uses native Chromium
  screen audio instead). The package carries no install scripts.
- Vendored worklet: `client/public/app-audio-worklet.js` is the
  upstream webapp's `appAudioWorklet.js`, body byte-identical, only
  the vendor header rewritten (no URLs/names beyond Relay). It
  drains PCM frames per app, rate-converts each source to the
  AudioContext rate, and mixes into the output — the per-source
  buffering design is upstream's hard-won fix for multi-source
  starvation.

## License status

The upstream repository carried no LICENSE file at the time of
copying; derived with the upstream author's knowledge for personal
homelab use. **Public release of anything in this directory is gated
on the upstream license conversation** (see the human queue in
`.scratch/TASKS.md`). If Relay gains a license later, record it
here.

## Hard limits honored

No microphone path exists in these modules or anywhere in this
project — the only audio ever carried is app/system audio tapped from
playback streams (the desktop analog of tab audio).
