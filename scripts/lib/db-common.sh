# shellcheck shell=bash
# =============================================================================
# Fonctions communes aux scripts de sauvegarde / restauration PostgreSQL.
# Fichier destiné à être sourcé (`. scripts/lib/db-common.sh`), pas exécuté.
#
# Deux modes d'exécution des outils PostgreSQL (pg_dump, pg_restore, psql,
# createdb, dropdb) :
#   - docker : via `docker compose exec -T <service>` dans le conteneur
#              PostgreSQL (service `postgres` de docker-compose.yml). Aucun
#              outil PostgreSQL n'est requis sur l'hôte ; l'authentification
#              passe par le socket local du conteneur.
#   - local  : outils PostgreSQL installés sur l'hôte. Connexion décrite par
#              DATABASE_URL, ou à défaut par les variables libpq standard
#              (PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE) ou
#              POSTGRES_USER / POSTGRES_PASSWORD / POSTGRES_DB.
#
# Aucun identifiant n'est écrit en dur : tout vient de l'environnement.
# Documentation complète : .claude/agent-devops.md
# =============================================================================

# Collation stable : l'ordre des globs (donc l'ordre chronologique des
# fichiers horodatés) ne dépend pas de la locale du serveur.
export LC_ALL=C

DB_COMMON_REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

# Valeurs résolues par db_setup_connection
DB_MODE=""
DB_USER=""
DB_NAME=""

# --- Journalisation ----------------------------------------------------------

log() {
  printf '[%s] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2
}

warn() {
  log "AVERTISSEMENT : $*"
}

die() {
  log "ERREUR : $*"
  exit 1
}

usage_error() {
  log "ERREUR : $*"
  log "Voir --help pour l'utilisation."
  exit 2
}

# --- Environnement -----------------------------------------------------------

# Charge un fichier d'environnement (format KEY=valeur, interprété comme du
# shell). À réserver à un fichier de confiance, lisible par root uniquement
# (ex. /etc/isseg/backup.env en chmod 600).
db_load_env_file() {
  local file=$1
  [[ -f $file ]] || die "fichier d'environnement introuvable : $file"
  [[ -r $file ]] || die "fichier d'environnement illisible : $file"
  set -a
  # shellcheck disable=SC1090
  . "$file"
  set +a
}

# Entier positif ou nul
db_require_uint() {
  local name=$1 value=$2
  [[ $value =~ ^[0-9]+$ ]] || usage_error "$name doit être un entier positif ou nul (valeur reçue : '$value')"
}

# Nom de base PostgreSQL : volontairement restreint pour éviter tout problème
# de quotage dans les commandes et requêtes.
db_require_identifier() {
  local what=$1 value=$2
  [[ $value =~ ^[A-Za-z_][A-Za-z0-9_]{0,62}$ ]] \
    || usage_error "$what invalide : '$value' (lettres, chiffres et _ uniquement, 63 caractères max, ne commence pas par un chiffre)"
}

# --- DATABASE_URL --------------------------------------------------------------

# Décodage des séquences %XX (ex. %40 -> @) dans l'utilisateur, le mot de
# passe et le nom de base. « + » reste littéral (pas d'encodage de formulaire).
db_urldecode() {
  local s=$1
  printf '%b' "${s//%/\\x}"
}

# Découpe une URL postgresql://user:motdepasse@hote:port/base?params
# en variables URL_USER, URL_PASSWORD, URL_HOST, URL_PORT, URL_DB.
# Les paramètres de requête (ex. ?schema=public propre à Prisma) sont ignorés :
# libpq refuserait `schema`.
db_parse_database_url() {
  local url=$1 rest userinfo hostport
  URL_USER="" URL_PASSWORD="" URL_HOST="" URL_PORT="" URL_DB=""
  case $url in
    postgresql://*) rest=${url#postgresql://} ;;
    postgres://*) rest=${url#postgres://} ;;
    *) die "DATABASE_URL doit commencer par postgresql:// ou postgres://" ;;
  esac
  rest=${rest%%\?*}
  if [[ $rest == *@* ]]; then
    userinfo=${rest%@*}
    rest=${rest##*@}
    if [[ $userinfo == *:* ]]; then
      URL_USER=$(db_urldecode "${userinfo%%:*}")
      URL_PASSWORD=$(db_urldecode "${userinfo#*:}")
    else
      URL_USER=$(db_urldecode "$userinfo")
    fi
  fi
  hostport=${rest%%/*}
  if [[ $rest == */* ]]; then
    URL_DB=$(db_urldecode "${rest#*/}")
  fi
  if [[ $hostport == *:* ]]; then
    URL_HOST=${hostport%:*}
    URL_PORT=${hostport##*:}
  else
    URL_HOST=$hostport
  fi
}

