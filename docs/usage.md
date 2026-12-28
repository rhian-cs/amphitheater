# Using rooms

The everyday guide to the web app: joining, sharing, watching. If you
run the server, start at [the Docker guide](/getting-started/docker);
for what happens under the hood, see
[how screen sharing works](/architecture/screensharing).

## Rooms, in one paragraph

A room is a URL. Anyone who has it can walk in and watch; being in a
room needs no account. Accounts exist so *someone* can create rooms
(and administer the server) — visitors join, share, and watch with
nothing but the link. Rooms are ephemeral: when the last person
leaves, the room is cleaned up a short while later. Nothing is stored,
nothing plays back later — and a dropped connection, or even a server
restart, doesn't end anything: the app gets you back in on its own.

## Getting into a room

**Joining** — paste into the join row on the home page. It accepts a
bare room id (`9f3c07d1a4b2e856`) or the full link someone sent you
(`https://your-host/r/9f3c07d1a4b2e856`). If you paste a link to a
*different* Amphitheater server, the app tells you so — rooms live on
the server that created them.

**Creating** — sign in, press **Create a room**, and you're placed in
it with a link to hand out (the room header has a copy button for the
full URL). Visitors see a hint instead: creating rooms is an account
thing.

## Who's who

Visitors get a friendly generated name — two words, like
`clever-ridge` — and can rename themselves any time with the pencil in
the top bar; the new name is announced live to everyone in the room.
Accounts carry their account name into every room automatically; no
pencil, no surprises.

The roster lives in the room header: everyone currently in the room,
with **(you)** next to your own entry.

## Sharing your screen

Hit **Start sharing** and a small dialog appears with two tabs:
**Share your screen**, where it opens, and **Share webcam**. On the
screen tab are the two choices that used to be easy to forget — make
them and hit **Start sharing**. Your browser then asks what to
capture — a whole screen, a window, or a browser tab.
Picking a **tab or screen with audio** is the whole trick to watch
parties: viewers hear exactly what the shared surface is playing. A
microphone is never part of the capture — of either kind.

The first choice is a **quality** preset — it sets what the capture
aims for and the upload it promises:

| The picker says | Aims for | Upload | Reach for it when |
| --------------- | -------- | ------ | ----------------- |
| 1440p · 60 fps (best quality) | 2560×1440 @ 60 | 8 Mbps | a big screen with motion, on a fat uplink |
| 1440p · 30 fps | 2560×1440 @ 30 | 5 Mbps | text and video on a 1440p screen |
| 1080p · 60 fps | 1920×1080 @ 60 | 4 Mbps | games and sports |
| 1080p · 30 fps (balanced) | 1920×1080 @ 30 | 2.5 Mbps | the default — right nearly always |
| 720p · 60 fps | 1280×720 @ 60 | 2 Mbps | motion on a thinner uplink |
| 720p · 30 fps (lowest bandwidth) | 1280×720 @ 30 | 1.2 Mbps | metered connections |

The second choice is which **apps** share their sound — it appears
when the [Audio Layer](/audio-layer) daemon is connected, and is
the layer's whole point; without it, audio comes from the browser's
own picker as ever (pick a tab or screen with sound).

The dialog comes up before every share — every stream, retries
included, where dropping a preset is the first thing to try — and
**Cancel** (or a click outside the dialog) closes it cleanly. To stop
one stream, use the **Stop sharing** button on its tile — or the stop
bar your browser shows; both do the same thing. The header's button
never stops anything: it reads **Start sharing** whether or not a
stream is live, and every start opens the dialog afresh.

Each of your streams appears as a dimmed tile labeled **Your Stream**
— with several, **Your Stream · 2** and so on. It's your local
preview (a mirror, not something you watch), dimmed so it doesn't
compete with the real audience view.

Several streams at once: share a screen and a window together, say —
up to five per person, webcam included. Every stream is its own tile
for everyone, with its own quality and app-audio picks, and stops
from its own tile. At the limit the header button reads **Stream limit
reached** until a Stop frees a slot. If a start fails while another
stream is live, the red line shows under the header and the button
reads **Try again** — the live stream is untouched.

## Sharing your webcam

