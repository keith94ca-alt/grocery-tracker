# Grocery Tracker v2
FROM node:24-alpine AS builder
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --include=dev

COPY . .
# Type errors, lint errors and failing tests all stop the build.
RUN npx prisma generate \
 && npm run typecheck \
 && npm run lint \
 && npm test \
 && npx next build

FROM node:24-alpine AS runner
RUN apk add --no-cache openssl wget
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=7800 \
    HOSTNAME=0.0.0.0 \
    V2_DATABASE_URL=file:/data/grocery-v2.db

COPY --from=builder /app/package.json /app/package-lock.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/prisma ./prisma
COPY docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh

EXPOSE 7800
ENTRYPOINT ["/docker-entrypoint.sh"]
