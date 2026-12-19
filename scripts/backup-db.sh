#!/usr/bin/env bash
# =============================================================================
# Sauvegarde de la base PostgreSQL de la plateforme ISSEG (pg_dump -Fc).
#
# - Nom horodaté en UTC : <préfixe>_AAAAMMJJTHHMMSSZ.dump + .sha256 à côté.
# - Écriture atomique : fichier temporaire caché puis renommage, pour qu'une
#   coupure de courant ne laisse jamais un faux fichier « complet ».
# - Rotation grand-père / père / fils : N quotidiennes, N hebdomadaires,
#   N mensuelles.
# Procédure complète : .claude/agent-devops.md
# =============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/db-common.sh
. "$SCRIPT_DIR/lib/db-common.sh"

usage() {
  cat <<'EOF'
Usage : scripts/backup-db.sh [options]

Sauvegarde la base PostgreSQL (pg_dump au format custom) dans BACKUP_DIR,
écrit la somme de contrôle SHA-256 à côté puis applique la rotation.

Options :
  --docker             Exécuter pg_dump dans le conteneur (docker compose exec)
                       — mode par défaut.
  --local              Utiliser les outils PostgreSQL installés sur l'hôte.
  --dir DIR            Répertoire cible (défaut : BACKUP_DIR, sinon ./backups
                       à la racine du dépôt).
  --keep-daily N       Nombre de sauvegardes quotidiennes conservées (défaut 7).
  --keep-weekly N      Nombre de sauvegardes hebdomadaires conservées (défaut 4).
  --keep-monthly N     Nombre de sauvegardes mensuelles conservées (défaut 6).
  --no-rotate          Ne supprimer aucune ancienne sauvegarde.
  --rotate-only        Appliquer seulement la rotation, sans nouvelle sauvegarde
                       (aucune connexion à la base).
  --env-file FICHIER   Charger les variables depuis ce fichier (interprété
                       comme du shell : fichier de confiance, chmod 600).
  -h, --help           Afficher cette aide.

Variables d'environnement (les options priment) :
  BACKUP_MODE              docker | local (défaut : docker)
  BACKUP_DIR               répertoire cible
  BACKUP_PREFIX            préfixe des fichiers (défaut : isseg)
  BACKUP_KEEP_DAILY        défaut 7
  BACKUP_KEEP_WEEKLY       défaut 4
  BACKUP_KEEP_MONTHLY      défaut 6
  BACKUP_COMPOSE_SERVICE   service compose PostgreSQL (défaut : postgres)
  BACKUP_COMPOSE_DIR       répertoire du projet compose (défaut : racine du dépôt)
  BACKUP_COMPOSE_CMD       commande compose (défaut : docker compose, sinon docker-compose)
  Connexion, mode local : DATABASE_URL, ou PGHOST/PGPORT/PGUSER/PGPASSWORD/
                          PGDATABASE, ou POSTGRES_USER/POSTGRES_PASSWORD/POSTGRES_DB.
  Connexion, mode docker : POSTGRES_USER/POSTGRES_DB, sinon DATABASE_URL, sinon
                          les variables du conteneur.

Codes de sortie : 0 succès, 1 échec (rien n'est laissé à moitié écrit),
                  2 erreur d'utilisation.
EOF
}

# --- Arguments -----------------------------------------------------------------

cli_mode="" cli_dir="" cli_daily="" cli_weekly="" cli_monthly=""
env_file="" rotate=1 rotate_only=0

while (( $# > 0 )); do
  case $1 in
    --docker) cli_mode=docker ;;
    --local) cli_mode=local ;;
    --dir) [[ $# -ge 2 ]] || usage_error "--dir attend un répertoire"; cli_dir=$2; shift ;;
    --dir=*) cli_dir=${1#*=} ;;
    --keep-daily) [[ $# -ge 2 ]] || usage_error "--keep-daily attend un nombre"; cli_daily=$2; shift ;;
    --keep-daily=*) cli_daily=${1#*=} ;;
    --keep-weekly) [[ $# -ge 2 ]] || usage_error "--keep-weekly attend un nombre"; cli_weekly=$2; shift ;;
    --keep-weekly=*) cli_weekly=${1#*=} ;;
    --keep-monthly) [[ $# -ge 2 ]] || usage_error "--keep-monthly attend un nombre"; cli_monthly=$2; shift ;;
    --keep-monthly=*) cli_monthly=${1#*=} ;;
    --no-rotate) rotate=0 ;;
    --rotate-only) rotate_only=1 ;;
    --env-file) [[ $# -ge 2 ]] || usage_error "--env-file attend un fichier"; env_file=$2; shift ;;
    --env-file=*) env_file=${1#*=} ;;
    -h|--help) usage; exit 0 ;;
    *) usage_error "option inconnue : $1" ;;
  esac
  shift
done

if [[ -n $env_file ]]; then
  db_load_env_file "$env_file"
fi

MODE=${cli_mode:-${BACKUP_MODE:-docker}}
BACKUP_DIR=${cli_dir:-${BACKUP_DIR:-$DB_COMMON_REPO_ROOT/backups}}
PREFIX=${BACKUP_PREFIX:-isseg}
KEEP_DAILY=${cli_daily:-${BACKUP_KEEP_DAILY:-7}}
KEEP_WEEKLY=${cli_weekly:-${BACKUP_KEEP_WEEKLY:-4}}
KEEP_MONTHLY=${cli_monthly:-${BACKUP_KEEP_MONTHLY:-6}}

[[ $MODE == docker || $MODE == local ]] || usage_error "BACKUP_MODE invalide : '$MODE' (docker ou local)"
[[ $PREFIX =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]] || usage_error "BACKUP_PREFIX invalide : '$PREFIX'"
db_require_uint "--keep-daily / BACKUP_KEEP_DAILY" "$KEEP_DAILY"
db_require_uint "--keep-weekly / BACKUP_KEEP_WEEKLY" "$KEEP_WEEKLY"
db_require_uint "--keep-monthly / BACKUP_KEEP_MONTHLY" "$KEEP_MONTHLY"
if (( rotate_only && !rotate )); then
  usage_error "--rotate-only et --no-rotate sont incompatibles"
fi

# --- Nettoyage en cas d'interruption ------------------------------------------

TMP_DUMP="" TMP_SUM="" LOCK_DIR=""

cleanup() {
  local status=$?
  if [[ -n $TMP_DUMP ]]; then rm -f -- "$TMP_DUMP"; fi
  if [[ -n $TMP_SUM ]]; then rm -f -- "$TMP_SUM"; fi
  if [[ -n $LOCK_DIR ]]; then rm -rf -- "$LOCK_DIR"; fi
  if (( status != 0 )); then
    log "Échec (code $status) : aucune sauvegarde partielle n'a été conservée."
  fi
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# Verrou par répertoire (mkdir est atomique) : empêche deux sauvegardes
# simultanées dans le même répertoire. Un verrou laissé par un processus mort
# (coupure de courant) est repris.
acquire_lock() {
  local lock="$BACKUP_DIR/.backup-db.lock" pid=""
  if ! mkdir -- "$lock" 2>/dev/null; then
    pid=$(cat -- "$lock/pid" 2>/dev/null || true)
    if [[ -n $pid ]] && kill -0 "$pid" 2>/dev/null; then
      die "une sauvegarde est déjà en cours dans $BACKUP_DIR (PID $pid)"
    fi
    warn "verrou orphelin trouvé (PID ${pid:-inconnu}), repris"
    rm -rf -- "$lock"
    mkdir -- "$lock" || die "impossible de créer le verrou $lock"
  fi
  LOCK_DIR=$lock
  printf '%s\n' "$$" >"$lock/pid"
}

# Restes d'une exécution interrompue (le verrou garantit qu'aucune autre
# sauvegarde n'est en cours).
remove_stale_partials() {
  local f
  for f in "$BACKUP_DIR/.${PREFIX}_"*.partial; do
    if [[ -f $f ]]; then
      warn "fichier temporaire d'une sauvegarde interrompue supprimé : $(basename "$f")"
      rm -f -- "$f"
    fi
  done
}

flush_to_disk() {
  sync -- "$@" 2>/dev/null || sync
}

# --- Sauvegarde ----------------------------------------------------------------

do_backup() {
  local stamp name final hash
  db_setup_connection "$MODE"

  stamp=$(date -u +%Y%m%dT%H%M%SZ)
  name="${PREFIX}_${stamp}.dump"
  final="$BACKUP_DIR/$name"
  [[ ! -e $final ]] || die "$final existe déjà"

  TMP_DUMP="$BACKUP_DIR/.${name}.partial"
  TMP_SUM="$BACKUP_DIR/.${name}.sha256.partial"

  log "Sauvegarde de la base '$DB_NAME' (mode $DB_MODE) vers $final"
  # --lock-wait-timeout : ne jamais rester bloqué derrière un verrou de table.
  if ! db_run pg_dump --format=custom --no-password --lock-wait-timeout=300s \
        --dbname="$DB_NAME" >"$TMP_DUMP"; then
    die "pg_dump a échoué (base '$DB_NAME', mode $DB_MODE) — voir les messages ci-dessus"
  fi
  [[ -s $TMP_DUMP ]] || die "pg_dump n'a rien produit"
  db_check_dump_magic "$TMP_DUMP"

  # Relecture complète de la table des matières : détecte une archive tronquée.
  if ! db_run pg_restore --list <"$TMP_DUMP" >/dev/null; then
    die "l'archive produite est illisible par pg_restore"
  fi

  flush_to_disk "$TMP_DUMP"
  hash=$(db_sha256 "$TMP_DUMP")
  printf '%s  %s\n' "$hash" "$name" >"$TMP_SUM"
  flush_to_disk "$TMP_SUM"

  # Somme de contrôle d'abord : un .dump présent a toujours son .sha256.
  mv -f -- "$TMP_SUM" "$final.sha256"
  TMP_SUM=""
  mv -f -- "$TMP_DUMP" "$final"
  TMP_DUMP=""
  flush_to_disk "$BACKUP_DIR"

  log "Sauvegarde terminée : $name ($(db_human_size "$final"), SHA-256 $hash)"
}

# --- Rotation ------------------------------------------------------------------

# Nombre de jours depuis le 01/01/1970 (calendrier grégorien), sans dépendre
# de `date -d` (absent de certaines distributions minimales).
days_from_civil() {
  local y=$((10#$1)) m=$((10#$2)) d=$((10#$3)) era yoe mp doy doe
  if (( m <= 2 )); then y=$((y - 1)); fi
  era=$(( y / 400 ))
  yoe=$(( y - era * 400 ))
  mp=$(( (m + 9) % 12 ))
  doy=$(( (153 * mp + 2) / 5 + d - 1 ))
  doe=$(( yoe * 365 + yoe / 4 - yoe / 100 + doy ))
  printf '%s\n' "$(( era * 146097 + doe - 719468 ))"
}

# Conserve, de la plus récente à la plus ancienne :
#   - la dernière sauvegarde de chacun des KEEP_DAILY derniers jours couverts ;
#   - la dernière de chacune des KEEP_WEEKLY dernières semaines (lundi-dimanche) ;
#   - la dernière de chacun des KEEP_MONTHLY derniers mois ;
#   - toujours la plus récente.
# Seuls les fichiers au format exact <préfixe>_AAAAMMJJTHHMMSSZ.dump sont
# concernés ; tout autre fichier du répertoire est ignoré.
rotate_backups() {
  local -a files=()
  local f
  for f in "$BACKUP_DIR/${PREFIX}"_[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]T[0-9][0-9][0-9][0-9][0-9][0-9]Z.dump; do
    if [[ -f $f ]]; then files+=("$f"); fi
  done
  local total=${#files[@]}
  if (( total == 0 )); then
    log "Rotation : aucune sauvegarde dans $BACKUP_DIR"
    return 0
  fi

  local -A seen_day=() seen_week=() seen_month=()
  local n_day=0 n_week=0 n_month=0 n_deleted=0 i keep base stamp y mo d day_key week_key month_key
  for (( i = total - 1; i >= 0; i-- )); do
    f=${files[i]}
    base=${f##*/}
    stamp=${base#"${PREFIX}_"}
    y=${stamp:0:4} mo=${stamp:4:2} d=${stamp:6:2}
    day_key=$y$mo$d
    month_key=$y$mo
    # Le 01/01/1970 est un jeudi : (jours + 3) / 7 change chaque lundi.
    week_key=$(( ($(days_from_civil "$y" "$mo" "$d") + 3) / 7 ))
    keep=0
    if (( i == total - 1 )); then keep=1; fi
    if [[ -z ${seen_day[$day_key]+x} ]] && (( n_day < KEEP_DAILY )); then
      seen_day[$day_key]=1; n_day=$((n_day + 1)); keep=1
    fi
    if [[ -z ${seen_week[$week_key]+x} ]] && (( n_week < KEEP_WEEKLY )); then
      seen_week[$week_key]=1; n_week=$((n_week + 1)); keep=1
    fi
    if [[ -z ${seen_month[$month_key]+x} ]] && (( n_month < KEEP_MONTHLY )); then
      seen_month[$month_key]=1; n_month=$((n_month + 1)); keep=1
    fi
    if (( !keep )); then
      log "Rotation : suppression de $base"
      rm -f -- "$f" "$f.sha256"
      n_deleted=$((n_deleted + 1))
    fi
  done
  log "Rotation : $((total - n_deleted)) sauvegarde(s) conservée(s), $n_deleted supprimée(s) (quotidiennes $KEEP_DAILY, hebdomadaires $KEEP_WEEKLY, mensuelles $KEEP_MONTHLY)"
}

# --- Programme principal -------------------------------------------------------

# Les sauvegardes contiennent des données personnelles : lisibles par le seul
# propriétaire.
umask 077
mkdir -p -- "$BACKUP_DIR" || die "impossible de créer $BACKUP_DIR"
[[ -w $BACKUP_DIR ]] || die "répertoire non accessible en écriture : $BACKUP_DIR"
BACKUP_DIR=$(cd "$BACKUP_DIR" && pwd)

acquire_lock
remove_stale_partials

if (( !rotate_only )); then
  do_backup
fi
if (( rotate )); then
  rotate_backups
fi
