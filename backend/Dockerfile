FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:22-alpine
# npm cache/logs go to /tmp so `npm run migrate` works on a read-only filesystem.
ENV NODE_ENV=production npm_config_cache=/tmp/.npm npm_config_update_notifier=false
WORKDIR /app
COPY package.json ./
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/migrations ./migrations
# Public CA of Supabase's pooler (not a secret); DATABASE_URL points at it with sslrootcert=certs/supabase-ca.crt
COPY certs ./certs
USER node
EXPOSE 3000
CMD ["node", "dist/server.js"]
