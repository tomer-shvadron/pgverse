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
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/packages/shared/node_modules ./packages/shared/node_modules
COPY --from=deps /app/services/ingestion/node_modules ./services/ingestion/node_modules
COPY packages/shared ./packages/shared
COPY packages/tsconfig ./packages/tsconfig
COPY services/ingestion ./services/ingestion
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json ./
RUN pnpm --filter=@pgverse/shared build && pnpm --filter=@pgverse/ingestion build

# Run
FROM base AS runner
ENV NODE_ENV=production
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=builder /app/services/ingestion/dist ./services/ingestion/dist
COPY --from=builder /app/services/ingestion/node_modules ./services/ingestion/node_modules
COPY --from=builder /app/services/ingestion/package.json ./services/ingestion/package.json
COPY --from=builder /app/package.json ./package.json

EXPOSE 3001
CMD ["node", "services/ingestion/dist/server.js"]
