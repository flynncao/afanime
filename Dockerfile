FROM node:22-bookworm-slim AS dependencies
WORKDIR /app

ARG USE_CHINA_NPM_REGISTRY=0
RUN if [ "$USE_CHINA_NPM_REGISTRY" = 1 ]; then npm config set registry https://registry.npmmirror.com; fi \
    && npm install -g pnpm@10.15.1
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

# Keep production dependencies independent of source and test changes.
FROM dependencies AS production
RUN pnpm prune --prod

FROM dependencies AS build
COPY tsconfig.json tsup.config.ts ./
COPY src ./src
COPY test ./test
RUN pnpm test && pnpm build

FROM node:22-bookworm-slim AS app
LABEL org.opencontainers.image.authors="https://github.com/flynncao/afanime"
ENV NODE_ENV=production
ENV TZ=Asia/Shanghai
ENV AFANIME_READY_FILE=/tmp/afanime-ready
WORKDIR /app

RUN apt-get update && apt-get install -yq --no-install-recommends dumb-init \
    && rm -rf /var/lib/apt/lists/*
COPY --from=production /app/package.json ./
COPY --from=production /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist

HEALTHCHECK --interval=5s --timeout=2s --start-period=60s --retries=3 CMD test -f "$AFANIME_READY_FILE"
ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "dist/start.js"]
