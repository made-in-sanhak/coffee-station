FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
COPY scripts/production-db.cjs scripts/production-db-with-secrets.cjs scripts/migrate-auth.cjs scripts/haengsin-seed.cjs scripts/start-with-secrets.cjs scripts/check-payment.cjs ./scripts/
COPY sql ./sql
EXPOSE 8080
# COFFEE_SECRETS_ID가 있으면 Secrets Manager의 비밀값을 채운 뒤 같은 프로세스에서 서버를 시작합니다.
CMD ["node", "scripts/start-with-secrets.cjs"]
