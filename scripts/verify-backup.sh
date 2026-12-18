#!/usr/bin/env bash
# =============================================================================
# Test de restauration d'une sauvegarde PostgreSQL de la plateforme ISSEG.
#
# Restaure la sauvegarde dans une base TEMPORAIRE (jamais la base de
# l'application), compte quelques tables, puis supprime la base temporaire.
# À lancer au moins une fois par mois (voir .claude/agent-devops.md) : une
# sauvegarde jamais restaurée n'est pas une sauvegarde.
# =============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/db-common.sh
. "$SCRIPT_DIR/lib/db-common.sh"

usage() {
  cat <<'EOF'
Usage : scripts/verify-backup.sh [options] [FICHIER.dump]

Vérifie la somme de contrôle de FICHIER.dump (par défaut : la sauvegarde la
plus récente de BACKUP_DIR), le restaure dans une base temporaire, compte
quelques tables puis supprime la base temporaire. La base de l'application
n'est jamais modifiée.

Options :
  --docker             Exécuter les outils dans le conteneur (défaut).
  --local              Utiliser les outils PostgreSQL installés sur l'hôte.
  --dir DIR            Répertoire où chercher la dernière sauvegarde
                       (défaut : BACKUP_DIR, sinon ./backups).
  --keep-db            Ne pas supprimer la base temporaire (inspection manuelle ;
                       penser à la supprimer ensuite avec dropdb).
  --env-file FICHIER   Charger les variables depuis ce fichier (shell, chmod 600).
  -h, --help           Afficher cette aide.

Variables d'environnement :
  VERIFY_TABLES      tables comptées (défaut : "Utilisateur Role AuditLog Etudiant")
  VERIFY_DB_PREFIX   préfixe de la base temporaire (défaut : isseg_verify)
  BACKUP_PREFIX      préfixe des fichiers de sauvegarde (défaut : isseg)
  + variables de connexion de backup-db.sh (BACKUP_MODE, DATABASE_URL, PG*,
    POSTGRES_*, BACKUP_COMPOSE_*). Le rôle utilisé doit pouvoir créer une base.

Le résultat est ajouté à verification.log, à côté du fichier vérifié.

Codes de sortie : 0 restauration de test réussie, 1 échec, 2 erreur d'utilisation.
EOF
}

cli_mode="" cli_dir="" env_file="" keep_db=0 dump_file=""

while (( $# > 0 )); do
  case $1 in
    --docker) cli_mode=docker ;;
    --local) cli_mode=local ;;
    --dir) [[ $# -ge 2 ]] || usage_error "--dir attend un répertoire"; cli_dir=$2; shift ;;
    --dir=*) cli_dir=${1#*=} ;;
    --keep-db) keep_db=1 ;;
    --env-file) [[ $# -ge 2 ]] || usage_error "--env-file attend un fichier"; env_file=$2; shift ;;
    --env-file=*) env_file=${1#*=} ;;
    -h|--help) usage; exit 0 ;;
    -*) usage_error "option inconnue : $1" ;;
    *)
      [[ -z $dump_file ]] || usage_error "un seul fichier de sauvegarde à la fois"
      dump_file=$1
      ;;
  esac
  shift
done

if [[ -n $env_file ]]; then
  db_load_env_file "$env_file"
fi
MODE=${cli_mode:-${BACKUP_MODE:-docker}}
BACKUP_DIR=${cli_dir:-${BACKUP_DIR:-$DB_COMMON_REPO_ROOT/backups}}
PREFIX=${BACKUP_PREFIX:-isseg}
TABLES=${VERIFY_TABLES:-Utilisateur Role AuditLog Etudiant}
DB_PREFIX=${VERIFY_DB_PREFIX:-isseg_verify}

read -r -a table_list <<<"$TABLES"
for t in "${table_list[@]}"; do
  db_require_identifier "table de VERIFY_TABLES" "$t"
done

