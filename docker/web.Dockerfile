# Image du frontend (apps/web) : Next.js 14.
#
# Cibles :
#   dev     : utilisée par docker-compose.yml, apps/web et packages/ sont
#             montés par-dessus pour le rechargement à chaud ;
#   runner  : image de production (next start, utilisateur non root).
#
# Contexte de build : la racine du dépôt (monorepo pnpm, un seul lockfile ;
# dépendances internes @isseg/ui et @isseg/config).

ARG NODE_VERSION=22

# --- Base : Node + pnpm (version imposée par packageManager) ---
FROM node:${NODE_VERSION}-alpine AS base
RUN apk add --no-cache libc6-compat \
 && npm install -g pnpm@9.0.0
ENV CI=true NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

# --- Dépendances (couche « pnpm fetch » en cache tant que le lockfile ne
# change pas) ---
FROM base AS dev
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch
COPY . .
RUN pnpm install --frozen-lockfile --offline --filter "web..."
WORKDIR /app/apps/web
EXPOSE 3000
CMD ["pnpm", "run", "dev"]

# --- Build (production) ---
FROM dev AS builder
# NEXT_PUBLIC_* est figé dans le code client au moment du build : l'URL
# publique de l'API doit donc être passée ici (--build-arg), pas au runtime.
ARG NEXT_PUBLIC_API_URL=http://localhost:3001/api/v1
# Facultatif : origine de l'API relayée par le portail, avec
# NEXT_PUBLIC_API_URL=/api/v1 (voir apps/web/next.config.mjs). Figée au build.
ARG API_RELAIS_URL=
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL} API_RELAIS_URL=${API_RELAIS_URL}
RUN pnpm run build

# --- Runner (production) ---
FROM node:${NODE_VERSION}-alpine AS runner
RUN apk add --no-cache libc6-compat \
 && addgroup -S -g 1001 nodejs \
 && adduser -S -u 1001 -G nodejs nextjs
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/apps/web/node_modules ./apps/web/node_modules
COPY --from=builder /app/apps/web/package.json /app/apps/web/next.config.mjs ./apps/web/
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next ./apps/web/.next
WORKDIR /app/apps/web
USER nextjs
EXPOSE 3000
CMD ["node", "node_modules/next/dist/bin/next", "start"]
