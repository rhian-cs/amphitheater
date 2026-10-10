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
