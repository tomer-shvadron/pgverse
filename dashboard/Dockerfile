FROM node:20-alpine AS base
RUN apk add --no-cache libc6-compat
WORKDIR /app

FROM base AS deps
COPY package.json ./
COPY packages/tsconfig/package.json ./packages/tsconfig/
COPY dashboard/package.json ./dashboard/
RUN npm install --workspace=@pgverse/dashboard --include-workspace-root

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY packages/tsconfig ./packages/tsconfig
COPY dashboard ./dashboard
COPY package.json turbo.json ./
RUN npm run build --workspace=@pgverse/dashboard

FROM base AS runner
ENV NODE_ENV=production
COPY --from=builder /app/dashboard/.next/standalone ./
COPY --from=builder /app/dashboard/.next/static ./dashboard/.next/static
COPY --from=builder /app/dashboard/public ./dashboard/public 2>/dev/null || true

EXPOSE 3000
ENV PORT=3000
CMD ["node", "dashboard/server.js"]
