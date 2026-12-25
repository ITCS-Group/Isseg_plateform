# Agent DevOps — Sauvegarde et restauration de la base

Ce fichier décrit la procédure de sauvegarde et de restauration de la plateforme
ISSEG. Il répond à la règle `docs/REGLES_IMPLEMENTATION.md` § 4.4 : **tout
stockage persistant est couvert par une procédure de sauvegarde et de
restauration documentée ici**. Un nouveau stockage (fichiers téléversés,
documents numérisés, nouvelle base) ne passe pas en revue tant que ce fichier
n'a pas été complété en conséquence.

Chantier **P0-03** (priorité P0 : infrastructure, hébergement, sauvegardes —
`docs/REGLES_IMPLEMENTATION.md` § 1).

Contraintes de conception, issues du diagnostic :

- **Hébergement non tranché** (local, cloud ou hybride) : aucun fournisseur
  n'est supposé. Les scripts n'utilisent que bash, les outils PostgreSQL et,
  au choix, Docker Compose.
- **Coupures d'électricité et de réseau** : écriture atomique des sauvegardes,
  restauration en une seule transaction, délais d'attente explicites, copie
  hors site reprenable.
- **Données personnelles** : les sauvegardes contiennent des données
  d'étudiants et de personnels. Fichiers créés en `chmod 600` (umask 077),
  chiffrement obligatoire avant toute sortie du site.

---

## 1. Ce qui est sauvegardé, et ce qui ne l'est pas

| Stockage | Sauvegardé ? | Justification / action |
|---|---|---|
| PostgreSQL 16 (service `postgres`, volume `postgres_data`) — toutes les données métier, `AuditLog`, `OutboxEvent`, migrations Prisma | ✅ Oui | `scripts/backup-db.sh` (ce document) |
| Redis 7 (service `redis`) | ❌ Non, volontairement | Données **transitoires** : files BullMQ du worker (e-mails, synchronisation Moodle, documents PDF). Le volume `redis_data` garde un instantané périodique, pas une sauvegarde : réglages de production au § 1.2. Les événements métier à l'origine des tâches sont dans la table `OutboxEvent` (PostgreSQL, donc sauvegardée). Perdre Redis fait perdre les tâches en attente, pas de donnée de référence. **À réexaminer** si Redis devient un jour la seule copie d'une donnée (session, compteur, file non rejouable). |
| Fichiers déposés (`POST /api/v1/fichiers`, chantier B-04) : scans, pièces, devis, preuves | ⚠️ À couvrir avant la mise en production | Métadonnées et empreinte SHA-256 dans la table `FichierStocke` (PostgreSQL, donc sauvegardées). Le **contenu** est hors base, chez le pilote qui l'a écrit (colonne `FichierStocke.pilote`) : **local** → répertoire `STORAGE_LOCAL_DIR` (chemin absolu recommandé en production), à copier avec la même rotation que la base, **après** le dump pour que toute ligne sauvegardée ait son fichier ; **supabase** → bucket privé `SUPABASE_STORAGE_BUCKET` ; **s3** → bucket `S3_BUCKET` (AWS, MinIO, R2…). Les buckets ne sont pas couverts par la sauvegarde de la base : voir § 1.1. Script de copie et contrôle d'intégrité (recalcul des empreintes) : point ouvert, § 9. |
| Fichiers `.env` et secrets (JWT, base, SMTP…) | ❌ Non couverts par les scripts | À conserver séparément : copie chiffrée hors ligne (ex. clé USB dans un coffre) tenue par le responsable IT. Ne jamais les placer dans le répertoire de sauvegarde partagé ni dans git. |
| Code source, migrations Prisma | ✅ Par git | Dépôt GitHub (public — aucune donnée ni secret dedans). |

### 1.1 Fichiers déposés : pilotes, sauvegarde, changement de fournisseur

