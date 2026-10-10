# A free domain (DuckDNS)

::: tip This is a suggestion, not a requirement
Any domain and any ACME-capable proxy work identically — this page just
describes the cheapest path from "works on localhost" to "my friends
can reach it", because it's the one the reference deployment itself
uses. Skip it if you already own a name.
:::

Visitors need two things from your host: a **stable name** to dial and
a **valid certificate** so the browser is happy. [DuckDNS](https://www.duckdns.org)
gives you a free `yourname.duckdns.org` subdomain with dynamic-DNS
updates, and Caddy turns that name into a certificate automatically —
no purchases, no DNS-provider wrangling.

## Claim the subdomain

1. Sign in at [duckdns.org](https://www.duckdns.org) (GitHub, Google,
   or Reddit identity — used only for login).
2. Create a subdomain, e.g. `amphi-yourname`.
3. Point it at your host's public address:
   - **IPv4 host:** the A record (the dashboard fills in whatever
     address it sees you coming from — usually already correct).
   - **IPv6-only host:** the AAAA record with the host's public IPv6
     address. IPv6-only deployments are a fully supported case here.

If your address never changes, you're done — skip to
[Caddy](#point-caddy-at-it).

## Keep it current (dynamic addresses)

Home lines change addresses. DuckDNS's update API keeps the record
fresh — a cron job every five minutes is plenty:

```text
*/5 * * * * curl -s "https://www.duckdns.org/update?domains=amphi-yourname&token=<your-token>&ip="
```

The token is on the DuckDNS dashboard; it's a secret, so root-owned
crontab is the right home. Leave `ip=` empty to auto-detect IPv4; on an
IPv6-only line, pin the AAAA with `&ipv6=<address>` instead. (Prefer a
container? The community `linuxserver/duckdns` image wraps the same
API.)

## Point Caddy at it

The same two-line block as before, now with your real name:

```text
amphi-yourname.duckdns.org {
    reverse_proxy 127.0.0.1:3000
}
```

Caddy fetches and renews the certificate from scratch — a plain
`duckdns.org` subdomain needs no DNS plugin. Make sure TCP 80 and 443
reach the host for the challenge and the site.

## Tell Amphitheater its name

Three values in the compose file's `environment` block, then
recreate the container:

```yaml
      BETTER_AUTH_URL: https://amphi-yourname.duckdns.org
      AMPHI_MEDIA_ANNOUNCED_IPS: <the public address the name resolves to>
      AMPHI_TRUSTED_PROXIES: "127.0.0.1, ::1"
```

```sh
docker compose up -d
```

And the standing reminder from the [Docker guide](/getting-started/docker):
the media plane needs **UDP 40000–40100 open directly to the host**
(that's the default range — widen it only if you also widened
`AMPHI_RTC_MAX_PORT`) —
on the same public address the name points to. That traffic is viewers'
video and audio; it never goes near Caddy.

That's it — hand out `https://amphi-yourname.duckdns.org`, make a room,
share.