# --- Docker compose ----------------------------------------------------------

DB_COMPOSE_CMD=()

db_detect_compose() {
  if [[ -n ${BACKUP_COMPOSE_CMD:-} ]]; then
    read -r -a DB_COMPOSE_CMD <<<"$BACKUP_COMPOSE_CMD"
  elif command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
    DB_COMPOSE_CMD=(docker compose)
  elif command -v docker-compose >/dev/null 2>&1; then
    DB_COMPOSE_CMD=(docker-compose)
  else
    die "mode docker : ni 'docker compose' ni 'docker-compose' n'est disponible (ou utiliser --local)"
  fi
}

# Exécute docker compose depuis le répertoire du projet compose, pour que
# docker-compose.yml, COMPOSE_FILE et le .env du projet soient pris en compte.
db_compose() {
  local dir=${BACKUP_COMPOSE_DIR:-$DB_COMMON_REPO_ROOT}
  (cd "$dir" && "${DB_COMPOSE_CMD[@]}" "$@")
}

db_compose_exec() {
  db_compose exec -T "${BACKUP_COMPOSE_SERVICE:-postgres}" "$@"
}

# --- Connexion -----------------------------------------------------------------

# Résout le mode et les paramètres de connexion. Argument : mode demandé
# (docker | local), déjà validé ou vide (= BACKUP_MODE, sinon docker).
db_setup_connection() {
  DB_MODE=${1:-${BACKUP_MODE:-docker}}
  local have_url=0
  if [[ -n ${DATABASE_URL:-} ]]; then
    db_parse_database_url "$DATABASE_URL"
    have_url=1
  fi

  case $DB_MODE in
    docker)
      db_detect_compose
      DB_USER=${POSTGRES_USER:-}
      DB_NAME=${POSTGRES_DB:-}
      if (( have_url )); then
        DB_USER=${DB_USER:-$URL_USER}
        DB_NAME=${DB_NAME:-$URL_DB}
      fi
      # Dernier recours : les variables du conteneur lui-même.
      if [[ -z $DB_USER ]]; then
        DB_USER=$(db_compose_exec printenv POSTGRES_USER 2>/dev/null | tr -d '\r') \
          || die "impossible de joindre le service '${BACKUP_COMPOSE_SERVICE:-postgres}' (conteneur démarré ? docker compose ps)"
      fi
      if [[ -z $DB_NAME ]]; then
        DB_NAME=$(db_compose_exec printenv POSTGRES_DB 2>/dev/null | tr -d '\r') || true
      fi
      DB_NAME=${DB_NAME:-$DB_USER}
      [[ -n $DB_USER ]] || die "utilisateur PostgreSQL inconnu : définir POSTGRES_USER ou DATABASE_URL"
      ;;
    local)
      # DATABASE_URL prime sur les variables PG* déjà présentes.
      if (( have_url )); then
        if [[ -n $URL_HOST ]]; then export PGHOST=$URL_HOST; fi
        if [[ -n $URL_PORT ]]; then export PGPORT=$URL_PORT; fi
        if [[ -n $URL_USER ]]; then export PGUSER=$URL_USER; fi
        if [[ -n $URL_PASSWORD ]]; then export PGPASSWORD=$URL_PASSWORD; fi
        if [[ -n $URL_DB ]]; then export PGDATABASE=$URL_DB; fi
      fi
      export PGUSER=${PGUSER:-${POSTGRES_USER:-}}
      export PGDATABASE=${PGDATABASE:-${POSTGRES_DB:-}}
      if [[ -z ${PGPASSWORD:-} && -n ${POSTGRES_PASSWORD:-} ]]; then
        export PGPASSWORD=$POSTGRES_PASSWORD
      fi
      export PGHOST=${PGHOST:-localhost}
      # Réseau instable : ne jamais attendre indéfiniment la connexion.
      export PGCONNECT_TIMEOUT=${PGCONNECT_TIMEOUT:-15}
      [[ -n $PGUSER ]] || die "utilisateur PostgreSQL inconnu : définir DATABASE_URL, PGUSER ou POSTGRES_USER"
      [[ -n $PGDATABASE ]] || die "base PostgreSQL inconnue : définir DATABASE_URL, PGDATABASE ou POSTGRES_DB"
      DB_USER=$PGUSER
      DB_NAME=$PGDATABASE
      local tool
      for tool in pg_dump pg_restore psql createdb dropdb; do
        command -v "$tool" >/dev/null 2>&1 \
          || die "mode local : '$tool' introuvable (installer postgresql-client 16, ou utiliser --docker)"
      done
      ;;
    *)
      usage_error "mode inconnu : '$DB_MODE' (attendu : docker ou local)"
      ;;
  esac
}

