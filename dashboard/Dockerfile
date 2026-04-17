FROM node:20-alpine AS base
RUN apk add --no-cache libc6-compat
RUN corepack enable && corepack prepare pnpm@10.12.1 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/tsconfig/package.json ./packages/tsconfig/
COPY dashboard/package.json ./dashboard/
RUN pnpm install --frozen-lockfile

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/dashboard/node_modules ./dashboard/node_modules
COPY packages/tsconfig ./packages/tsconfig
COPY dashboard ./dashboard
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json ./
RUN pnpm --filter=@pgverse/dashboard build

FROM base AS runner
ENV NODE_ENV=production
COPY --from=builder /app/dashboard/.next/standalone ./
COPY --from=builder /app/dashboard/.next/static ./dashboard/.next/static

EXPOSE 3000
ENV PORT=3000
CMD ["node", "dashboard/server.js"]
