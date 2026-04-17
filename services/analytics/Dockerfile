FROM node:20-alpine AS base
RUN apk add --no-cache libc6-compat
WORKDIR /app

FROM base AS deps
COPY package.json ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/tsconfig/package.json ./packages/tsconfig/
COPY services/analytics/package.json ./services/analytics/
RUN npm install --workspace=@pgverse/analytics --include-workspace-root

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY packages/shared ./packages/shared
COPY packages/tsconfig ./packages/tsconfig
COPY services/analytics ./services/analytics
COPY package.json turbo.json ./
RUN npm run build --workspace=@pgverse/shared && npm run build --workspace=@pgverse/analytics

FROM base AS runner
ENV NODE_ENV=production
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=builder /app/services/analytics/dist ./services/analytics/dist
COPY --from=builder /app/services/analytics/package.json ./services/analytics/package.json
COPY --from=builder /app/package.json ./package.json

EXPOSE 3005
CMD ["node", "services/analytics/dist/server.js"]
