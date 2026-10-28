# Dokploy repository-root build context; standalone service, separate from notification worker.
FROM node:24-bookworm-slim AS builder
RUN corepack enable && corepack prepare pnpm@10.32.1 --activate
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/life-os-agent-worker/package.json ./apps/life-os-agent-worker/
RUN pnpm install --frozen-lockfile --filter=@life-os/agent-worker...
COPY apps/life-os-agent-worker ./apps/life-os-agent-worker
RUN pnpm --filter=@life-os/agent-worker build \
 && pnpm --config.inject-workspace-packages=true --filter=@life-os/agent-worker deploy --prod /repo/deploy

FROM node:24-bookworm-slim AS runner
ARG SOURCE_COMMIT=unknown
ENV NODE_ENV=production TZ=Asia/Seoul LIFE_OS_AGENT_WORKER_PORT=3003 LIFE_OS_AGENT_SOURCE_REVISION=$SOURCE_COMMIT
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates dumb-init \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=builder --chown=node:node /repo/deploy ./
USER node
EXPOSE 3003
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.LIFE_OS_AGENT_WORKER_PORT||3003)+'/healthz').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"]
ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "dist/index.js"]
