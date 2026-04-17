FROM node:20-alpine AS base
RUN apk add --no-cache libc6-compat
WORKDIR /app

# Install dependencies
FROM base AS deps
COPY package.json ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/tsconfig/package.json ./packages/tsconfig/
COPY services/ingestion/package.json ./services/ingestion/
RUN npm install --workspace=@pgverse/ingestion --include-workspace-root

# Build shared + service
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/packages/shared/node_modules ./packages/shared/node_modules 2>/dev/null || true
COPY --from=deps /app/services/ingestion/node_modules ./services/ingestion/node_modules 2>/dev/null || true
COPY packages/shared ./packages/shared
COPY packages/tsconfig ./packages/tsconfig
COPY services/ingestion ./services/ingestion
COPY package.json turbo.json ./
RUN npm run build --workspace=@pgverse/shared && npm run build --workspace=@pgverse/ingestion

# Run
FROM base AS runner
ENV NODE_ENV=production
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=builder /app/services/ingestion/dist ./services/ingestion/dist
COPY --from=builder /app/services/ingestion/package.json ./services/ingestion/package.json
COPY --from=builder /app/package.json ./package.json

EXPOSE 3001
CMD ["node", "services/ingestion/dist/server.js"]
