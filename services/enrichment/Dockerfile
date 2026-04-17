FROM node:20-alpine AS base
RUN apk add --no-cache libc6-compat
WORKDIR /app

FROM base AS deps
COPY package.json ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/tsconfig/package.json ./packages/tsconfig/
COPY services/enrichment/package.json ./services/enrichment/
RUN npm install --workspace=@pgverse/enrichment --include-workspace-root

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY packages/shared ./packages/shared
COPY packages/tsconfig ./packages/tsconfig
COPY services/enrichment ./services/enrichment
COPY package.json turbo.json ./
RUN npm run build --workspace=@pgverse/shared && npm run build --workspace=@pgverse/enrichment

FROM base AS runner
ENV NODE_ENV=production
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=builder /app/services/enrichment/dist ./services/enrichment/dist
COPY --from=builder /app/services/enrichment/package.json ./services/enrichment/package.json
COPY --from=builder /app/package.json ./package.json

EXPOSE 3002
CMD ["node", "services/enrichment/dist/server.js"]
