# Task 8a: the server image. One image serves API + SPA + ws + RTC —
# static serving is the deploy-time-unity property, so there is
# nothing else to deploy. Multi-stage: the builder compiles the
# workspace (pnpm via corepack, pinned by packageManager), the
# runtime ships only the server's production deployment + the built
# client. Layout note: routes/static.ts resolves the SPA at
# ../../../client/dist relative to server/dist/routes — /app/server +
# /app/client/dist preserves that with zero code changes.

# (build) Pinned, not floating: the tag is the security floor — the
# 2026-10-21 Node security release (Brotli RCE + TLS bypasses) is
# 24.22.1; bump deliberately on future security releases.
FROM node:24.22.1-slim AS build
WORKDIR /app
# mediasoup compiles its worker at install: python+pip drive meson,
# gcc/g++/make build it. Builder-only weight — the runtime image
# ships just the finished worker binary.
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 python3-pip build-essential \
  && rm -rf /var/lib/apt/lists/*
# pnpm at the version pinned by the root packageManager field.
RUN corepack enable
# Manifests first: this layer is the install cache — sources change
# far more often than dependencies do. Filtered to the server +
# client dependency closures; e2e is not in this image, but its
# manifest stays — pnpm validates the whole workspace.
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.json tsconfig.base.json ./
COPY client/package.json client/
COPY server/package.json server/
COPY shared/package.json shared/
COPY e2e/package.json e2e/
RUN pnpm install --frozen-lockfile \
  --filter "@amphi/server..." --filter "@amphi/client..."
# Sources (node_modules and prior builds are excluded by .dockerignore).
COPY shared shared
COPY client client
COPY server server
RUN pnpm --filter @amphi/shared build \
  && pnpm --filter @amphi/client build \
  && pnpm --filter @amphi/server build
# Self-contained production deployment: the server package with its
# prod node_modules (workspace deps packed in, mediasoup's built
# worker included).
RUN pnpm --filter @amphi/server --prod deploy /out

# (runtime) Same pin as the build stage — see above.
FROM node:24.22.1-slim
WORKDIR /app/server
COPY --from=build /out ./
COPY --from=build /app/client/dist /app/client/dist
# health.ts reports the workspace root's version (the same version the
# client's About page shows) — keep the manifest where it resolves it.
COPY --from=build /app/package.json /app/package.json
# Runtime knobs (override freely): HOST/PORT for the HTTP listener
# (loopback + host networking is the homelab pattern — see CONTEXT),
# the app db (AMPHI_DB_PATH) and the metrics db
# (AMPHI_METRICS_DB_PATH) on the volume, AMPHI_MEDIA_* + AMPHI_RTC_*
# for the RTC plane, AMPHI_ALLOWED_ORIGINS + BETTER_AUTH_SECRET via
# .env.
ENV NODE_ENV=production \
  HOST=127.0.0.1 \
  PORT=3000 \
  AMPHI_DB_PATH=/data/amphi.db \
  AMPHI_METRICS_DB_PATH=/data/metrics.db
RUN mkdir /data && chown node:node /data
USER node
# Documentation of the contract; publishing is compose's call (the
# UDP range is huge — the IPv6-only deployment runs host networking
# instead of mapping ten thousand ports).
EXPOSE 3000
VOLUME /data
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT ?? 3000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["node", "dist/index.js"]
