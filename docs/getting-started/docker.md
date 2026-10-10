# Run it with Docker

Amphitheater ships as a single image that serves everything — the web
app, the API, and the real-time media plane. The reference deployment
is Docker behind a TLS-terminating proxy ([Caddy](https://caddyserver.com))
on a Linux host; any ACME-capable proxy works the same way.

What you'll end up with: one container, one proxy block, and a URL your
friends can open.

## Prerequisites

- **Docker** with the compose plugin
- **A TLS reverse proxy** on the same host (this guide assumes Caddy;
  nginx or anything that terminates TLS and passes WebSocket upgrades
  works too)
- **A domain** pointed at the host — optional to start, required for
  visitors. Don't have one? [A free DuckDNS name takes five
  minutes](/getting-started/duckdns).

## Get the code

```sh
git clone https://github.com/<your-username>/amphitheater.git
cd amphitheater
```

## Configure

Copy the example environment and fill it in — the compose file loads
`.env`:

```sh
cp .env.example .env
```

The two values you must not skip:

```sh
# signs login sessions; the server refuses to boot in production without one
openssl rand -base64 32        # paste the output as the value

BETTER_AUTH_SECRET=<that output>
BETTER_AUTH_URL=https://amphi.example.duckdns.org
```

Every setting, in one table:

| Variable                      | Required?                  | Default            | What it does |
| ----------------------------- | -------------------------- | ------------------ | ------------ |
| `BETTER_AUTH_SECRET`          | yes                        | —                  | Signs session cookies. Generate with `openssl rand -base64 32`. |
| `BETTER_AUTH_URL`             | recommended                | —                  | The public origin (as served by the proxy). Correct redirects and callbacks. |
| `AMPHI_MEDIA_ANNOUNCED_IP`    | for remote viewers         | —                  | The address viewers' browsers are told to send media to — your host's public IPv4 or IPv6 address. Without it, sharing only works from the machine itself. |
| `AMPHI_MEDIA_LISTEN_IP`       | for remote viewers         | `127.0.0.1`        | The interface the media plane binds. Set `0.0.0.0` when anyone off-machine will watch. |
| `AMPHI_TRUSTED_PROXIES`       | behind a proxy             | —                  | The proxy's IPs (`127.0.0.1, ::1` for a same-host Caddy) so login rate limits count real clients instead of one shared bucket. |
| `AMPHI_ALLOWED_ORIGINS`       | no                         | —                  | Extra browser origins allowed to call the API, comma-separated. |
| `AMPHI_RTC_MIN_PORT`          | no                         | `40000`            | Lower end of the UDP port range used for media. Narrow it if you want fewer open ports. |
| `AMPHI_RTC_MAX_PORT`          | no                         | `49999`            | Upper end of the UDP media range. |
| `AMPHI_DB_PATH`               | no                         | `/data/amphi.db`   | The **app database**: accounts and sessions. The image's default is on the data volume; leave it unless you mount elsewhere. |
| `AMPHI_METRICS_DB_PATH`       | no                         | `/data/metrics.db` | The **metrics database**: traffic history and whatever measurements join it later. Retention-pruned and safe to leave out of backups — losing it costs history, never accounts. |
| `AMPHI_METRICS_RETENTION_DAYS`| no                         | `14`              | How long metrics history is kept before pruning. |
| `LOG_LEVEL`                   | no                         | `info`             | `debug` for chatty logs, `warn`/`error` for quiet. |
| `HOST` / `PORT`               | set by compose             | `127.0.0.1` / `3000` | Where the HTTP listener binds (loopback, for the proxy). If 3000 is taken on your host, check with `ss -tlnp` and change it in `compose.yaml`'s `environment` block. |

::: tip
`AMPHI_MEDIA_ANNOUNCED_IP` and `AMPHI_MEDIA_LISTEN_IP` together are the
"can anyone else see my screen" pair: the first is the address
browsers dial, the second is the interface the server listens on. On a
typical host they're `your.public.ip` and `0.0.0.0`. IPv6-only hosts
are fully supported — use the host's public IPv6 address.
:::

## Launch

```sh
docker compose up -d --build
```

The first build takes a few minutes — the real-time media engine is
compiled from source in the builder stage. The finished runtime image
is slim (`node:24-slim`, no compiler toolchain) and runs as a non-root
user. Follow along:

```sh
docker compose logs -f
```

Everything logs — joins, shares, room lifecycle, ICE connections — so
the log stream is the first place to look when something's off.

## First boot: create the admin

Open the site through your proxy (or `http://127.0.0.1:3000` on the
host itself, before TLS is wired up). With no accounts yet, the login
screen becomes the setup screen: **this first account administers the
server — every later account is created by it, so choose its username
and password well.** Registration closes once it exists; from then on
accounts are handed out by an admin.

## Terminate TLS with Caddy

On the host (outside Docker), give the site its name:

```text
amphi.example.duckdns.org {
    reverse_proxy 127.0.0.1:3000
}
```

That's the whole block — Caddy obtains and renews the certificate
automatically and passes WebSocket upgrades transparently. Real-time
media never crosses the proxy (next section).

## Open the firewall

Two directions, one rule each:

- **TCP 80 + 443** to the proxy (HTTPS, and the ACME challenges that
  keep the certificate fresh)
- **UDP 40000–49999** (or your narrowed range) **directly to the
  Amphitheater host** — this is the media plane. It must not pass
  through the proxy.

## Updating

```sh
git pull
docker compose up -d --build
```

Accounts and sessions survive — they live on the `amphitheater-data`
volume. Rooms and running shares do not (rooms are in-memory by
design); viewers just rejoin.

## Where the data lives

Everything persistent is one SQLite file: `amphi.db` inside the
`amphitheater-data` named volume (mounted at `/data`). To back up,
copy that file while the container is stopped. Prefer a bind mount?
Swap the volume for a host path — on SELinux hosts (Fedora, RHEL)
append `:Z` to the bind so the container can write it.

## Is it healthy?

```sh
curl http://127.0.0.1:3000/api/health
docker compose ps        # should show (healthy)
```

::: tip Troubleshooting quick hits
**Sharing works only from the machine itself** — `AMPHI_MEDIA_ANNOUNCED_IP`
is missing or wrong, or `AMPHI_MEDIA_LISTEN_IP` is still loopback.
**Logs mention a shared rate-limit bucket** — `AMPHI_TRUSTED_PROXIES`
doesn't include the proxy's address.
:::

Ready for a real domain? [DuckDNS is the five-minute
version](/getting-started/duckdns).
