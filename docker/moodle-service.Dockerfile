# Image du microservice de synchronisation Moodle (services/moodle-service),
# NestJS. À ne pas confondre avec l'application Moodle elle-même (image
# moodlehq/moodle-php-apache, service « moodle » de docker-compose.yml).
#
# Cibles :
#   dev     : utilisée par docker-compose.yml, src/ est monté par-dessus ;
#   runner  : image de production (code compilé, utilisateur non root).
#
# Contexte de build : la racine du dépôt (monorepo pnpm, un seul lockfile ;
# tsconfig.json étend packages/config/typescript/nest.json).

ARG NODE_VERSION=22

# --- Base : Node + pnpm (version imposée par packageManager) ---
FROM node:${NODE_VERSION}-alpine AS base
RUN apk add --no-cache libc6-compat \
 && npm install -g pnpm@9.0.0
ENV CI=true
WORKDIR /app

# --- Dépendances (couche « pnpm fetch » en cache tant que le lockfile ne
# change pas) ---
FROM base AS dev
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch
COPY . .
RUN pnpm install --frozen-lockfile --offline --filter "moodle-service..."
WORKDIR /app/services/moodle-service
EXPOSE 3003
CMD ["pnpm", "run", "dev"]

# --- Build (production) ---
FROM dev AS builder
RUN pnpm run build \
 && pnpm --filter moodle-service deploy --prod --prefer-offline /out

# --- Runner (production) ---
FROM node:${NODE_VERSION}-alpine AS runner
RUN apk add --no-cache libc6-compat \
 && addgroup -S -g 1001 nodejs \
 && adduser -S -u 1001 -G nodejs moodlesvc
ENV NODE_ENV=production
WORKDIR /app
# « pnpm deploy » : le seul microservice et ses dépendances de production.
# dist/ est copié à part : deploy suit le .gitignore.
COPY --from=builder /out/package.json ./package.json
COPY --from=builder /out/node_modules ./node_modules
COPY --from=builder /app/services/moodle-service/dist ./dist
USER moodlesvc
EXPOSE 3003
CMD ["node", "dist/main.js"]