Le stockage des fichiers (`apps/api/src/storage`) a trois pilotes : `local`
(disque du serveur), `supabase` (Supabase Storage, API REST) et `s3`
(générique compatible S3 : Amazon S3, MinIO auto-hébergé, Cloudflare R2,
Scaleway, OVH, Wasabi, Supabase par son point d'accès S3). Variables
détaillées et exemples dans `.env.example`.

**Jamais bloquant.** Aucune variable de stockage n'empêche l'API de démarrer,
en production comme ailleurs. Une anomalie (pilote inconnu, variable
manquante, clé publique Supabase, borne invalide…) produit un avertissement au
démarrage (journal `Stockage`, sans aucune valeur) et une valeur de repli :
- `STORAGE_DRIVER` absent ou inconnu → pilote `local` ;
- pilote distant incomplet → « non configuré » : l'API démarre, les dépôts
  répondent **503 « Stockage de fichiers non configuré »**, le reste de l'API
  fonctionne. Il n'y a pas de repli silencieux vers le disque local.

**Un fichier est toujours lu par le pilote qui l'a écrit.** Chaque ligne
`FichierStocke` enregistre son pilote ; `STORAGE_DRIVER` ne choisit que le
pilote des **nouveaux** dépôts. Le pilote local est toujours disponible ; les
pilotes `supabase` et `s3` le sont dès que leurs variables sont valides,
**même si `STORAGE_DRIVER` en désigne un autre**.

**Changer de fournisseur** (ex. Supabase → MinIO) :
1. Créer le bucket chez le nouveau fournisseur (privé) et une clé d'accès
   limitée à ce bucket.
2. Ajouter ses variables, passer `STORAGE_DRIVER` au nouveau pilote.
3. **Garder les variables de l'ancien pilote** (`SUPABASE_*`, `S3_*` ou
   `STORAGE_LOCAL_DIR`) tant que des fichiers y restent : sinon leur lecture
   répond 503 (« Stockage de fichiers non configuré pour ce fichier ») et le
   journal nomme le pilote manquant. Les contenus ne sont pas perdus : il
   suffit de rétablir les variables.
4. Redémarrer l'API et vérifier le journal `Stockage` (« dépôts par le
   pilote … ; lecture possible pour : … »).

Compter les fichiers restants chez l'ancien pilote :
`SELECT pilote, count(*) FROM "FichierStocke" GROUP BY pilote;`

**Vider l'ancien pilote** demande un outil de copie entre pilotes (copier
chaque contenu, vérifier son empreinte SHA-256, mettre à jour
`FichierStocke.pilote`, tracer dans `AuditLog`) : **il reste à écrire**
(§ 9). D'ici là, on ne retire jamais les variables d'un pilote qui garde des
fichiers.

Deux pilotes peuvent viser le même projet Supabase (`supabase` par l'API
REST, `s3` par son point d'accès S3) : ce sont deux pilotes distincts pour la
plateforme, un fichier reste lu par celui qui l'a écrit.

**Sauvegarde des buckets** (`supabase` et `s3`) : la sauvegarde de la base
ne les couvre pas. Copier périodiquement le bucket vers un second support
avec `rclone` (multi-fournisseurs, reprend les transferts interrompus),
**après** le dump de la base. `copy` et non `sync` : un objet supprimé ou
perdu à la source ne doit pas disparaître de la sauvegarde.
```bash
rclone copy --checksum --transfers 2 --bwlimit 500k \
  source:isseg-fichiers /var/backups/isseg/fichiers/
```
puis appliquer § 5 (chiffrement avant sortie du site). Utiliser pour `rclone`
une clé en **lecture seule**, distincte de celle de l'API. Activer aussi le
versionnage du bucket quand le fournisseur le propose (S3, MinIO, R2).

**Clés** : `SUPABASE_SERVICE_ROLE_KEY` doit être la clé **secrète**
(`service_role` ou `sb_secret_…`) ; une clé publique (`sb_publishable_…` ou
JWT `anon`) est détectée au démarrage et rend le pilote « non configuré ». Un
refus du fournisseur en cours d'exécution (401/403, `AccessDenied`,
`InvalidAccessKeyId`, `SignatureDoesNotMatch`, règle RLS) est journalisé
comme erreur de configuration et répond 503 « mal configuré », distinct de
« momentanément indisponible » (délai dépassé, réseau, 5xx). Aucun secret
n'est jamais journalisé. Les URL présignées S3 contiennent l'identifiant de
clé d'accès (`X-Amz-Credential`, normal pour S3), jamais la clé secrète.

