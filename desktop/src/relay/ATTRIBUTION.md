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

## `appAudio.ts` + vendored runtime (5c slices 2–3, planned)

- Will wrap the upstream `@relay/audio` native addon (PipeWire on Linux)
  for selective per-app audio capture, plus Amphitheater's own
  PID→`/proc/<pid>/comm` naming/grouping layer (lives here, not
  upstream). The addon runtime will be vendored under
  `desktop/vendor/relay-audio/` (runtime-only copy, linux-x64 prebuild).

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
