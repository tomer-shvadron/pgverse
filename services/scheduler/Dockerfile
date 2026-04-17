FROM node:20-alpine AS base
RUN apk add --no-cache libc6-compat
WORKDIR /app

FROM base AS deps
COPY package.json ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/tsconfig/package.json ./packages/tsconfig/
COPY services/scheduler/package.json ./services/scheduler/
RUN npm install --workspace=@pgverse/scheduler --include-workspace-root

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY packages/shared ./packages/shared
COPY packages/tsconfig ./packages/tsconfig
COPY services/scheduler ./services/scheduler
COPY package.json turbo.json ./
RUN npm run build --workspace=@pgverse/shared && npm run build --workspace=@pgverse/scheduler

FROM base AS runner
ENV NODE_ENV=production
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=builder /app/services/scheduler/dist ./services/scheduler/dist
COPY --from=builder /app/services/scheduler/package.json ./services/scheduler/package.json
COPY --from=builder /app/package.json ./package.json

EXPOSE 3004
CMD ["node", "services/scheduler/dist/server.js"]