**Pilote s3, écriture sans écrasement** : `If-None-Match: *` par défaut. Si
le fournisseur répond « non pris en charge » (501), le pilote passe seul à un
contrôle préalable `HeadObject` (journalisé une fois). Pour un fournisseur
qui ignore l'en-tête sans erreur, poser `S3_ECRITURE_CONDITIONNELLE=false`.
Les clés étant des UUID générés par le serveur, la petite fenêtre de
concurrence du contrôle préalable est sans portée pratique.

**Pilote s3, lecture** : le navigateur est redirigé vers une URL présignée
qui pointe sur `S3_ENDPOINT` : ce point d'accès doit être joignable par les
utilisateurs (pas une adresse interne de conteneur comme `http://minio:9000`).

### 1.2 Redis en production

`docker-compose.yml` ne règle que le développement. L'instance de production
(conteneur ou service géré) doit avoir :

| Réglage | Valeur | Pourquoi |
|---|---|---|
| `maxmemory-policy` | `noeviction` | Toute autre valeur autorise Redis à effacer des tâches en attente sans le signaler. Vérifier en particulier le défaut d'un service géré. |
| `maxmemory` | explicite, 256 Mo pour commencer | Sans plafond, une file qui s'accumule prend toute la mémoire du serveur. Valeur de départ non mesurée, à ajuster selon `used_memory_peak`. |
| `appendonly` | `yes`, avec `appendfsync everysec` | Un arrêt brutal fait perdre environ 1 s de tâches au lieu de plusieurs minutes. Sur une instance qui contient déjà des données, l'activer d'abord à chaud (`CONFIG SET appendonly yes`), puis dans la configuration : un simple redémarrage avec l'option peut ignorer l'instantané existant. |
| Mot de passe | `REDIS_PASSWORD`, même valeur pour l'API et le worker | Redis n'est jamais exposé sur Internet, même avec un mot de passe. |

Et côté application (détail dans `.env.example`) : `OUTBOX_RELAIS_ACTIF=true`
sur l'API, sinon aucun événement n'est publié ; `EMAILS_ACTIFS`,
`MOODLE_SYNC_ACTIF` et `DOCUMENTS_ACTIFS` sur le worker selon les services
ouverts.

**Redis plein ou arrêté.** Les événements restent dans `OutboxEvent`
(PostgreSQL) et le relais réessaie pendant environ une heure ; au-delà, ils
passent en `FAILED` et se relancent par `POST /api/v1/outbox/:id/relancer`
(`ADMIN`). Les types non réessayables (finance, notes) passent en `FAILED` dès
le premier échec.

**Redis perdu.** Un événement déjà publié n'est plus dans la base comme « à
publier » : les tâches qui n'étaient pas encore traitées sont perdues, d'où
`appendonly`.

---

## 2. Les scripts

| Script | Rôle | Touche à la base de l'application ? |
|---|---|---|
| `scripts/backup-db.sh` | `pg_dump -Fc` horodaté + `.sha256` + rotation | Lecture seule |
| `scripts/restore-db.sh` | Vérifie le `.sha256`, puis `pg_restore --clean --if-exists` dans la base **nommée** | Oui, seulement si `--target-db` la désigne et `--yes` est donné |
| `scripts/verify-backup.sh` | Restauration à blanc dans une base temporaire, comptage de tables, suppression de la base temporaire | Non |
| `scripts/lib/db-common.sh` | Fonctions communes (connexion, somme de contrôle…) — sourcé, pas exécuté | — |

