# Multi-stage production image for Rated
# Compatible with Hugging Face Spaces (uid 1000 / port 7860) and standard Docker / Oracle Cloud.
# Uses Debian bookworm-slim (glibc) so native bindings (@laihoe/demoparser2, @resvg/resvg-js, better-sqlite3) work cleanly.

FROM node:22-bookworm-slim AS builder

WORKDIR /app

# Native build toolchain for better-sqlite3 / node-gyp fallback
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    make \
    g++ \
    ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# ---------------------------------------------------------------------------
FROM node:22-bookworm-slim AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=7860
ENV BIND_HOST=0.0.0.0
ENV TRUST_PROXY=1

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    fonts-dejavu-core \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server.ts ./server.ts
COPY --from=builder /app/worker.ts ./worker.ts
COPY --from=builder /app/tsconfig.json ./tsconfig.json
COPY --from=builder /app/server ./server
COPY --from=builder /app/lib ./lib
COPY --from=builder /app/src/lib ./src/lib
COPY --from=builder /app/types ./types
COPY --from=builder /app/scripts ./scripts
COPY --from=builder /app/public ./public

# Ensure runtime writable directories exist and are owned by uid 1000 (node) for Hugging Face Spaces
RUN mkdir -p /app/.steam-bot-data /app/temp-demos \
  && chown -R node:node /app

USER node

EXPOSE 7860

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD curl -fsS "http://127.0.0.1:${PORT}/api/health" || exit 1

CMD ["npm", "run", "start"]
