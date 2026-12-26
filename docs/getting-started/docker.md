# Run it with Docker

Amphitheater ships as a single public image —
`rhianmoraes/amphitheater` on Docker Hub — that serves everything:
the web app, the API, and the real-time media plane. No source
checkout, no build. The reference deployment is Docker behind a
TLS-terminating proxy ([Caddy](https://caddyserver.com)) on a Linux
host; any ACME-capable proxy works the same way.

What you'll end up with: one container, one proxy block, and a URL
your friends can open.

## Prerequisites

- **Docker** with the compose plugin
- **A TLS reverse proxy** on the same host (this guide assumes Caddy;
  nginx or anything that terminates TLS and passes WebSocket upgrades
  works too) — optional for a local test, required for visitors

## Try it in one command

On the machine itself, before any proxy or domain:

```sh
docker run -d --rm --name amphitheater --network host \
  -e BETTER_AUTH_SECRET="$(openssl rand -base64 32)" \
  rhianmoraes/amphitheater:latest
```

Open `http://127.0.0.1:3000` — the first login screen becomes the
setup screen (more on that below). Screen and camera capture require
a secure context, so sharing works from `localhost` now; anything
off-machine needs the HTTPS setup below.

Done tasting? `docker rm -f amphitheater` and nothing is left.

## Set up for real: the compose file

Save this as `docker-compose.yml` anywhere on the host:

```yaml
services:
  amphitheater:
    image: rhianmoraes/amphitheater:latest   # or pin a version: :0.1.0
    container_name: amphitheater
    restart: unless-stopped
    # Host networking, not bridge NAT: the real-time media plane
    # needs a real interface and its UDP port range. The HTTP
    # listener stays on loopback for the proxy (HOST below).
    network_mode: host
    environment:
      # HTTP stays on loopback; Caddy (next section) fronts it.
      HOST: 127.0.0.1
      PORT: "3000"
      # Signs login sessions — required. Generate with:
      #   openssl rand -base64 32
      BETTER_AUTH_SECRET: "<a random value>"
      # The public origin once TLS is up:
      BETTER_AUTH_URL: https://amphi.example.com
      # The "can anyone else see my screen" pair — see the table below.
      AMPHI_MEDIA_LISTEN_IPS: 0.0.0.0
      AMPHI_MEDIA_ANNOUNCED_IPS: "<your host's public address>"
      # Login rate limits count real clients behind the proxy:
      AMPHI_TRUSTED_PROXIES: "127.0.0.1, ::1"
    volumes:
      - amphitheater-data:/data

volumes:
  amphitheater-data:
```

Edit the three quoted values — the secret, your domain, and the
public address — then:

```sh
docker compose up -d
docker compose logs -f
```

::: tip Prefer secrets out of the file?
Move the environment values into a `.env` beside the compose file and
add `env_file: .env` to the service — compose loads it the same way.
:::

Everything logs — joins, shares, room lifecycle, ICE connections — so
the log stream is the first place to look when something's off.

### Every setting, in one table

| Variable                      | Required?                  | Default            | What it does |
| ----------------------------- | -------------------------- | ------------------ | ------------ |
| `BETTER_AUTH_SECRET`          | yes                        | —                  | Signs session cookies. Generate with `openssl rand -base64 32`. |
| `BETTER_AUTH_URL`             | recommended                | —                  | The public origin (as served by the proxy). Correct redirects and callbacks. |
| `AMPHI_MEDIA_ANNOUNCED_IPS`   | for remote viewers         | —                  | The address(es) browsers send media to — your host's public IPv4 or IPv6, or a comma pair `"<ipv4>, <ipv6>"` on dual-stack hosts. Without it, sharing only works from the machine itself. |
| `AMPHI_MEDIA_LISTEN_IPS`      | for remote viewers         | `127.0.0.1`        | The interface(s) the media plane binds. `0.0.0.0` when anyone off-machine will watch; `"0.0.0.0, ::"` pairs with a dual-stack announced pair. |
| `AMPHI_TRUSTED_PROXIES`       | behind a proxy             | —                  | The proxy's IPs (`127.0.0.1, ::1` for a same-host Caddy) so login rate limits count real clients instead of one shared bucket. |
| `AMPHI_ALLOWED_ORIGINS`       | no                         | —                  | Extra browser origins allowed to call the API, comma-separated. |
| `AMPHI_RTC_MIN_PORT`          | no                         | `40000`            | Lower end of the UDP port range used for media. ~2 ports per peer; the ~100-port default window is what cloud firewalls commonly allow. |
| `AMPHI_RTC_MAX_PORT`          | no                         | `40100`            | Upper end of the UDP media range. Widen both when your firewall allows more. |
| `AMPHI_DB_PATH`               | no                         | `/data/amphi.db`   | The **app database**: accounts and sessions. The image's default is on the data volume; leave it unless you mount elsewhere. |
| `AMPHI_METRICS_DB_PATH`       | no                         | `/data/metrics.db` | The **metrics database**: traffic history and whatever measurements join it later. Retention-pruned and safe to leave out of backups — losing it costs history, never accounts. |
| `AMPHI_METRICS_RETENTION_DAYS`| no                         | `14`               | How long metrics history is kept before pruning. |
| `LOG_LEVEL`                   | no                         | `info`             | `debug` for chatty logs, `warn`/`error` for quiet. |
| `HOST` / `PORT`               | set in the example         | `127.0.0.1` / `3000` | Where the HTTP listener binds (loopback, for the proxy). If 3000 is taken on your host, check with `ss -tlnp` and change it. |

::: tip
`AMPHI_MEDIA_ANNOUNCED_IPS` and `AMPHI_MEDIA_LISTEN_IPS` together are the
"can anyone else see my screen" pair: the first is the address
browsers dial, the second is the interface the server listens on. On a
typical host they're `your.public.ip` and `0.0.0.0`. IPv6-only hosts
are fully supported — use the host's public IPv6 address. On a
**dual-stack** host, give both variables a comma pair (v4 first, v6
second) and every viewer gets an ICE candidate for their family:
`AMPHI_MEDIA_LISTEN_IPS: "0.0.0.0, ::"` +
`AMPHI_MEDIA_ANNOUNCED_IPS: "203.0.113.10, 2001:db8::1"`. Mismatched
pairs refuse to boot with the fix in the message. Don't have
a domain? [A free DuckDNS name takes five minutes](/getting-started/duckdns).
:::

## First boot: create the admin

Open the site through your proxy (or `http://127.0.0.1:3000` on the
host itself, before TLS is wired up). With no accounts yet, the login
screen becomes the setup screen: **this first account administers the
server — every later account is created by it, so choose its username
and password well.** Registration closes once it exists; from then on
accounts are handed out by an admin.

## Terminate TLS with Caddy

Install Caddy on the host (outside Docker) — [the official
repos](https://caddyserver.com/docs/install) have packages for every
major distro. The whole `Caddyfile` for a single-site host is one
block; put yours at `/etc/caddy/Caddyfile`:

```text
amphi.example.com {
    reverse_proxy 127.0.0.1:3000
}
```

Then reload:

```sh
sudo systemctl reload caddy
```

That's the whole file — Caddy obtains and renews the certificate
automatically (make sure TCP 80 + 443 reach the host for the ACME
challenges) and passes WebSocket upgrades transparently. Real-time
media never crosses the proxy (next section).

## Open the firewall

Two directions, one rule each:

- **TCP 80 + 443** to the proxy (HTTPS, and the ACME challenges that
  keep the certificate fresh)
- **UDP 40000–40100** (or your widened range — must match
  `AMPHI_RTC_MIN_PORT`/`AMPHI_RTC_MAX_PORT`) **directly to the
  Amphitheater host** — this is the media plane. It must not pass
  through the proxy.

## Updating

```sh
docker compose pull
docker compose up -d
```

Accounts and sessions survive — they live on the `amphitheater-data`
volume. So do rooms (their identity and lifetime; since 0.2.0 the
database carries them too): a redeploy keeps the links alive, everyone
in a room reconnects automatically, and a running share picks back up
when the server returns. Media itself never persists — it can't — but
it rebuilds from the still-live captures.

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
**Sharing works only from the machine itself** — `AMPHI_MEDIA_ANNOUNCED_IPS`
is missing or wrong, or `AMPHI_MEDIA_LISTEN_IPS` is still loopback.
**Logs mention a shared rate-limit bucket** — `AMPHI_TRUSTED_PROXIES`
doesn't include the proxy's address.
:::

Ready for a real domain? [DuckDNS is the five-minute
version](/getting-started/duckdns).