Chaque script accepte `--help`. Codes de sortie : `0` succès, `1` échec (message
`ERREUR : …` sur la sortie d'erreur), `2` erreur d'utilisation.

### 2.1 Deux modes d'exécution

- **`--docker`** (défaut, ou `BACKUP_MODE=docker`) : les outils PostgreSQL
  tournent **dans le conteneur** via `docker compose exec -T postgres`. Aucun
  client PostgreSQL n'est nécessaire sur l'hôte, et aucun mot de passe : la
  connexion passe par le socket local du conteneur. Utilisateur et base :
  `POSTGRES_USER` / `POSTGRES_DB` s'ils sont définis, sinon ceux de
  `DATABASE_URL`, sinon ceux du conteneur lui-même.
- **`--local`** (ou `BACKUP_MODE=local`) : outils PostgreSQL de l'hôte
  (`postgresql-client` **version 16 ou plus**, même version majeure que le
  serveur de préférence). Connexion par `DATABASE_URL` (le paramètre Prisma
  `?schema=public` est ignoré), ou par les variables libpq `PGHOST`, `PGPORT`,
  `PGUSER`, `PGPASSWORD`, `PGDATABASE`, ou par `POSTGRES_USER` /
  `POSTGRES_PASSWORD` / `POSTGRES_DB`. `PGCONNECT_TIMEOUT` vaut 15 s par défaut.
  Le mode local convient aussi à une base PostgreSQL hors Docker ou managée.

**Aucun identifiant n'est écrit dans les scripts.** Le mot de passe n'apparaît
jamais en ligne de commande (il passe par `PGPASSWORD` ou `~/.pgpass`).

### 2.2 Variables

Toutes facultatives (voir aussi la fin de `.env.example`) :

| Variable | Défaut | Rôle |
|---|---|---|
| `BACKUP_MODE` | `docker` | `docker` ou `local` |
| `BACKUP_DIR` | `<dépôt>/backups` (ignoré par git) | Répertoire des sauvegardes. **En production : hors du dépôt**, ex. `/var/backups/isseg`, sur un disque distinct de celui de la base si possible |
| `BACKUP_PREFIX` | `isseg` | Préfixe des fichiers |
| `BACKUP_KEEP_DAILY` / `_WEEKLY` / `_MONTHLY` | `7` / `4` / `6` | Rotation (§ 4) |
| `BACKUP_COMPOSE_SERVICE` | `postgres` | Service compose PostgreSQL |
| `BACKUP_COMPOSE_DIR` | racine du dépôt | Répertoire où lancer `docker compose` (celui du `docker-compose.yml` et de son `.env`) |
| `BACKUP_COMPOSE_CMD` | `docker compose`, sinon `docker-compose` | Commande compose |
| `VERIFY_TABLES` | `Utilisateur Role AuditLog Etudiant` | Tables comptées par `verify-backup.sh` |
| `VERIFY_DB_PREFIX` | `isseg_verify` | Préfixe de la base temporaire |

En production, regrouper ces variables dans un fichier dédié lisible par root
seul, passé avec `--env-file` (il est interprété comme du shell) :

```bash
sudo install -d -m 700 /etc/isseg
sudo tee /etc/isseg/backup.env >/dev/null <<'EOF'
BACKUP_MODE=docker
BACKUP_DIR=/var/backups/isseg
BACKUP_COMPOSE_DIR=/opt/isseg
EOF
sudo chmod 600 /etc/isseg/backup.env
```

---

## 3. Sauvegarde

### 3.1 Lancer une sauvegarde à la main

```bash
# Développement (conteneur isseg-postgres démarré) — écrit dans ./backups
bash scripts/backup-db.sh

# Production
sudo bash /opt/isseg/scripts/backup-db.sh --env-file /etc/isseg/backup.env
```

Toujours faire une sauvegarde manuelle **avant** une migration Prisma en
production, une mise à jour de PostgreSQL ou une restauration.

### 3.2 Ce que fait le script

1. Prend un verrou (`BACKUP_DIR/.backup-db.lock`) : deux sauvegardes ne
   tournent jamais en même temps ; un verrou laissé par une coupure de courant
   est repris automatiquement.
2. Supprime les fichiers temporaires `.*.partial` d'une exécution interrompue.
3. Lance `pg_dump --format=custom` (compressé, restaurable table par table)
   vers un fichier temporaire caché `.isseg_AAAAMMJJTHHMMSSZ.dump.partial`.
   `--lock-wait-timeout=300s` : jamais d'attente indéfinie.
4. Contrôle l'archive : signature `PGDMP`, puis relecture complète de sa table
   des matières par `pg_restore --list`.
5. Force l'écriture sur disque (`sync`), calcule le SHA-256, écrit
   `isseg_AAAAMMJJTHHMMSSZ.dump.sha256` (format `sha256sum`), puis **renomme**
   le fichier temporaire. Un `.dump` visible est donc toujours complet et
   accompagné de sa somme de contrôle.
6. Applique la rotation (§ 4).

En cas d'échec, le code de sortie est `1`, le message commence par `ERREUR :`
et aucun fichier partiel n'est conservé.

Horodatage en **UTC** (suffixe `Z`) — identique à l'heure de Conakry.

### 3.3 Planification conseillée

**Fréquence** : une sauvegarde **quotidienne** la nuit (ex. 02:30), plus une
sauvegarde manuelle avant chaque opération risquée (§ 3.1). Si l'activité de
saisie devient forte (périodes d'inscription ou de saisie des notes), passer à
deux sauvegardes par jour (ex. 13:00 et 02:30) : la rotation garde la dernière
de chaque jour.

**Recommandé : timer systemd**, car avec `Persistent=true` une sauvegarde
manquée pendant une coupure de courant est **rattrapée au redémarrage**, ce que
cron ne fait pas.

`/etc/systemd/system/isseg-backup.service` :

```ini
[Unit]
Description=Sauvegarde PostgreSQL ISSEG
Wants=docker.service
After=docker.service

[Service]
Type=oneshot
ExecStart=/bin/bash /opt/isseg/scripts/backup-db.sh --env-file /etc/isseg/backup.env
Nice=10
IOSchedulingClass=idle
```

`/etc/systemd/system/isseg-backup.timer` :

```ini
[Unit]
Description=Sauvegarde PostgreSQL ISSEG quotidienne

[Timer]
OnCalendar=*-*-* 02:30:00
Persistent=true
RandomizedDelaySec=10min

[Install]
WantedBy=timers.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now isseg-backup.timer
systemctl list-timers isseg-backup.timer       # prochaine exécution
journalctl -u isseg-backup.service -n 50       # journal des dernières sauvegardes
```

**À défaut, cron** (`sudo crontab -e`) :

```cron
30 2 * * * /bin/bash /opt/isseg/scripts/backup-db.sh --env-file /etc/isseg/backup.env >> /var/log/isseg-backup.log 2>&1
```

**Surveillance** : un échec de sauvegarde doit se voir. Au minimum, le
responsable IT consulte chaque semaine `journalctl -u isseg-backup.service`
(ou `/var/log/isseg-backup.log`) et vérifie la date du dernier fichier dans
`BACKUP_DIR`. Une alerte automatique (e-mail via `OnFailure=` de systemd) est à
ajouter quand le canal de notification de l'ISSEG sera choisi.

---

## 4. Rotation et rétention

Rotation « grand-père / père / fils », appliquée après chaque sauvegarde
réussie (jamais après un échec). Sont conservées :

- la dernière sauvegarde de chacun des **7** derniers jours couverts ;
- la dernière de chacune des **4** dernières semaines (lundi → dimanche) ;
- la dernière de chacun des **6** derniers mois ;
- toujours la plus récente.

Soit environ 15 fichiers et six mois d'historique. Seuls les fichiers au format
exact `isseg_AAAAMMJJTHHMMSSZ.dump` (et leur `.sha256`) sont supprimés ; tout
autre fichier du répertoire est ignoré. Une sauvegarde manquée (coupure) ne
fait pas supprimer davantage : on compte des jours *couverts*, pas des jours
calendaires.

Réglage : `--keep-daily/--keep-weekly/--keep-monthly` ou les variables
`BACKUP_KEEP_*`. Appliquer une nouvelle rétention sans sauvegarder :
`backup-db.sh --rotate-only`. Désactiver la suppression : `--no-rotate`.

**Espace disque** : prévoir au moins 20 fois la taille d'une sauvegarde. Une
sauvegarde au format custom est compressée ; sa taille s'affiche dans le
journal à chaque exécution.

---

## 5. Copie hors site

Une sauvegarde sur le même serveur ne protège ni contre une panne de disque, ni
contre un vol, un incendie ou une erreur d'administration. Appliquer la règle
**3-2-1** : 3 copies, sur 2 supports différents, dont 1 hors du site.

Le choix du support dépend de l'hébergement (non tranché) ; toutes ces options
sont indépendantes d'un fournisseur :

| Option | Quand | Commande type |
|---|---|---|
| Second serveur (autre bâtiment, autre site, ou serveur cloud) | Connexion disponible | `rsync` sur SSH |
| Disque externe chiffré, en rotation hebdomadaire | Connexion trop faible ou absente | copie manuelle, disque rangé hors du local serveur |
| Stockage objet (S3 compatible, etc.) | Si l'hébergement retenu en propose | `rclone`, outil générique multi-fournisseurs |

Règles :

1. **Chiffrer avant de sortir du site** (données personnelles). Exemple avec
   `age` (ou `gpg --encrypt`), la clé privée étant conservée hors ligne par le
   responsable IT, jamais sur le serveur ni dans git :
   ```bash
   age -r "$(cat /etc/isseg/backup-recipient.txt)" -o fichier.dump.age fichier.dump
   ```
2. **Toujours copier le `.dump` avec son `.sha256`**, et vérifier la somme
   après la copie (`sha256sum -c fichier.dump.sha256` dans le répertoire de
   destination, après déchiffrement le cas échéant).
3. **Connexion instable** : `rsync` reprend un transfert interrompu, avec une
   bande passante limitée pour ne pas saturer la liaison de l'institut :
   ```bash
   rsync -a --partial --timeout=120 --bwlimit=500 \
     /var/backups/isseg/ sauvegarde@serveur-distant:/srv/isseg-backups/
   ```
   Lancer cette copie dans un second timer systemd, **après** la sauvegarde
   (ex. 04:00, `Persistent=true`), et la relancer simplement si elle échoue.
4. La rétention hors site peut être plus longue que la rétention locale
   (ex. une sauvegarde mensuelle gardée un an).

---

## 6. Restauration pas à pas

> **Toujours restaurer d'abord sur une base de test.** Ne restaurer la base de
> production qu'après avoir contrôlé le résultat sur la base de test.

1. **Choisir la sauvegarde** et vérifier qu'elle est complète :
   ```bash
   ls -l /var/backups/isseg/
   ```
   Si elle vient de la copie hors site : la rapatrier avec son `.sha256`, la
   déchiffrer (`age -d -i cle.txt -o fichier.dump fichier.dump.age`).

2. **Restaurer dans une base de test** (créée si besoin) :
   ```bash
   bash scripts/restore-db.sh --env-file /etc/isseg/backup.env \
     --target-db isseg_restore_test --create-db --yes \
     /var/backups/isseg/isseg_20261218T023000Z.dump
   ```
   Le script vérifie la somme de contrôle avant toute connexion et refuse de
   continuer si elle est absente ou incorrecte.

3. **Contrôler la base de test** : nombre d'utilisateurs, derniers dossiers,
   dernières entrées `AuditLog`, dates attendues. Par exemple :
   ```bash
   docker compose exec -T postgres psql -U "$POSTGRES_USER" -d isseg_restore_test \
     -c 'SELECT count(*) FROM "Utilisateur";' \
     -c 'SELECT max("createdAt") FROM "AuditLog";'
   ```

4. **Arrêter ce qui écrit dans la base de production** :
   ```bash
   docker compose stop api worker
   ```

5. **Sauvegarder l'état actuel**, même dégradé (il pourra servir à récupérer
   des saisies postérieures) :
   ```bash
   bash scripts/backup-db.sh --env-file /etc/isseg/backup.env --no-rotate
   ```

6. **Restaurer la production** — le script affiche un avertissement et attend
   10 secondes quand la cible est la base de l'application :
   ```bash
   bash scripts/restore-db.sh --env-file /etc/isseg/backup.env \
     --target-db isseg --yes /var/backups/isseg/isseg_20261218T023000Z.dump
   ```
   La restauration se fait en **une seule transaction** : en cas d'erreur ou de
   coupure, tout est annulé et la base reste dans son état précédent ; il
   suffit de relancer.

7. **Redémarrer et vérifier** :
   ```bash
   docker compose start api worker
   docker compose logs -f api
   ```
   Se connecter, ouvrir quelques écrans, puis supprimer la base de test
   (`docker compose exec postgres dropdb -U "$POSTGRES_USER" isseg_restore_test`).

8. **Consigner l'opération** : date, sauvegarde utilisée, auteur, motif,
   données perdues entre la sauvegarde et l'incident.

Notes :

- `--clean --if-exists` supprime puis recrée les objets **présents dans la
  sauvegarde**. Une table créée par une migration postérieure à la sauvegarde
  resterait en place : dans ce cas (ou en cas de doute), restaurer dans une
  base neuve (`--create-db` avec un nouveau nom), puis faire pointer
  `DATABASE_URL` / `POSTGRES_DB` vers elle.
- Les objets sont restaurés avec `--no-owner --no-privileges` : ils
  appartiennent au rôle qui restaure. Cela permet de restaurer sur un autre
  serveur avec un autre utilisateur (changement d'hébergement).
- Après restauration, si le code déployé est plus récent que la sauvegarde,
  appliquer les migrations : `pnpm --filter api exec prisma migrate deploy`.
- `restore-db.sh` lance `ANALYZE` à la fin (les statistiques de l'optimiseur ne
  sont pas dans la sauvegarde).

---

## 7. Test de restauration mensuel

Une sauvegarde jamais restaurée n'est pas une sauvegarde. **Une fois par mois**
(et après tout changement de version de PostgreSQL ou de ces scripts) :

```bash
bash scripts/verify-backup.sh --env-file /etc/isseg/backup.env
# ou une sauvegarde précise, par exemple rapatriée du site distant :
bash scripts/verify-backup.sh --env-file /etc/isseg/backup.env /chemin/isseg_20261201T023000Z.dump
```

Le script :

1. vérifie la somme de contrôle ;
2. crée une base temporaire `isseg_verify_<horodatage>_<pid>` ;
3. y restaure la sauvegarde (une seule transaction) ;
4. compte les tables du schéma `public`, les migrations Prisma appliquées et
   les lignes de `VERIFY_TABLES` ;
5. supprime la base temporaire (sauf `--keep-db`) ;
6. ajoute une ligne `OK` ou `ECHEC` à `verification.log`, à côté du fichier
   vérifié — cette trace sert de preuve du test.

Le rôle PostgreSQL utilisé doit avoir le droit de créer une base (c'est le cas
de l'utilisateur `POSTGRES_USER` du conteneur). Le test peut être planifié par
un timer systemd mensuel (`OnCalendar=monthly`, `Persistent=true`) ; il reste
recommandé qu'une personne lise le résultat et compare les comptes avec
l'application.

Au moins **une fois par trimestre**, faire le test avec une sauvegarde
**rapatriée de la copie hors site** et déchiffrée : c'est le seul moyen de
vérifier que la clé de déchiffrement et la procédure de rapatriement
fonctionnent.

---

## 8. Dépannage

| Message | Cause probable | Action |
|---|---|---|
| `impossible de joindre le service 'postgres'` | Conteneur arrêté, mauvais `BACKUP_COMPOSE_DIR` | `docker compose ps`, vérifier le répertoire |
| `mode local : 'pg_dump' introuvable` | Client PostgreSQL absent | Installer `postgresql-client-16` ou utiliser `--docker` |
| `une sauvegarde est déjà en cours` | Deux exécutions simultanées | Attendre ; le verrou est libéré à la fin |
| `somme de contrôle absente` / `INCORRECTE` | Copie incomplète, fichier corrompu | Prendre une autre sauvegarde ; recopier le fichier et son `.sha256` |
| `pg_restore a échoué` | Version de `pg_restore` plus ancienne que celle de `pg_dump`, droits insuffisants | Utiliser le mode `--docker` ou un client de même version majeure |

---

## 9. Limites et points ouverts

- **Perte maximale de données** (RPO) : jusqu'à 24 h avec une sauvegarde
  quotidienne. Pour descendre sous l'heure, il faudrait l'archivage continu des
  WAL (`archive_command`, ou un outil comme pgBackRest) : à décider avec le
  choix d'hébergement.
- **Durée de restauration** (RTO) : à mesurer lors du premier test mensuel sur
  le serveur cible et à consigner ici.
- **Hébergement** : chemins `/opt/isseg`, `/var/backups/isseg`,
  `/etc/isseg` donnés à titre d'exemple, à ajuster au serveur retenu
  (`docs/REGLES_IMPLEMENTATION.md` § 7 : état et capacité du serveur existant
  à confirmer).
- **Copie hors site et clé de chiffrement** : support, site distant et
  détenteur de la clé à désigner par l'ISSEG.
- **Alerte en cas d'échec** : à brancher sur le futur mécanisme de
  notifications transverses ou sur un e-mail du responsable IT.
- **Fichiers déposés** (§ 1, § 1.1) : le stockage existe depuis le chantier
  B-04 ; reste à écrire **l'outil de copie entre pilotes** (pour vider un
  ancien fournisseur), la copie du répertoire `STORAGE_LOCAL_DIR` (ou la
  synchronisation du bucket Supabase / S3) et sa vérification par recalcul des empreintes SHA-256
  de `FichierStocke`, puis à l'inclure dans le test de restauration mensuel.
