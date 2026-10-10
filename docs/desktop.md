# The desktop app (Linux)

The desktop app is the web app — the exact same interface — wrapped in
a native Linux shell, plus the powers a browser can't offer on this
platform: a system-integrated screen picker and **per-application
audio**. If you've used it in the browser you already know how to use
it; this page covers what's different.

## Getting it

The app ships as a self-contained **AppImage** — no installation, no
repository, one file:

```sh
chmod +x amphitheater-*.AppImage
./amphitheater-*.AppImage
```

If it won't launch, your distribution likely lacks FUSE for AppImages;
install it (most distros call the package `fuse2` or `libfuse2`) or run
with `--appimage-extract-and-run`.

Ready-made downloads live on [the project's GitHub
Releases](https://github.com/rhian-cs/amphitheater/releases) (while
the repository is private, sign in to download). Or build
the AppImage yourself from a source checkout:

```sh
cd amphitheater        # the repository root
pnpm install
pnpm dist:linux
# → desktop/release/amphitheater-<version>-x64.AppImage
```

(Node.js and pnpm required; the build compiles the web app and packs
the shell around it.)

## First run: pick your server

The desktop app has **no built-in server and no default home** — it's
a client for *your* Amphitheater instance. On first run it opens the
instance picker:

1. Paste the address where your server is hosted — the full URL, e.g.
   `https://amphi-yourname.duckdns.org`.
2. The app checks it: reachable *and* actually an Amphitheater
   instance, or an honest error (that address isn't reachable / that's
   a server, but not an Amphitheater).
3. Connect. The instance is remembered and becomes your home.

Every instance you add stays in the list (most recent first, the
current one marked), so one app can serve several servers — your
homelab and a friend's, say. If the chosen instance is unreachable at
launch, the app says so and offers the list — or continue anyway and
retry from inside.

Sign-in works per instance: accounts and sessions belong to the server
you're talking to, and your visitor name is remembered per instance
too. Switching instances lives in **Settings**.

## Sharing with native powers

Sharing works exactly as in the browser — same quality presets, same
one-share-per-person — but the shell replaces two browser limitations:

**The screen picker is the system's.** On Wayland, capturing your
screen must go through your desktop environment's portal — the shell
speaks it natively, so you get the proper system picker with your real
screen names, and it works where browser capture on Wayland is flaky
or absent.

**Audio can be per-application.** Instead of all-or-nothing screen
audio, the share controls grow an **App audio** section:

- **No audio** — video only.
- **All apps** — everything the machine is playing, *except the app's
  own playback* — so the stream you're watching doesn't echo back into
  your share.
- **Choose apps** — a live checklist of what's actually playing, by
  real application name: share the game, spare everyone your
  notification chimes and your music.

The list is live: apps appear when they start making sound, and
**Refresh** re-enumerates (a sound that started before the app saw it
shows up after a refresh or the next app event). The choice applies at
Share time, and carries into the next room.

## The rules that don't change

Screens only — the microphone rule holds in the shell exactly as in
the browser: a mic is never captured, never offered, never sent. And
under the hood it's the same SFU and the same protocol — a desktop
sharer and browser viewers interoperate freely; nobody in the room
needs to know which side you're on.
