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
  skip the button never meet a permission prompt at all. And if no
  daemon is running at all, the dialog offers to start it — see
  [Starting it from the browser](#starting-it-from-the-browser). Room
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
removal), open logs, quit.

## Getting it

### Windows

**From the Microsoft Store** — the recommended route:
[Amphitheater Audio Layer](https://apps.microsoft.com/detail/9MV4G5J4T66W).
Install it like any app. Store packages are signed by Microsoft, so
Windows never shows the "unrecognized app" warning the bare `.exe`
gets, and the Store keeps it up to date. There is nothing to put
anywhere: the tray icon appears when it runs, and **Allowed sites →
Add site…** works exactly as described above. To remove it,
uninstall it from Settings → Apps — that takes its `amphitheater://`
registration with it (see below).

**The portable `.exe`** — the manual route, from [the project's
GitHub Releases](https://github.com/rhian-cs/amphitheater/releases):
`amphitheater-layer-<version>-x86_64-windows.exe`, with a checksum
beside it. It is not signed, so the first run shows Windows
SmartScreen's "unrecognized app" box — click **More info → Run
anyway**. (The warning is about reputation, which an independent
developer cannot buy for a bare `.exe`; the Store route above is the
way around it.) Keep the `.exe` somewhere permanent and run it from
there — one file, no installer, and the launch link below follows
wherever it last ran.

### Linux

A ready-made tar is on the releases page too, with a checksum. From
a source checkout, build and install:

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

## Starting it from the browser

You don't have to start the daemon by hand first. When nothing is
running, the share dialog and the Settings page offer **Open
Amphitheater Audio Layer**: click it, and the browser asks whether
to open the link (*Open Amphitheater Audio Layer?*) — choose *Open*,
and the daemon starts and the page connects within a second or two.
Chrome, Edge and Firefox can remember that choice for the site (the
"always allow" box; it shows on secure origins — `https://…` and
`localhost`), after which the click just works. The button never
appears on a phone or tablet: there is no daemon there to start.

What makes it work, plainly: the operating system needs to know that
the daemon opens `amphitheater://` links.

- **A Store install** declares that in its package: Windows registers
  the association when the app is installed and drops it when the app
  is uninstalled. Nothing is written to the registry, and there is
  nothing in `regedit` to undo.
- **The portable `.exe` and the Linux build** register themselves
  with the operating system for the `amphitheater://` address scheme —
  on every start, but writing only when the entry is missing or out
  of date.

Either way, the registration is an *association*, like a file type:
it tells the OS "this program opens `amphitheater://` links", nothing
more. The launch address carries no site and no instruction — the
daemon simply starts, or, if it is already running, quietly exits —
and it does **not** make the daemon start with your computer. Allowed
sites are still added by hand from the tray, exactly as before.

For the self-registered copies:

- Windows: `HKEY_CURRENT_USER\Software\Classes\amphitheater`
- Linux: `~/.local/share/applications/amphitheater-audio-layer.desktop`

Keep the program at one path. The registration follows the program
when you move it — run it once from the new place and the OS entry
is updated — so two copies on disk follow whichever ran last. It is
written for your user only (no administrator password).

If the browser's prompt never appears, or nothing connects after
it: the daemon hasn't been run on this computer yet (run it once
from where you keep it, then try again), or the browser was told
not to open this kind of link — check the site's settings in the
browser.

To undo it: quit the daemon and delete the entry above — the key
in `regedit` on Windows; the file on Linux, then
`update-desktop-database ~/.local/share/applications`. Quitting
alone leaves it in place — harmless, and the next start rewrites it.

**Coming from the portable `.exe`.** Install the Store copy and you
needn't run the `.exe` again. The Store copy picks up the allowlist
and log you already have — the sites you allowed stay allowed — and
from then on Windows hands `amphitheater://` links to it, whichever
copy was registered first. The `.exe`'s registration can stay where it
is; it is harmless, and it takes over again only if the Store copy is
uninstalled.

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
- What the daemon keeps on your computer, and what an Amphitheater
  server keeps about its users, is written down in plain words on the
  [Privacy](/privacy) page.
