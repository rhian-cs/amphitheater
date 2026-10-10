# Administration

For the person running the server. Amphitheater needs almost no
administering — accounts in, accounts out, and a live view of what's
happening. This page is the whole job.

## The first account creates itself

On a fresh install the login screen is a one-time **setup screen**:
the first account you create *is* the administrator — every later
account is created by it, so choose its username and password well.
(The [Docker guide](/getting-started/docker#first-boot-create-the-admin)
walks through the moment.)

From then on registration is **closed**: there is no sign-up form, for
visitors or anyone else. The front door for accounts is you.

## Creating accounts

In the **Admin** pane (the navbar link appears for administrators),
create an account by username — 3–30 characters of letters, numbers,
dots, or underscores.

The result is a **hand-off card**: the username and a generated
12-character one-time password. The password is generated on the
server, shown **exactly once**, and stored only as a hash — copy it
before closing the card. Hand it to the person however you hand over
secrets; if it's lost, the account has no recoverable password, so the
practical reset is to delete the account and create it again.

Whoever signs in with it owns the account from then on, under whatever
name you typed.

## The pane: rooms and accounts, live

Two tables, refreshing every five seconds (writes land instantly, the
refresh is catch-up):

- **Rooms** — every live room: its id, when it was created, how many
  peers are in it, and when it will be cleaned up after going empty.
  It's oversight, not control: there's no kick or close button, because
  rooms manage themselves — when the last peer leaves, the room is
  reaped a short while later.
- **Accounts** — every account: username, role, creation date, and the
  row's actions menu.

## The server card

Above the tables sits a small **server card**: a live picture of the
machine your amphitheater runs on, refreshed with everything else.

- **Uptime** — how long the server process has been up.
- **Memory**, in bytes, one bar per thing that can eat RAM:
  - **Node** — the server process itself. Its bar is scaled against
    the process's own all-time peak (the peak figure under the
    value), because against total RAM a Node process would be an
    invisible sliver — the movement worth watching is drift toward
    that peak.
  - **mediasoup** — the media worker, the process that actually moves
    the streams. It starts lazily on the first share after boot; until
    then the card says so plainly and its rows sit empty. Its memory
    is the number to watch during long viewing sessions.
  - **Container** — present only under Docker: current usage against
    the container's memory limit, with “no limit” in the label when
    none is set. This is the one bar that can actually predict an
    out-of-memory kill, so on a constrained host it's the one to
    watch.

  A host line beneath the bars gives the machine's own used/free
  totals for context.
- **CPU** — node and mediasoup separately, each a percentage of one
  core over the last refresh window. The very first reading after a
  server restart has no previous sample to measure against and shows
  a dash; the next refresh five seconds later is a real number.

Nothing here is a setting — the card is a read-only picture, and every
value is labeled with what it's measured against (a peak, a container
limit, one core), so the bars never need decoding.

## Network history

Below the server card, the **network card** answers the question that
comes up days after the fact: *your provider emails you about heavy
traffic — was it the amphitheater doing its job, or something else on
the box?* The server keeps a record of every room's traffic (fourteen
days by default — `AMPHI_METRICS_RETENTION_DAYS` to change it) in the
**metrics database**, a separate file (`metrics.db`) from the app
database that holds accounts — so it's easy to leave out of backups:
losing it costs history, never accounts.

- **The graph** shows traffic over the last hour, day, week, or all
  kept history — switchable at the top right. **Out** (amber) is what the server sent
to viewers — the side provider alerts are usually about, and the side
that grows with every extra watcher. **In** (neutral) is what sharers
sent up. Hover the graph to read any moment: rates at that time and
how many people were watching.
- **Rooms in this window** lists every room that ran, newest traffic
first, live ones marked — when each started and ended, how long it
ran, how much it moved in each direction, and the most people it
held. A room that ran but moved nothing still shows up, which is how
you prove the app *wasn't* the one moving bytes.

Sampling is every ten seconds — a share's first tick and a crash's
exact end moment both land inside that margin.

## Roles, deletes, and the guardrails

Accounts are either **users** or **administrators**. Administrators see
the Admin pane and can create accounts, change roles, and delete
accounts — which is everything administration is, so hand the role out
sparingly.

Every role change and every delete sits behind a confirmation that
names the account before anything fires. Deleting is permanent — no
undo — and takes the account's sessions with it.

The one thing the server refuses to let you do: demote or delete the
**last administrator**. However many admins you make, the final one is
stuck until you promote someone else first — a server you can lock
yourself out of would be a server you'd have to redeploy to fix.

## Keeping it alive

Day to day there's nothing to do. When you want to see what the server
sees, `docker compose logs -f` — joins, shares, and room lifecycle all
log, so the stream answers most questions. Updating and backups are in
the [Docker guide](/getting-started/docker#updating); health is
`/api/health` and the container's built-in healthcheck.
