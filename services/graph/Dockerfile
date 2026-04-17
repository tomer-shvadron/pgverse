FROM node:20-alpine AS base
RUN apk add --no-cache libc6-compat
RUN corepack enable && corepack prepare pnpm@10.12.1 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/tsconfig/package.json ./packages/tsconfig/
COPY services/graph/package.json ./services/graph/
RUN pnpm install --frozen-lockfile

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/packages/shared/node_modules ./packages/shared/node_modules
COPY --from=deps /app/services/graph/node_modules ./services/graph/node_modules
COPY packages/shared ./packages/shared
COPY packages/tsconfig ./packages/tsconfig
COPY services/graph ./services/graph
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json ./
RUN pnpm --filter=@pgverse/shared build && pnpm --filter=@pgverse/graph build

FROM base AS runner
ENV NODE_ENV=production
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=builder /app/services/graph/dist ./services/graph/dist
COPY --from=builder /app/services/graph/node_modules ./services/graph/node_modules
COPY --from=builder /app/services/graph/package.json ./services/graph/package.json
COPY --from=builder /app/package.json ./package.json

EXPOSE 3003
CMD ["node", "services/graph/dist/server.js"]
