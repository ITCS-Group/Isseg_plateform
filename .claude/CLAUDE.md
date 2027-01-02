# CLAUDE.md

Ce fichier fournit des repères à Claude Code (claude.ai/code) pour travailler sur le code de ce dépôt.

> **Règles opposables — à lire avant tout chantier** : `docs/REGLES_IMPLEMENTATION.md`
> traduit le *Diagnostic institutionnel* v1.0 (14/12/2026) en règles
> d'implémentation : priorités P0/P1/P2, points de contrôle à préserver,
> gouvernance des données, sécurité, règles par domaine et liste de contrôle de
> PR. En cas de conflit avec un fichier `.claude/agent-*.md`, il prévaut. Le PDF
> du diagnostic est **confidentiel** : il reste en local dans `docs/` (ignoré par
> git) et ne doit jamais être committé, ce dépôt étant public.
>
> **Sources d'instructions faisant foi** : ce fichier, `docs/REGLES_IMPLEMENTATION.md`
> et `.claude/agent-*.md`. Le dossier local non versionné `..claudecode/`
> (instructions d'août 2026) est **obsolète** : rôles, chemins et workflows
> contredits par le code et le diagnostic — ne pas s'y fier.

## Aperçu du projet

Plateforme intégrée de gestion et d'administration pour l'**Institut Supérieur des Sciences de l'Éducation de Guinée (ISSEG)** à Conakry. La plateforme couvre l'inscription des étudiants, la pédagogie, les notes, les diplômes, l'intégration LMS/Moodle, la bibliothèque, la finance/RH, et l'administration système.

### Modules principaux
- **Scolarité** : Inscription (intégration Parcoursup), gestion documentaire, abandons/reprises, traitement des diplômes
- **Pédagogie** : Workflow de validation des notes (chaîne de validation à 5 étapes), gestion des cours, intégration LMS
- **Bibliothèque** : Gestion du catalogue, emprunts (avec vérification de régularité), numérisation des thèses/mémoires
- **Départements** : cinq départements (entretien Groupe 3, chefs de département,
  05/08/2026) — PCL Langue et Communication ; PCL Sciences fondamentales et des
  APES ; PCL Sciences humaines et sociales / IES ; Formation, Éducation et
  Administration de l'Éducation ; PEN/CRMF/IEE/FEP. L'arborescence filières /
  sections sous chaque département reste à valider avec l'ISSEG. L'ancienne liste
  « 4 départements (Sciences de l'Éducation, Didactique, Sciences du Langage,
  Sciences Sociales) » n'était appuyée par aucune source et ne doit plus être
  reprise ; les filières SEDU, DID, SDL et SSOC créées par le seed
  (`apps/api/prisma/seed.ts`) en reprennent les noms : ce sont des données de
  test, pas le référentiel réel.
- **Innovation Numérique** : Publications universitaires (ISBN attribué par le service des Éditions universitaires), centre d'innovation pédagogique, support informatique
- **Finance/RH** : Engagements de dépense, liquidations et mandats, ordres de recettes et subventions, marchés publics, gestion du personnel (hors frais d'inscription et de réinscription, payés exclusivement sur parcoursupguinee.org — voir « Intégration Parcoursup »)

## Architecture monorepo (pnpm + Turborepo)

Ce dépôt est un monorepo géré avec `pnpm workspaces` et orchestré par `turbo`.

### Structure des workspaces

- **`apps/api`** : API REST principale (NestJS 10, ORM Prisma, authentification JWT/RBAC)
  - Point d'entrée : `src/main.ts`
  - Authentification avec rotation des refresh tokens et gestion sécurisée des cookies
  - Swagger UI disponible sur `/api/docs` (hors production uniquement)
  - Préfixe API global : `/api/v1`
  - Modules : `auth`, `identity` (utilisateurs/rôles/permissions), `common` (guards/filtres/décorateurs)

- **`apps/web`** : Application web frontend (Next.js 14, App Router, TailwindCSS)
  - Portail unique pour tous les rôles utilisateurs

- **`apps/worker`** : Traitement asynchrone de tâches (BullMQ/Redis)
  - Génération PDF/Excel, passerelle SMS/Email

- **`services/moodle-service`** : Microservice de synchronisation avec le LMS Moodle
  - Intégration bidirectionnelle avec Moodle

- **`packages/shared`** : Code partagé (Types, DTOs)
- **`packages/ui`** : Composants React partagés
- **`packages/config`** : Configurations communes

## Système de design & guidelines UI

Les tokens de design vivent dans `apps/web/tailwind.config.ts` (`theme.extend.colors`) et sont utilisés
directement comme classes utilitaires Tailwind — les clés de couleur **sont** les noms des tokens, pas de
préfixe `isseg-` :

| Token | Hex | Classes Tailwind |
|---|---|---|
| `navy` | `#0B2559` | `bg-navy`, `text-navy`, `border-navy` |
| `gold` | `#F2A910` | `bg-gold`, `text-gold` |
| `page` | `#F7FAFD` | `bg-page` (fond de page) |
| `status.green` | `#639922` | `bg-status-green`, `text-status-green` (validé) |
| `status.orange` | `#BA7517` | `bg-status-orange`, `text-status-orange` (en attente) |
| `status.red` | `#E24B4A` | `bg-status-red`, `text-status-red` (en retard / erreur) |
| `status.neutral` | `#5F5E5A` | `bg-status-neutral`, `text-status-neutral` |

- **Police** : Inter, servie depuis le dépôt (`apps/web/src/app/fonts/`) via `next/font/local`
  dans `apps/web/src/app/layout.tsx` — pas de `next/font/google` (le build échouait dès que Google
  Fonts répondait mal), ni de `<link>`/`@import` externe (évite le rendu bloquant et la dépendance à
  un CDN tiers).
- **Composants partagés** (header, sidebar, logo…) vivent dans `packages/ui` (package `@isseg/ui`),
  importés par `apps/web` via `transpilePackages` dans `next.config.mjs` — jamais dupliqués entre
  écrans.
- **Origine** : ces tokens reprennent exactement ceux de la maquette de référence Figma Make
  "Portail de gestion académique". Ce fichier est désormais la **source de vérité** pour le code —
  en cas de divergence future avec Figma, ce fichier fait foi, pas l'inverse.

## Commandes de développement

### Lancer le projet

```bash
# Démarrer tous les services en mode développement
pnpm dev

# Démarrer un workspace spécifique
pnpm --filter api dev        # Backend API uniquement
pnpm --filter web dev        # Frontend uniquement
pnpm --filter worker dev     # Worker uniquement
```

### Gestion de la base de données (Prisma)

```bash
# Appliquer les migrations
DATABASE_URL="postgresql://abdoul:azerty@localhost:5432/isseg?schema=public" pnpm --filter api prisma migrate dev

# Régénérer le client Prisma après une modification du schéma
DATABASE_URL="postgresql://abdoul:azerty@localhost:5432/isseg?schema=public" pnpm --filter api prisma generate

# Ouvrir Prisma Studio (interface graphique DB)
DATABASE_URL="postgresql://abdoul:azerty@localhost:5432/isseg?schema=public" pnpm --filter api prisma studio

# Peupler la base avec un utilisateur admin initial
DATABASE_URL="postgresql://abdoul:azerty@localhost:5432/isseg?schema=public" ADMIN_EMAIL="admin@isseg.local" ADMIN_PASSWORD="Admin123!Secure" pnpm --filter api seed
```

**Important** : la connexion à la base de données nécessite la variable d'environnement `DATABASE_URL`. Les identifiants par défaut sont `abdoul:azerty@localhost:5432/isseg`.

**Rôles seedés & comptes de test** (`apps/api/prisma/seed.ts`, idempotent, sûr à relancer) :

- `ADMIN`, porté par le compte `ADMIN_EMAIL` ;
- rôles avec permissions minimales (`TEST_ROLES`) : `SCOLARITE`, `ENSEIGNANT`,
  `CHEF_DEPARTEMENT`, `DGA_ETUDES`, `BIBLIOTHECAIRE`, `RESPONSABLE_NUMERISATION`,
  `RESPONSABLE_BIBLIOTHEQUE`, `ETUDIANT`, `RESPONSABLE_IT`, `TECHNICIEN` ;
- rôles sans permission en base (`AUTH_ONLY_ROLES`) : `RH`, `DIRECTEUR_GENERAL`,
  `DIRECTEUR_INNOVATION` et `RESPONSABLE_PUBLICATIONS`, dont les routes sont
  protégées par rôle ; `SUPER_ADMIN`, `COMPTABLE` et `PARENT`, qu'aucune route
  n'autorise ;
- rôles issus des entretiens (`ROLES_ENTRETIENS`, chantier B-01), sans permission
  en base, dont les routes sont protégées par rôle : `CHEF_SECTION`,
  `SECRETAIRE_DEPARTEMENT`, `SECRETARIAT_CENTRAL`, `DAF`, `CONTROLEUR_FINANCIER`,
  `AGENT_COMPTABLE`, `RESPONSABLE_MARCHES`, `CHARGE_TRAVAUX`, `DGA_RECHERCHE`.

Un compte de test par rôle (hors `ADMIN`) : `{role}@{SEED_TEST_EMAIL_DOMAIN}` (défaut
`isseg.local`, ex. `scolarite@isseg.local`), plus des données de démonstration pédagogie :
trois étudiants `etudiant.demo1` à `etudiant.demo3` (rôle `ETUDIANT`, classe `SEDU-L3-A`)
et une structure de démonstration — département `DEMO-DEP`, section `DEMO-SEC` (filière
`SEDU`), avec `chef_section` chef de la section, `chef_departement` directeur du département
et `secretaire_departement` rattaché, pour exercer les périmètres (B-03) et les étapes
locales des circuits (C-04). Création seulement : un rattachement fait ensuite à la main
n'est pas écrasé.
Les filières `SEDU`, `DID`, `SDL`, `SSOC` et la structure `DEMO-*` sont des **données de
test**. Variables
facultatives (détail dans `.env.example`) :

- `SEED_COMPTES_TEST=false` : aucun compte de test ni donnée de démonstration ;
- `SEED_TEST_PASSWORD` : mot de passe partagé des comptes de test. ⚠️ Sans valeur, c'est
  le mot de passe **public** `ChangeMe123!` (il figure dans ce dépôt public) : à faire
  tourner avant tout usage réel, jamais sur un environnement exposé. Avec
  `NODE_ENV=production`, la variable est **obligatoire** et cette valeur par défaut est
  refusée (sauf `SEED_COMPTES_TEST=false`) ;
- `SEED_TX_TIMEOUT_MS` (défaut 180000) et `SEED_TX_MAX_WAIT_MS` (défaut 30000) : délais
  appliqués à chaque transaction du seed, à augmenter sur une base distante lente ;
- `SEED_REFERENTIEL_ANAQ=true` : crée les 14 programmes habilités par l'ANAQ
  (notification de 2022) comme filières, codes **provisoires** `ANAQ-L01`…`L08` et
  `ANAQ-M01`…`M06`, sans département.

Sur une base distante derrière un pooler (ex. Supabase), ajouter `connection_limit=1`
aux paramètres de `DATABASE_URL` avant de lancer le seed.

### Build & qualité

```bash
# Builder tous les workspaces
pnpm build

# Linter tout le code
pnpm lint
```

### Intégration et livraison continues (GitHub Actions)

Trois workflows dans `.github/workflows/` :

- **`ci.yml`** — sur chaque PR vers `main` et chaque commit de `main` :
  lint de tous les workspaces, `prisma validate`, typage de l'API, build,
  tests unitaires (api, worker, moodle-service), tests d'intégration de l'API
  sur un PostgreSQL 16 jetable (`isseg_test`, migrations appliquées par
  `migrate deploy`) et contrôle qu'aucune migration ne manque
  (`prisma migrate diff --exit-code` entre la base migrée et le schéma). Aucun
  secret. Une PR doit être verte avant fusion.
- **`images.yml`** — images de production (cible `runner` des Dockerfiles de
  `docker/`) : construites à chaque PR sans publication ; publiées sur GHCR
  (`ghcr.io/<organisation>/isseg-{api,web,worker,moodle-service}`) pour chaque
  commit de `main` une fois la CI verte (étiquettes `main`, `sha-<commit>`) et
  pour chaque étiquette `vX.Y.Z` (`X.Y.Z`, `X.Y`, `latest`). L'URL publique de
  l'API, figée dans l'image web, vient de la variable de dépôt
  `NEXT_PUBLIC_API_URL`.
- **`migrations.yml`** — **manuel uniquement** (Actions → Run workflow) :
  `prisma migrate status` puis, si demandé, `prisma migrate deploy` sur la base
  de l'environnement GitHub choisi (`staging` ou `production`, secret
  `DATABASE_URL_MIGRATION` : pooler Supabase en mode session, port 5432, schéma
  `isseg`). Jamais `migrate dev` ni `migrate reset`. Relecteurs obligatoires à
  configurer sur l'environnement `production`.

**Déploiement d'essai sur Render** (gratuit, base Supabase) : `isseg-api`,
`isseg-portail` et `isseg-worker` se déploient seuls à chaque commit de `main`,
une fois tous les contrôles GitHub verts. Les migrations restent manuelles : en
production, l'API **refuse de démarrer** si une migration livrée avec le code
manque dans la base, et Render garde la version précédente. Il faut alors
appliquer les migrations, puis relancer « Manual Deploy » sur `isseg-api`.

L'hébergement de production définitif n'est pas arrêté (décision D-01).

### Environnement Docker

Prérequis : un `.env` à la racine (copie de `.env.example`, ignoré par git) ;
`POSTGRES_PASSWORD` y est obligatoire. `docker-compose.yml` ne contient aucun
secret : il lit ce `.env` et le transmet aux conteneurs api, worker et
moodle-service.

```bash
# Démarrer l'infrastructure (PostgreSQL + Redis)
docker compose up -d postgres redis

# Démarrer la plateforme (postgres, redis, mailpit, api, web, worker). L'API
# applique les migrations (migrate deploy) sur la base du conteneur au
# démarrage ; tous les e-mails (worker et Moodle) partent vers Mailpit, lisibles
# sur http://localhost:8025
docker compose up -d

# Profils facultatifs
docker compose --profile moodle up -d       # Moodle (LMS) + cron, http://localhost:8090
docker compose --profile moodle-sync up -d  # idem + microservice moodle-service

# Voir les logs
docker compose logs -f api
```

Installation de Moodle (code source, base Supabase dédiée, jeton) :
`services/moodle-service/SETUP.md`. Les Dockerfiles de `docker/` ont deux
cibles : `dev` (compose, code monté) et `runner` (production).

## Workflow Git

- **Toujours créer une nouvelle branche dédiée avant de commencer un chantier**, peu
  importe à quel point il paraît minime — hygiène git, changements purement
  documentaires, ajustements de config inclus. Il n'existe pas d'exception "trop
  mineur pour une branche".
- **Ne jamais committer directement sur `main`**, quelle que soit la taille du
  changement. Le nettoyage du `.gitignore` committé directement sur `main` le
  2026-08-19 était une exception ponctuelle explicitement demandée à ce moment-là —
  ce n'est **pas** un modèle à reproduire. Chaque changement, même trivial, passe
  par une branche (et une PR quand elle est ouverte).
- **Ne jamais mélanger frontend et backend sur une même branche**, même au sein
  d'un seul chantier logique. Si un chantier touche les deux (ex. "brancher le
  dashboard admin sur de vraies données"), le scinder en au moins deux branches :
  une pour le backend (nouveaux endpoints/modèles), une pour le frontend
  (consommant ces endpoints) — chacune avec ses propres tests, son propre diff,
  sa propre validation avant de passer à la suivante. Le frontend ne doit jamais
  dépendre d'un backend qui n'a pas encore été mergé sur `main` pour être
  testable — le backend d'abord, testé et mergé, seulement ensuite le frontend
  qui le consomme. Plus largement : **une branche = une fonctionnalité précise**,
  pas un ensemble de changements regroupés parce que "c'est le même thème". Si tu
  remarques que tu modifies des fichiers dans deux domaines différents (ex.
  `apps/api` *et* `apps/web`, ou deux modules métier distincts) sur la même
  branche, arrête-toi et propose une scission avant de continuer.
- **Tous les messages de commit et toute documentation écrite dans ce dépôt**
  (`CLAUDE.md`, `STATUT_MODULES.md`, `SETUP.md`, README, commentaires de code
  significatifs, descriptions de PR) **doivent être rédigés en français**. Le
  code lui-même (noms de variables, fonctions, modèles) reste en anglais par
  convention technique standard — cette règle concerne uniquement le texte
  destiné à être lu par des humains (documentation, commits, PR), pas les
  identifiants de code.

## Contraintes réseau

La plateforme doit rester utilisable dans des conditions de connexion réseau
dégradées ou instables, réalité courante en Guinée. Ces règles s'appliquent
**systématiquement**, pas seulement quand ça semble nécessaire :

- **Timeouts explicites et raisonnables sur tous les appels HTTP sortants**
  (inter-services, ex. `apps/worker` → `services/moodle-service`) — jamais
  d'attente indéfinie qui bloquerait une requête utilisateur.
- **Retry avec backoff sur les appels réseau non critiques en écriture**
  (ex. synchronisation Moodle), **jamais** sur les opérations qui doivent
  rester strictement une fois (paiements, validations de notes).
- **Pagination systématique sur tout endpoint de liste** — jamais de
  réponse qui charge un jeu de données complet d'un coup. Déjà en place
  sur `/utilisateurs`, `/dossiers-inscription` ; à respecter partout
  ailleurs (`PaginationDto`/`PaginationMetaDto` dans
  `src/common/dto/pagination.dto.ts`).
- **Réponses API aussi légères que possible** : ne renvoyer que les champs
  réellement utiles à l'écran qui consomme l'endpoint, éviter de
  sur-inclure des relations Prisma non nécessaires.
- **Côté frontend : états de chargement et d'erreur explicites sur chaque
  appel réseau** (déjà pratiqué sur `StatCard` avec
  ready/loading/error/coming-soon) — jamais d'écran figé sans retour
  visuel en cas de lenteur ou d'échec.
- **Éviter les dépendances à une connexion permanente quand une
  alternative asynchrone existe** (ex. la queue BullMQ déjà en place pour
  Moodle, plutôt qu'un appel synchrone bloquant).

## RBAC (contrôle d'accès basé sur les rôles)

La plateforme implémente un RBAC fin avec les rôles principaux suivants. Ils ont
été comparés aux comptes rendus d'entretiens le 26/12/2026 ; les écarts restants
sont dans « Rôles et entretiens », plus bas. Beaucoup de listes de rôles se
règlent par une variable `*_ROLES_*` (`.env.example`).

### Rôles administratifs
- **ADMIN** : Gestion des utilisateurs/rôles/permissions, référentiels, maintenance système. Aucun passe-droit implicite : il n'accède qu'aux routes qui le citent
- **SCOLARITE** : Inscription des étudiants (intégration Parcoursup, gestion INE/matricule), validation documentaire, emplois du temps, délivrance des diplômes, traitement des congés académiques
- **RH** : Référentiel du personnel
- **SECRETARIAT_CENTRAL** : Registres du courrier et des actes, projets d'actes, enregistrement des demandes de reprise de cours

### Rôles financiers et techniques
- **DAF** : Constitution des engagements, liquidations, ordres de recettes, validation des devis de travaux
- **CONTROLEUR_FINANCIER** : Visa ou rejet motivé des engagements
- **AGENT_COMPTABLE** : Prise en charge, mandats, constat des recettes
- **RESPONSABLE_MARCHES** : Plans de passation et marchés publics
- **CHARGE_TRAVAUX** : Constat, devis, exécution et rapport des travaux, énergie

### Rôles académiques
- **ENSEIGNANT** : Conception de cours, saisie des notes pour les cours assignés, synchronisation LMS
- **CHEF_SECTION** : Validation des notes (étapes Section et Comité de programme), fiche d'installation, limité à ses sections
- **SECRETAIRE_DEPARTEMENT** : Consultation des notes, des résultats et des dépôts de notes publiées de son département
- **CHEF_DEPARTEMENT** : Validation des notes (étape Conseil de département), première signature des diplômes, supervision de son département
- **DGA_ETUDES** : Validation et publication des cours, validation des notes (étape Commission Pédagogique)
- **DGA_RECHERCHE** : Décision du comité de lecture des publications
- **DIRECTEUR_GENERAL** : Validation finale des notes (étape Grand Conseil), signature des engagements et des diplômes, décision des congés académiques

### Rôles Innovation & Support
- **DIRECTEUR_INNOVATION** : Gestion du centre d'innovation pédagogique, supervision des programmes de certification
- **RESPONSABLE_PUBLICATIONS** : Publications universitaires, transmission au comité de lecture et saisie des avis, attribution ISBN
- **RESPONSABLE_IT** : Gestion des requêtes de support informatique, suivi du matériel
- **TECHNICIEN** : Traitement des requêtes de son sous-service (centre informatique, cyber, maintenance)

### Rôle Étudiant
- **ETUDIANT** : Accès au profil, cours en ligne, remise de devoirs, consultation des notes, demandes de documents

### Rôles Bibliothèque
- **BIBLIOTHECAIRE** : Gestion du catalogue, traitement des emprunts, gestion des abonnements
- **RESPONSABLE_BIBLIOTHEQUE** : Supervision de la Bibliothèque
- **RESPONSABLE_NUMERISATION** : Numérisation des thèses et mémoires, gestion des métadonnées

### Rôles et entretiens
- **Sans source ni route** : `COMPTABLE` (la fonction réelle est l'agence
  comptable, `AGENT_COMPTABLE`), `PARENT` et `SUPER_ADMIN` (ouvre `/admin`, mais
  l'API lui refuse tout). Ne pas les attribuer à une personne réelle.
- **À confirmer** : `RH` (service cité, pas encore entendu) ;
  `RESPONSABLE_NUMERISATION` (la section de la Bibliothèque qui en serait chargée
  n'est pas pourvue) ; `DIRECTEUR_INNOVATION` (dirige le Centre d'innovation
  pédagogique, dont le module n'existe pas ; il ne fait que lire les publications).
- **Décideur de la reprise de cours** : DGA Études selon le Secrétariat central,
  demande adressée au directeur général selon la Scolarité. À trancher par
  l'ISSEG ; se règle par `CIRCUIT_REPRISE_COURS_ROLES_DECISION`.
- **Authentification des diplômes** : relève du responsable de la Scolarité ;
  tout compte `SCOLARITE` peut aujourd'hui la faire.
- **Fonctions sans rôle** : suppléant de la DAF pour les devis de travaux ;
  assurance qualité (SIAC), masters, laboratoires, poste médical, sécurité et
  accueil, dont les modules n'existent pas.

## Architecture d'authentification

- **Access tokens** : JWT de courte durée (15 min par défaut), transmis dans l'en-tête `Authorization: Bearer <token>`
- **Refresh tokens** : longue durée (7 jours par défaut), stockés dans un cookie sécurisé HTTP-only
- **Rotation des tokens** : chaque refresh génère un nouveau refresh token et révoque l'ancien
- **Fonctionnalités de sécurité** : verrouillage de compte après échecs répétés, journal d'audit, révocation de tokens

## Workflows critiques

### Workflow de validation des notes à 5 étapes

Toutes les notes soumises par les enseignants doivent passer par cette chaîne de validation avant d'être finalisées :

1. **Section** (Enseignant/Chef de section)
   - Saisie initiale des notes par l'enseignant
   - Vérification et approbation au niveau section

2. **Comité de Programme**
   - Revue des notes pour la cohérence du programme
   - Validation inter-sections

3. **Conseil de Département** (Chef de Département)
   - Le chef de département revoit et valide les notes
   - Garantit l'alignement avec les standards du département

4. **Commission Pédagogique** (DGA Études)
   - Supervision et validation pédagogique
   - Assurance qualité sur l'ensemble des départements

5. **Grand Conseil** (Directeur Général)
   - Approbation institutionnelle finale
   - Publication officielle des notes

**Important** : chaque étape nécessite une approbation explicite et génère une trace d'audit. Les notes ne peuvent pas être modifiées une fois validées à une étape donnée sans passer par un workflow de correction formel.

**Précisions de l'entretien Groupe 3 (chefs de département, 05/08/2026)** : avant
la section, l'enseignant saisit les notes puis les **présente aux étudiants**
(validation ou absence de réaction dans un délai, à tracer) ; le chef de section
ne modifie aucune note avant cette présentation. Détail dans
`docs/REGLES_IMPLEMENTATION.md` § 6.1.

### Intégration Parcoursup (Inscription)

Parcoursup est ici la plateforme d'orientation et d'inscription **gérée par le
ministère guinéen** (MESRSI), pas le système français. D'après le diagnostic
(§ 3.3), ses exports sont jugés incomplets et une validation physique par la
Scolarité reste nécessaire : **aucune API n'est supposée disponible**, l'import
se fait par fichier d'export validé (voir `docs/REGLES_IMPLEMENTATION.md` § 3.4).

- **INE (Identifiant National Étudiant)** : les étudiants venant de Parcoursup ont un numéro INE
- **Matricule ISSEG** : les étudiants inscrits localement reçoivent un matricule ISSEG
- **Double suivi** : le système doit gérer les deux types d'identifiants et les faire correspondre correctement
- **Synchronisation des données** : les données d'inscription sont importées depuis Parcoursup pour les étudiants concernés
- **Frais d'inscription et de réinscription** : payés **exclusivement sur la
  plateforme parcoursupguinee.org** (notes d'information de la Scolarité
  n° 24/016 et n° 24/017 du 12/10/2024 ; entretien Groupe 4, Scolarité,
  05/08/2026). L'ISSEG n'encaisse pas ces frais : la Scolarité vérifie le reçu
  généré par la plateforme lors de la validation physique du dossier. Aucun
  module de paiement de l'inscription n'est donc à développer côté ISSEG.

## Points d'intégration clés

### Scolarité ↔ Bibliothèque
Le module Bibliothèque doit appeler l'API Scolarité pour vérifier la régularité de l'étudiant avant d'autoriser un emprunt :
```
GET /api/v1/etudiants/:matricule/statut-regularite
```
Retourne : `{ isRegular: boolean, reason?: string, lastPaymentDate?: Date }` pour
`SCOLARITE` et `ADMIN` uniquement ; tout autre rôle autorisé (ex. `BIBLIOTHECAIRE`)
ne reçoit que `{ isRegular: boolean }`, sans motif ni détail du dossier
(spécification Scolarité & Bibliothèque, § 5).

### Pédagogie ↔ Moodle Service
Les opérations de synchronisation lourdes doivent être déléguées à `services/moodle-service` pour ne pas bloquer l'API principale.

### Scolarité ↔ Parcoursup
- Import des données d'inscription par fichier d'export Parcoursup (pas d'API supposée), validé par la Scolarité
- Correspondance INE ↔ matricule ISSEG
- Gestion du double système d'identifiants pour le suivi des étudiants

### Départements ↔ Pédagogie
- Les chefs de département valident les notes de leurs sections
- Le statut du workflow de validation doit être suivi à chaque étape
- Trace d'audit requise pour toutes les actions de validation

### Innovation ↔ Services externes
- ISBN des publications universitaires : **pas d'API externe**. Le numéro est
  attribué par le service des Éditions universitaires lui-même, au moment de la
  validation de la publication (entretien Groupe 5a, 06/08/2026) — à modéliser
  comme une saisie tracée de ce service, pas comme un appel sortant
- Intégration plateforme LMS (actuellement Google Workspace, migration vers Moodle prévue)
- Intégration système de billetterie pour le support informatique

## Fichiers de contexte par domaine

Pour travailler sur un module spécifique, se référer à ces fichiers de contexte :
- Scolarité & Inscription : `.claude/agent-scolarite.md`
- Pédagogie, Notes & LMS : `.claude/agent-pedagogie.md`
- Bibliothèque & Numérisation : `.claude/agent-bibliotheque.md`
- Départements & Validation : `.claude/agent-departements.md` *(fichier absent du dépôt au 18/12/2026)*
- Innovation & Publications : `.claude/agent-innovation.md` *(fichier absent du dépôt au 18/12/2026)*
- DevOps & Infrastructure : `.claude/agent-devops.md` (sauvegarde, restauration, test de restauration)
- Finance, Secrétariat Central (courrier), notifications transverses : aucun
  fichier de contexte — se référer à `docs/REGLES_IMPLEMENTATION.md` § 6.3 à 6.5
- **Design responsive (apps/web) : `.claude/agent-responsive-design.md`** —
  transversal, ne remplace aucun des fichiers ci-dessus. **Obligatoire pour tout
  travail touchant `apps/web` ou `packages/ui`, quel que soit le domaine** :
  chaque fichier de contexte ci-dessus (présent ou futur) hérite de cette
  contrainte dès la conception d'un écran, sans qu'elle ait besoin d'être
  redemandée à chaque fois. En cas de doute ou de conflit d'interprétation entre
  un fichier de domaine et `agent-responsive-design.md` sur un point purement
  responsive (breakpoints, repli mobile), ce dernier fait foi.

## Variables d'environnement

Copier `.env.example` vers `.env` et configurer :
- Identifiants de base de données (`DATABASE_URL`)
- Secrets JWT (générer avec : `node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"`)
- Identifiants admin pour le seed
- Origine CORS pour le frontend

## Documentation API

Quand l'API tourne en mode développement, Swagger UI est disponible sur :
- Interface : `http://localhost:3001/api/docs`
- JSON : `http://localhost:3001/api/docs-json`

## Règles métier & contraintes

### Régularité étudiante
Les étudiants doivent être "réguliers" (frais payés, aucun blocage administratif) pour :
- Emprunter des livres à la bibliothèque
- Accéder aux contenus de cours en ligne
- Remettre des devoirs
- Recevoir des relevés de notes ou certificats officiels

### Validation des notes
- Les notes ne peuvent pas sauter d'étape de validation
- Chaque étape de validation doit avoir une approbation explicite avec horodatage et identifiant de l'approbateur
- Les corrections de notes déjà validées nécessitent un workflow de correction formel
- Les notes finales (après le Grand Conseil) déclenchent la génération du relevé de notes

### Gestion documentaire
- Tous les documents officiels (attestations, diplômes) doivent avoir :
  - Un numéro de référence unique
  - Une trace de signature numérique
  - Une copie PDF archivée
  - Un journal d'audit de la délivrance

### Emprunts en bibliothèque

**Seule règle sourcée** : le prêt à domicile est réservé aux enseignants, les
étudiants consultent sur place (entretien Groupe 4, 05/08/2026 — voir le dernier
point ci-dessous).

Le tableau suivant (repris de `agent-bibliotheque.md` § 3.1) ne contient que des
**valeurs de travail à confirmer avec la Bibliothèque** : aucune durée, aucun
plafond, aucun renouvellement ni aucune pénalité de retard ne figure dans les
entretiens. Elles ne doivent pas être présentées comme des règles de l'ISSEG.
Conformément à `docs/REGLES_IMPLEMENTATION.md` § 2.1, elles relèvent de la
configuration : ce sont les valeurs par défaut de
`apps/api/src/bibliotheque/common/loan-rules.config.ts`, surchargeables sans
modification de code par les variables
`BIBLIOTHEQUE_PRET_<TYPE_ABONNE>_DUREE_JOURS|EMPRUNTS_MAX|RENOUVELLEMENTS_MAX`
(voir `.env.example`), validées au démarrage par `config/env.validation.ts`.

| Catégorie d'emprunteur | Durée d'emprunt (à confirmer) | Emprunts simultanés max (à confirmer) | Renouvellement (à confirmer) |
|---|---|---|---|
| Étudiant L1-L2 | 14 jours | 3 ouvrages | 1x (si aucune réservation en attente) |
| Étudiant L3-M2 | 21 jours | 5 ouvrages | 1x |
| Enseignant | 30 jours | 10 ouvrages | 2x |
| Personnel Admin | 14 jours | 3 ouvrages | 1x |

- Les retards déclenchent des notifications automatiques et des blocages de
  compte (principe de travail ; seuils et éventuelles pénalités à confirmer avec
  la Bibliothèque)
- **Les emprunts à domicile (`POST /emprunts`) sont réservés aux `ENSEIGNANT` au
  lancement** — les étudiants sont limités à la consultation du catalogue sur
  place (`GET /ouvrages`) et aux réservations (`POST /reservations`), selon
  l'entretien avec le responsable Bibliothèque (Groupe 4, 2026-08-05). Appliqué
  via la valeur de configuration `BIBLIOTHEQUE_EMPRUNT_DOMICILE_TYPES_AUTORISES`
  (`empruntDomicileTypesAutorises` dans `configuration.ts`), pas une vérification
  codée en dur — étendre les emprunts à domicile aux étudiants est un changement
  de configuration (ajouter `ETUDIANT_L1_L2`/`ETUDIANT_L3_M2`), pas un nouveau
  chantier de code.

## Notes importantes

- **Gestionnaire de paquets** : ce projet utilise `pnpm@9.0.0` (imposé via le champ `packageManager`)
- **Emplacement Prisma** : le schéma et les migrations sont dans `apps/api/prisma/`
- **Code partagé** : toujours envisager si un code a sa place dans `packages/*` avant de l'ajouter à une app spécifique
- **Sécurité** : tous les endpoints utilisent la validation (class-validator), les DTOs doivent whitelister leurs propriétés
- **Gestion des erreurs** : le filtre d'exceptions global gère les erreurs Prisma et les exceptions HTTP
- **Isolation des données** : considérations multi-tenant pour les données propres à chaque département
- **Trace d'audit** : toutes les mutations (create/update/delete) doivent être journalisées dans la table AuditLog
