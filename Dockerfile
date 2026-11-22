
ARG NODE_VERSION=24
FROM node:${NODE_VERSION}-bookworm-slim AS node-base
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    NPM_CONFIG_UPDATE_NOTIFIER=false
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/* \
    && corepack enable

FROM node-base AS backend-deps
WORKDIR /app
COPY backend/package.json backend/pnpm-lock.yaml backend/pnpm-workspace.yaml ./
RUN --mount=type=cache,target=/root/.cache/pnpm pnpm install --frozen-lockfile

FROM backend-deps AS backend-dev
ENV NODE_ENV=development
COPY backend/prisma.config.ts backend/tsconfig.json ./
COPY backend/prisma ./prisma
EXPOSE 3000
CMD ["pnpm", "dev"]

FROM backend-deps AS backend-build
COPY backend/tsconfig.json backend/prisma.config.ts ./
COPY backend/prisma ./prisma
COPY backend/src ./src
RUN DATABASE_URL="postgresql://placeholder:placeholder@localhost:5432/placeholder" pnpm build

FROM node-base AS backend-prod-deps
WORKDIR /app
COPY backend/package.json backend/pnpm-lock.yaml backend/pnpm-workspace.yaml ./
RUN --mount=type=cache,target=/root/.cache/pnpm pnpm install --prod --frozen-lockfile

FROM backend-prod-deps AS backend-runtime
ENV NODE_ENV=production PORT=3000
WORKDIR /app
COPY --from=backend-build /app/dist ./dist
USER node
EXPOSE 3000
CMD ["node", "dist/server.js"]

FROM backend-deps AS backend-migrate
WORKDIR /app
COPY backend/prisma.config.ts ./
COPY backend/prisma ./prisma
CMD ["pnpm", "db:deploy"]

FROM node-base AS frontend-deps
WORKDIR /app
COPY frontend/package.json frontend/pnpm-lock.yaml frontend/pnpm-workspace.yaml ./
RUN --mount=type=cache,target=/root/.cache/pnpm pnpm install --frozen-lockfile

FROM frontend-deps AS frontend-dev
EXPOSE 5173
CMD ["pnpm", "dev", "--", "--host", "0.0.0.0"]

FROM frontend-deps AS frontend-build
COPY frontend/ ./
RUN pnpm build

FROM nginxinc/nginx-unprivileged:1.27-alpine AS frontend-runtime
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=frontend-build /app/dist /usr/share/nginx/html
EXPOSE 8080
