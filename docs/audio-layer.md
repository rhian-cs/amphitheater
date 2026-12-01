# The Audio Layer

The Audio Layer is a small tray daemon that gives the **browser** the
one power it doesn't have on its own: capturing the audio of
*individual applications* — one app's sound in a share, without the
rest of the desktop. It is Amphitheater's only per-app audio path
(there was once an Electron shell with its own — retired), and it
never touches the microphone (screen audio only, same rule as
everywhere in Amphitheater).

It talks only to pages you allow, on one loopback port, and only
while a share is active.

## How it works

```
┌────────────┐  WebSocket (loopback, port 58823)  ┌──────────────┐
│  browser    │ ◄──────────────────────────────► │  the daemon   │
│  (a room)   │   PCM frames, app list, refusals  │  (tray icon)  │
└────────────┘                                    └──────┬───────┘
                                                  PipeWire / WASAPI
                                                  per-app taps
```

- The share dialog connects the layer. Once local network access
  is allowed, opening it connects silently — no button, no prompt;
  the app-audio checklist is just there. Before that, its
  **Connect to the Desktop Audio Layer** button makes the
  connection: the page probes `http://127.0.0.1:58823/health`, and
  the browser's local-network-access prompt (if it shows one) is
  answered on that click — the dialog tells you to accept it while
  it waits, and explains what to do if it was declined. People who
  skip the button never meet a permission prompt at all. Room
  visits never touch the daemon — its one client slot belongs to
  the tab that shares.
- **Sites are added by hand, never prompted.** A site not yet on
  the daemon's allowlist is refused with a clear message — the
  share dialog says so and points here. Open the tray menu:
  **Allowed sites → Add site…**, paste the site's full address
  (the URL from the browser's address bar; the daemon keeps just
  the origin), and it's remembered — revocable from the same menu.
- Once allowed, the share dialog's *App audio* section lists which
  apps are playing sound; pick some, and only they are shared.
- Several streams can share at once, each with its own picks. An app
  one of your live streams already taps is greyed out in the next
  stream's dialog (*In another stream*) — the same sound never rides
  two tiles — and the daemon keeps the union of every open tap
  selected, so one stream starting or stopping its taps never touches
  another's.
- Audio flows **only while a share is active**. No session, no taps.

The tray shows the brand icon at all times; its menu's status line
says what's happening — *sharing: Firefox → your-site, for 3 min* —
and carries the gate: allowed sites (Add site… plus per-site
removal), start-with-system, open logs, quit.

## Getting it

Ready-made binaries live on [the project's GitHub
Releases](https://github.com/rhian-cs/amphitheater/releases) (while
the repository is private, sign in to download): a Linux tar and a
Windows zip, each with checksums.

From a source checkout, build and install on Linux:

```sh
cd layer
cargo build --release -p amphitheater-layer-app --features engine
```

or install it the managed way from the repository root:

```sh
pnpm install:layer:linux
```

Build requirements are one package: `pipewire-devel` (Fedora) /
`libpipewire-0.3-dev` (Debian). Building for Windows from Linux is
documented in `layer/README.md`.

## Compatibility

One version number governs the wire: the **protocol version**,
carried by the WebSocket subprotocol and the welcome message. If the
daemon and a page ever disagree, the daemon says which number it
speaks and the page tells you which side to update — "the Audio
Layer is too old" or "reload this page". Nothing breaks silently.
The version talk is gated like everything else: it answers sites
you've allowed — a site you haven't added is refused whatever
number it offers.

## Privacy notes

- The daemon **refuses** origins you haven't allowed — and never
  prompts from the network: an unknown site is told "not allowed"
  and you add it by hand, from the tray, or not at all.
- The tray's status line makes an active capture visible at a
  glance, with the site it flows to.
- Stopping your last share (or quitting the daemon) stops all taps
  immediately — stopping one stream releases only its own. There is
  no background capture.
- A tab that stops reading — frozen, crashed, or hostile — can't
  hold capture or queue unbounded audio on your machine: its
  session is reaped within seconds and the connection closed.
- The daemon's own streams never appear in the app list, and the
  microphone is never offered, by design.
