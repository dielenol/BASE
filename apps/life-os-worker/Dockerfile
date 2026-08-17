# Dokploy build context: repository root (/)
# Dockerfile path: apps/life-os-worker/Dockerfile

FROM node:24-bookworm-slim AS builder

RUN corepack enable && corepack prepare pnpm@10.32.1 --activate
WORKDIR /repo

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/db-schema/package.json ./packages/db-schema/
COPY packages/notification-core/package.json ./packages/notification-core/
COPY apps/life-os-worker/package.json ./apps/life-os-worker/

RUN pnpm install --frozen-lockfile --filter=@life-os/worker...

COPY .dockerignore ./
COPY packages/db-schema ./packages/db-schema
COPY packages/notification-core ./packages/notification-core
COPY apps/life-os-worker ./apps/life-os-worker

RUN pnpm --filter=@life-os/db-schema build \
 && pnpm --filter=@life-os/notification-core build \
 && pnpm --filter=@life-os/worker build \
 && node apps/life-os-worker/source-revision.mjs > apps/life-os-worker/dist/source-revision \
 && pnpm --config.inject-workspace-packages=true --filter=@life-os/worker deploy --prod /repo/deploy

FROM node:24-bookworm-slim AS runner

ENV NODE_ENV=production \
    TZ=Asia/Seoul \
    LIFE_OS_WORKER_MODE=shadow \
    LIFE_OS_WORKER_PORT=3002

RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates dumb-init \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /repo/apps/life-os-worker
COPY --from=builder --chown=node:node /repo/deploy ./
USER node

EXPOSE 3002

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.LIFE_OS_WORKER_PORT || 3002}/healthz`).then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"]

ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "dist/index.js"]
