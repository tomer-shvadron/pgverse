FROM node:20-alpine AS base
RUN apk add --no-cache libc6-compat
RUN corepack enable && corepack prepare pnpm@10.12.1 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/tsconfig/package.json ./packages/tsconfig/
COPY services/scheduler/package.json ./services/scheduler/
RUN pnpm install --frozen-lockfile

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/packages/shared/node_modules ./packages/shared/node_modules
COPY --from=deps /app/services/scheduler/node_modules ./services/scheduler/node_modules
COPY packages/shared ./packages/shared
COPY packages/tsconfig ./packages/tsconfig
COPY services/scheduler ./services/scheduler
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json ./
RUN pnpm --filter=@pgverse/shared build && pnpm --filter=@pgverse/scheduler build

FROM base AS runner
ENV NODE_ENV=production
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=builder /app/services/scheduler/dist ./services/scheduler/dist
COPY --from=builder /app/services/scheduler/node_modules ./services/scheduler/node_modules
COPY --from=builder /app/services/scheduler/package.json ./services/scheduler/package.json
COPY --from=builder /app/package.json ./package.json

EXPOSE 3004
CMD ["node", "services/scheduler/dist/server.js"]
