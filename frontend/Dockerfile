# Needs the named build context "nginxconf" = deploy/nginx (set in deploy/compose.yaml).
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Public by design (ends up in the bundle). Never pass secrets as build args.
ARG VITE_GOOGLE_MAPS_EMBED_KEY=""
RUN npm run build

FROM nginxinc/nginx-unprivileged:stable-alpine
COPY --from=nginxconf default.conf /etc/nginx/conf.d/default.conf
COPY --from=nginxconf security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html
