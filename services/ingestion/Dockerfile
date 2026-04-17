FROM node:20-alpine AS base
RUN apk add --no-cache libc6-compat
RUN corepack enable && corepack prepare pnpm@10.12.1 --activate
WORKDIR /app

# Install dependencies
FROM base AS deps
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/tsconfig/package.json ./packages/tsconfig/
COPY services/ingestion/package.json ./services/ingestion/
RUN pnpm install --frozen-lockfile

# Build shared + service
FROM base AS builder
COPY --from=deps /app ./
COPY packages/shared ./packages/shared
COPY packages/tsconfig ./packages/tsconfig
COPY services/ingestion ./services/ingestion
COPY turbo.json ./
RUN pnpm --filter=@pgverse/shared build && pnpm --filter=@pgverse/ingestion build

# Run — production install so pnpm symlinks resolve correctly
FROM base AS runner
ENV NODE_ENV=production
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/tsconfig/package.json ./packages/tsconfig/
COPY services/ingestion/package.json ./services/ingestion/
RUN pnpm install --frozen-lockfile --prod
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/services/ingestion/dist ./services/ingestion/dist

EXPOSE 3001
CMD ["node", "services/ingestion/dist/server.js"]
