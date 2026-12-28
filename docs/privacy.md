# Privacy

Last updated: 2026-12-28.

Amphitheater is self-hosted screen sharing: the server is software you
run on a machine you control, the Audio Layer is a small app on your
own desktop, and neither one talks to the people who wrote them. This
page says exactly what each piece reads, keeps, and sends — and what
you can do about it.

## The short version

- **No telemetry, no analytics, no crash reports, no ads, no
  third-party services.** No part of Amphitheater contacts its
  developers, and nothing is loaded from anyone else's servers.
- **The Audio Layer app** keeps two small files in your own account's
  AppData folder — the list of sites you allowed, and a text log. It
  reads the sound your apps play only while a share is active, and
  hands it to the browser tab you allowed.
- **The server** keeps what its operator's users give it: usernames,
  password hashes, sign-in sessions, room bookkeeping, and two weeks
  of traffic counts — all in two SQLite files on the operator's own
  disk. Screen and sound are relayed, never written down.
- **These documentation pages** are hosted on GitHub Pages.

## The Audio Layer app (Windows)

### What it reads

The sound your applications are playing — and only while a browser
tab you have allowed is sharing, and only for the apps you tick in
the share dialog. It never touches the microphone, your files, or
your screen; that stays with the browser's own share prompt.

### What it stores on your computer

Everything lives in `%APPDATA%\amphitheater-audio-layer\` (installed
from the Microsoft Store, the app sees a private copy of that folder):

- `allowlist.json` — the addresses of the Amphitheater servers you
  said the app may talk to. Nothing is added without a prompt from
  the app asking you.
- `layer.log` — a plain text log: the version, the sites you allowed
  or revoked, when it started and how it was launched, and error
  messages. No sound, no passwords.

The portable `.exe` also writes one registry key,
`HKCU\Software\Classes\amphitheater`, so that browsers can open
`amphitheater://` links with it. The Store copy declares that in its
package instead and writes nothing there.

### What it sends, and to whom

The app itself makes **no outbound connections**. It listens on one
loopback port (`127.0.0.1:58823`), answers only pages from the sites
on your allowlist, and hands the audio to the tab. From there it is
the tab's ordinary screen-share audio: it goes to the Amphitheater
server that tab is open on — yours, or a friend's — which relays it
to the room in memory and never writes it down. As with any call, the
person running that server could record what reaches it; the stock
software does not.

### Erasing it

The tray menu's site list removes any site, or all of them. Deleting
the folder above removes the log and the list. Uninstalling the app
removes it; the folder is the only thing it leaves behind (the Store
copy takes its private folder with it).

## The Amphitheater server

If you only run the Audio Layer against someone else's server, that
person is the one holding your data — ask them. If you run a server,
this is what it holds, in `/data/amphi.db` and `/data/metrics.db`
inside its data volume, and nowhere else:

- **Accounts.** A username and a password, stored as a scrypt hash.
  The account record has an email field, but it holds a made-up
  placeholder (`name@users.amphi.internal`) — no email address is
  ever asked for, stored, or sent.
- **Sessions.** Signing in sets one HTTP-only cookie
  (`better-auth.session_token`) that lasts seven days and is renewed
  when used; signing out, or seven idle days, ends it. The matching
  row in the database holds the IP address and browser
  identification of the sign-in, and the expiry time.
- **Rooms.** A room's id, when it was created, and how long it may
  stay empty. Who is in a room is **not** stored — people rejoin and
  re-announce after a restart.
- **Network history.** For the last 14 days: per room, the bytes in
  and out and the number of viewers, sampled every tick, and when
  each room started and ended. Counts, never names.
- **Logs.** The server writes to its standard output like any web
  server: each request's method, path, status, and the IP address it
  came from, plus an administrator's actions with the username they
  concern. Your TLS proxy in front keeps its own access log.
- **Screen and sound.** Never stored. The media server relays them
  in memory and drops them when the room empties.

Nothing in the browser client leaves the browser except what a room
needs: your display name and settings sit in that browser's local
storage until you join.

## What you control

- **On your desktop:** which sites the app may talk to (Add site,
  and the tray menu to revoke), and the whole folder, which is yours
  to delete.
- **On a server:** administrators create, delete, and change the
  role of accounts from the Admin pane; deleting an account is
  permanent and takes its sessions with it. There is no self-service
  account deletion — ask the server's administrator. Signing out ends
  a session; leaving a room removes you from it; room history ages
  out after 14 days. Backups are the operator's, along with the data
  volume.
- **In the browser:** the browser's own prompts decide what a tab may
  capture, and its site settings clear the client's local storage.

## These documentation pages

They are static pages served by GitHub Pages, with a search that runs
entirely in your browser. GitHub logs requests to any site it hosts,
under GitHub's own privacy policy; Amphitheater sees none of it.

## The Microsoft Store

Installing from the Store is between you and Microsoft, under the
Store's own terms and privacy policy. The developer sees only the
aggregated install counts Microsoft shows every publisher — nothing
that identifies a person or a device.

## Changes and contact

When a feature changes what is kept or sent, this page changes with
it, and the date at the top moves. Questions about it: open an issue
at `github.com/rhian-cs/amphitheater`.