# Lance un outil PostgreSQL (pg_dump, pg_restore, psql, createdb, dropdb) dans
# le mode courant. En mode docker, l'utilisateur est passé par -U ; en mode
# local, il vient de PGUSER. L'entrée et la sortie standard sont transmises.
db_run() {
  local tool=$1
  shift
  if [[ $DB_MODE == docker ]]; then
    db_compose_exec "$tool" -U "$DB_USER" "$@"
  else
    "$tool" "$@"
  fi
}

# Requête SQL scalaire (une valeur, sans en-tête) sur une base donnée.
db_query() {
  local db=$1 sql=$2
  db_run psql -X -q -t -A -v ON_ERROR_STOP=1 -d "$db" -c "$sql" | tr -d '\r'
}

db_database_exists() {
  local db=$1 result
  db_require_identifier "nom de base" "$db"
  result=$(db_query postgres "SELECT 1 FROM pg_database WHERE datname = '$db'") \
    || die "impossible d'interroger le serveur PostgreSQL (connexion à la base 'postgres')"
  [[ $result == 1 ]]
}

# --- Intégrité des fichiers ----------------------------------------------------

db_sha256() {
  local file=$1 hash _rest
  if command -v sha256sum >/dev/null 2>&1; then
    read -r hash _rest < <(sha256sum -- "$file")
  elif command -v shasum >/dev/null 2>&1; then
    read -r hash _rest < <(shasum -a 256 -- "$file")
  else
    die "ni sha256sum ni shasum n'est disponible"
  fi
  hash=${hash#\\}
  [[ $hash =~ ^[0-9a-f]{64}$ ]] || die "calcul SHA-256 impossible pour $file"
  printf '%s\n' "$hash"
}

# Vérifie <fichier> contre <fichier>.sha256 (format sha256sum : "hash  nom").
db_verify_checksum() {
  local file=$1 sumfile="$1.sha256" expected _rest actual
  [[ -f $file ]] || die "fichier de sauvegarde introuvable : $file"
  [[ -f $sumfile ]] || die "somme de contrôle absente : $sumfile — sauvegarde incomplète ou copiée sans son .sha256, restauration refusée"
  read -r expected _rest <"$sumfile" || die "somme de contrôle illisible : $sumfile"
  [[ $expected =~ ^[0-9a-f]{64}$ ]] || die "somme de contrôle mal formée : $sumfile"
  log "Vérification SHA-256 de $(basename "$file")…"
  actual=$(db_sha256 "$file")
  [[ $actual == "$expected" ]] \
    || die "somme de contrôle INCORRECTE pour $file (attendue $expected, obtenue $actual) — fichier corrompu ou tronqué"
  log "Somme de contrôle OK."
}

# Un dump au format custom commence par la signature « PGDMP ».
db_check_dump_magic() {
  local file=$1 magic
  magic=$(head -c 5 -- "$file" 2>/dev/null || true)
  [[ $magic == PGDMP ]] || die "$file n'est pas une archive pg_dump au format custom (-Fc)"
}

# Dernière sauvegarde (ordre chronologique = ordre lexicographique des noms).
db_latest_backup() {
  local dir=$1 prefix=$2 f latest=""
  for f in "$dir/${prefix}"_[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]T[0-9][0-9][0-9][0-9][0-9][0-9]Z.dump; do
    [[ -f $f ]] && latest=$f
  done
  printf '%s\n' "$latest"
}

db_human_size() {
  local bytes
  bytes=$(wc -c <"$1" | tr -d ' ')
  if (( bytes >= 1073741824 )); then
    printf '%s Gio\n' "$(( bytes / 1073741824 ))"
  elif (( bytes >= 1048576 )); then
    printf '%s Mio\n' "$(( bytes / 1048576 ))"
  elif (( bytes >= 1024 )); then
    printf '%s Kio\n' "$(( bytes / 1024 ))"
  else
    printf '%s octets\n' "$bytes"
  fi
}