The dialog's second tab, **Share webcam**, is for your face. Pick it
and the browser asks for the camera once — allow it for this site. A
live preview appears in the dialog, mirrored the way a bathroom
mirror is, and **Start sharing** unlocks once it's rolling.

Your camera is on exactly while that tab is showing. Stepping back
to **Share your screen**, hitting **Cancel** or Escape all switch
it off at once — the browser's camera light goes out with it — and
confirming hands the same stream to the room; nothing is asked twice.

It's video only, at 720p / 30 fps, from whichever camera your browser
picks by default (choose that in the browser's own settings, not
here). No microphone is ever asked for — the same rule as the screen:
the sound of what's shared, never a mic. For a watch party with a
face, share the screen with its sound and the webcam alongside: two
tiles, and your viewers get both.

Your camera shows on your side as a dimmed, mirrored tile labeled
**Your Camera** — with several, **Your Camera · 2** and so on.
Viewers see it the right way round, as a plain stream, with the same
**Stop sharing** on its tile as any other. If the browser declines
the camera or can't find one, the tab says so and offers **Try
again**; the room is untouched, and **Share your screen** is one
click back.

## Watching

Every live share gets a tile — several people can share at once and
each share is its own tile, arranged on the squarest grid that fits.
When nobody is sharing, the room says so, and anybody can start.

- **Tiles start with sound on.** If the browser refuses sound before
  you've interacted with the page (autoplay policy — a cold
  deep-link), the tile starts muted instead and one tap unmutes; the
  tap is the interaction the browser wanted. Each tile has its own
  volume. A stream without sound — a webcam always is — has no mute
  or volume at all; there is nothing to control.
- **Fullscreen** takes over the monitor properly.
- **Picture-in-picture** pops a share into a floating window, where
  the browser offers the feature.
- **Pin** promotes shares to the spotlight: pinned shares share the
  stage in equal-sized tiles while the other tiles wait in a strip
  with just the essentials — mute, pin, picture-in-picture. Pinning a
  lone share is allowed on purpose — it stays big when a second
  sharer joins. A sharer's two streams pin apart: pin one and its
  sibling waits in the strip. Pinning is private to you; everyone
  arranges their own stage.

## The room header

Two things worth knowing: the **room id** (the short code, if you ever
need to say it out loud) and **Copy room link** — the full URL, ready
to paste into a chat. The roster also lives in the header; the
quality and app-audio choices live in the share dialog.

## Chat

Beside the roster sits **Chat**. It opens a text panel — docked to
the right of the stage on a desktop, a sheet over most of the screen
on a phone — and stays open for as long as the tab does. On a
desktop, drag the panel's inner edge to widen or narrow it (or focus
that edge and use the arrow keys); it never takes more than 45% of
the window, so the stage keeps the majority. **Enter**
sends, **Shift+Enter** starts a new line, and a message is plain
text, up to 500 characters: no markup, no link previews, nothing a
viewer's browser could be talked into running. The button closes it,
so does Escape; on a phone the sheet also closes from its ✕ or a tap
outside it. While it's shut, a red badge counts what you missed —
and the button's own label carries the exact number for a screen
reader, where the badge caps at 99+.

Chat is ephemeral, the way rooms are. Nothing is stored: a reload
empties your copy, and someone who joins later never sees what was
said before — the room does not replay its history. Each open tab
keeps the last 10,000 messages and says so, once, if older ones have
been let go. The server relays messages and forgets them; its log
notes that a message went through (which room, which peer, how many
bytes), never what it said.

::: tip Not a backchannel
Everything you type goes to everyone in the room, including visitors
— there are no direct messages. If you wouldn't say it over the
room's microphone, this isn't the place either.
:::

## When things end

A dropped connection is an outage the app works, not a page it
surrenders: a banner with a countdown holds your seat for a minute
while it tries to get you back — and it usually does, without you
touching anything. Watching continues even across a server restart;
so does sharing — every live stream, right from the still-running
captures. If the outage
outlasts the minute, the room says so and offers to try again. Rooms
still end honestly — *this room is full*; *this room is gone* (it sat
empty long enough to be cleaned up) — and leaving is instant and
clean: close the tab and you're out.

::: tip Per-app audio
The [Audio Layer](/audio-layer) — a small tray daemon on the sharer's
machine — lets the browser share the game's sound but not your
notification chimes. Its page has the details.
:::
