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
COPY --from=deps /app ./
COPY packages/shared ./packages/shared
COPY packages/tsconfig ./packages/tsconfig
COPY services/graph ./services/graph
COPY turbo.json ./
RUN pnpm --filter=@pgverse/shared build && pnpm --filter=@pgverse/graph build

FROM base AS runner
ENV NODE_ENV=production
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/tsconfig/package.json ./packages/tsconfig/
COPY services/graph/package.json ./services/graph/
RUN pnpm install --frozen-lockfile --prod
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/services/graph/dist ./services/graph/dist

EXPOSE 3003
CMD ["node", "services/graph/dist/server.js"]
