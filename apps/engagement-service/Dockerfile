# Independent Dockerfile for engagement-service
FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json* nest-cli.json tsconfig.json tsconfig.build.json ./
COPY libs ./libs
COPY apps/engagement-service ./apps/engagement-service
RUN npm ci && npx prisma generate --schema=libs/postgresql/prisma/schema.prisma && npx nest build engagement-service

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json* ./
COPY libs/postgresql/prisma ./libs/postgresql/prisma
RUN npm ci --omit=dev && npx prisma generate --schema=libs/postgresql/prisma/schema.prisma
COPY --from=builder /app/dist ./dist
RUN addgroup -S shopixo && adduser -S shopixo -G shopixo
USER shopixo
EXPOSE 3010
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 CMD wget -qO- http://127.0.0.1:3010/health || exit 1
CMD ["node", "dist/apps/engagement-service/main.js"]