if [[ -z $dump_file ]]; then
  [[ -d $BACKUP_DIR ]] || die "répertoire de sauvegarde introuvable : $BACKUP_DIR"
  dump_file=$(db_latest_backup "$BACKUP_DIR" "$PREFIX")
  [[ -n $dump_file ]] || die "aucune sauvegarde ${PREFIX}_*.dump dans $BACKUP_DIR"
fi
REPORT_LOG="$(dirname "$dump_file")/verification.log"

TEMP_DB="${DB_PREFIX}_$(date -u +%Y%m%d%H%M%S)_$$"
db_require_identifier "nom de base temporaire" "$TEMP_DB"

TEMP_CREATED=0
SUMMARY=""

record_result() {
  local result=$1
  if [[ -w $(dirname "$REPORT_LOG") ]]; then
    printf '%s %s %s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$result" \
      "$(basename "$dump_file")" "$SUMMARY" >>"$REPORT_LOG" || true
  fi
}

cleanup() {
  local status=$?
  if (( TEMP_CREATED )); then
    if (( keep_db )); then
      log "Base temporaire conservée : '$TEMP_DB' (à supprimer avec dropdb)."
    else
      log "Suppression de la base temporaire '$TEMP_DB'…"
      db_run dropdb --no-password --if-exists "$TEMP_DB" \
        || warn "suppression impossible : supprimer manuellement la base '$TEMP_DB'"
    fi
  fi
  if (( status != 0 )); then
    record_result ECHEC
    log "Test de restauration en ÉCHEC (code $status)."
  fi
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# 1. Intégrité du fichier.
db_verify_checksum "$dump_file"
db_check_dump_magic "$dump_file"

# 2. Base temporaire.
db_setup_connection "$MODE"
[[ $TEMP_DB != "$DB_NAME" ]] || die "la base temporaire ne peut pas être la base de l'application"
if db_database_exists "$TEMP_DB"; then
  die "la base temporaire '$TEMP_DB' existe déjà"
fi
log "Création de la base temporaire '$TEMP_DB'…"
db_run createdb --no-password "$TEMP_DB" || die "impossible de créer '$TEMP_DB' (le rôle '$DB_USER' a-t-il le droit CREATEDB ?)"
TEMP_CREATED=1

# 3. Restauration à blanc.
log "Restauration de test de $(basename "$dump_file")…"
if ! db_run pg_restore --no-password --no-owner --no-privileges \
      --single-transaction --exit-on-error --dbname="$TEMP_DB" <"$dump_file"; then
  die "pg_restore a échoué : la sauvegarde n'est PAS restaurable"
fi

# 4. Contrôles.
table_count=$(db_query "$TEMP_DB" "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'")
log "Tables restaurées dans le schéma public : $table_count"
(( table_count > 0 )) || die "aucune table restaurée"
SUMMARY="tables=$table_count"

if [[ $(db_query "$TEMP_DB" "SELECT to_regclass('public._prisma_migrations') IS NOT NULL") == t ]]; then
  migrations=$(db_query "$TEMP_DB" "SELECT count(*) FROM public._prisma_migrations WHERE finished_at IS NOT NULL")
  log "Migrations Prisma appliquées : $migrations"
  SUMMARY="$SUMMARY migrations=$migrations"
else
  warn "table _prisma_migrations absente : sauvegarde d'une autre base ?"
  SUMMARY="$SUMMARY migrations=absente"
fi

for t in "${table_list[@]}"; do
  if [[ $(db_query "$TEMP_DB" "SELECT to_regclass('public.\"$t\"') IS NOT NULL") == t ]]; then
    rows=$(db_query "$TEMP_DB" "SELECT count(*) FROM public.\"$t\"")
    log "  $t : $rows ligne(s)"
    SUMMARY="$SUMMARY $t=$rows"
  else
    warn "  table $t absente de la sauvegarde"
    SUMMARY="$SUMMARY $t=absente"
  fi
done

record_result OK
log "Test de restauration RÉUSSI : $(basename "$dump_file") est restaurable."
