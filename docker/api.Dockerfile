# Image de l'API (apps/api) : NestJS + Prisma.
#
# Cibles :
#   dev     : utilisée par docker-compose.yml, le code (src/, prisma/) est monté
#             par-dessus pour le rechargement à chaud ;
#   runner  : image de production (code compilé, utilisateur non root).
#
# Contexte de build : la racine du dépôt (monorepo pnpm, un seul lockfile).

ARG NODE_VERSION=22

# --- Base : Node + pnpm (version imposée par packageManager) ---
FROM node:${NODE_VERSION}-alpine AS base
# openssl : requis par les moteurs Prisma sous Alpine.
RUN apk add --no-cache openssl libc6-compat \
 && npm install -g pnpm@9.0.0
ENV CI=true
WORKDIR /app

# --- Dépendances ---
# « pnpm fetch » ne lit que le lockfile : cette couche reste en cache tant que
# pnpm-lock.yaml ne change pas, même si le code change.
FROM base AS dev
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch
COPY . .
# « api... » : l'API et ses dépendances de workspace seulement.
RUN pnpm install --frozen-lockfile --offline --filter "api..." \
 && pnpm --filter api exec prisma generate
WORKDIR /app/apps/api
EXPOSE 3000
CMD ["pnpm", "run", "dev"]

# --- Build (production) ---
FROM dev AS builder
# « pnpm deploy » extrait l'API et ses seules dépendances. Dépendances de
# développement gardées : la CLI prisma sert à « prisma migrate deploy » en
# production. Le client Prisma est régénéré dans ce nouvel arbre.
RUN pnpm run build \
 && pnpm --filter api deploy --prefer-offline /out \
 && cd /out && pnpm exec prisma generate

# --- Runner (production) ---
FROM node:${NODE_VERSION}-alpine AS runner
RUN apk add --no-cache openssl libc6-compat \
 && addgroup -S -g 1001 nodejs \
 && adduser -S -u 1001 -G nodejs nestjs
ENV NODE_ENV=production
WORKDIR /app
# dist/ est copié à part : « pnpm deploy » suit le .gitignore.
COPY --from=builder /out/package.json ./package.json
COPY --from=builder /out/node_modules ./node_modules
COPY --from=builder /out/prisma ./prisma
COPY --from=builder /app/apps/api/dist ./dist
# Répertoire du pilote de stockage local (STORAGE_LOCAL_DIR=./storage par
# défaut) : à monter sur un volume sauvegardé en production.
RUN mkdir -p /app/storage && chown nestjs:nodejs /app/storage
USER nestjs
EXPOSE 3000
CMD ["node", "dist/main.js"]
