# Local development container. Sites production uses the Worker build, not this image.
FROM node:22-bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates libatomic1 \
    && rm -rf /var/lib/apt/lists/* \
    && npm install --global pnpm@11.25.0

WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY --chown=node:node public ./public
COPY --chown=node:node src ./src
COPY --chown=node:node scripts ./scripts
COPY --chown=node:node migrations ./migrations
COPY --chown=node:node drizzle ./drizzle
COPY --chown=node:node wrangler.jsonc tsconfig.json tsconfig.client.json ./
RUN mkdir -p .wrangler/state .wrangler/config .wrangler/logs \
    && chown -R node:node /app

USER node
ENV XDG_CONFIG_HOME=/app/.wrangler/config \
    WRANGLER_LOG_PATH=/app/.wrangler/logs \
    WRANGLER_SEND_METRICS=false
RUN pnpm build

EXPOSE 8787
HEALTHCHECK --interval=15s --timeout=5s --start-period=40s --retries=5 \
    CMD node -e "fetch('http://127.0.0.1:8787/api/state').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["sh", "scripts/container-start.sh"]
