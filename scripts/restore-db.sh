#!/usr/bin/env bash
# =============================================================================
# Restauration d'une sauvegarde PostgreSQL de la plateforme ISSEG.
#
# Garde-fous :
#   - la somme de contrôle SHA-256 (.sha256) doit exister et correspondre ;
#   - la base cible doit être nommée explicitement (--target-db) ;
#   - la confirmation explicite --yes est obligatoire ;
#   - restauration en une seule transaction : une coupure ou une erreur en
#     cours de route annule tout, la base reste dans son état antérieur.
# Toujours restaurer d'abord sur une base de test (--create-db).
# Procédure complète : .claude/agent-devops.md
# =============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/db-common.sh
. "$SCRIPT_DIR/lib/db-common.sh"

usage() {
  cat <<'EOF'
Usage : scripts/restore-db.sh --target-db BASE --yes [options] FICHIER.dump

Restaure FICHIER.dump (produit par backup-db.sh) dans la base BASE avec
pg_restore --clean --if-exists, après vérification de FICHIER.dump.sha256.

RECOMMANDATION : restaurer d'abord dans une base de test, par exemple
  scripts/restore-db.sh --target-db isseg_restore_test --create-db --yes FICHIER.dump
puis contrôler les données avant de toucher à la base de production.

Options obligatoires :
  --target-db BASE     Base cible, nommée explicitement (jamais déduite).
  --yes                Confirmation explicite : les objets de la base cible
                       présents dans la sauvegarde seront supprimés puis recréés.

Options :
  --create-db          Créer la base cible si elle n'existe pas.
  --docker             Exécuter pg_restore dans le conteneur (défaut).
  --local              Utiliser les outils PostgreSQL installés sur l'hôte.
  --env-file FICHIER   Charger les variables depuis ce fichier (shell, chmod 600).
  -h, --help           Afficher cette aide.

Connexion : mêmes variables que backup-db.sh (BACKUP_MODE, DATABASE_URL,
PG*, POSTGRES_*, BACKUP_COMPOSE_*). Le nom de base de DATABASE_URL n'est
jamais utilisé comme cible : seul --target-db compte.

Codes de sortie : 0 succès, 1 échec (base cible inchangée), 2 erreur d'utilisation.
EOF
}

cli_mode="" env_file="" target_db="" confirmed=0 create_db=0 dump_file=""

while (( $# > 0 )); do
  case $1 in
    --target-db) [[ $# -ge 2 ]] || usage_error "--target-db attend un nom de base"; target_db=$2; shift ;;
    --target-db=*) target_db=${1#*=} ;;
    --yes) confirmed=1 ;;
    --create-db) create_db=1 ;;
    --docker) cli_mode=docker ;;
    --local) cli_mode=local ;;
    --env-file) [[ $# -ge 2 ]] || usage_error "--env-file attend un fichier"; env_file=$2; shift ;;
    --env-file=*) env_file=${1#*=} ;;
    -h|--help) usage; exit 0 ;;
    --) shift; break ;;
    -*) usage_error "option inconnue : $1" ;;
    *)
      [[ -z $dump_file ]] || usage_error "un seul fichier de sauvegarde à la fois"
      dump_file=$1
      ;;
  esac
  shift
done
if (( $# > 0 )); then
  [[ -z $dump_file && $# -eq 1 ]] || usage_error "un seul fichier de sauvegarde à la fois"
  dump_file=$1
fi

[[ -n $dump_file ]] || usage_error "fichier de sauvegarde manquant"
[[ -n $target_db ]] || usage_error "base cible manquante : --target-db BASE est obligatoire (restaurer d'abord sur une base de test)"
db_require_identifier "--target-db" "$target_db"
if (( !confirmed )); then
  usage_error "confirmation manquante : ajouter --yes pour restaurer dans '$target_db' (ses objets seront remplacés)"
fi

if [[ -n $env_file ]]; then
  db_load_env_file "$env_file"
fi
MODE=${cli_mode:-${BACKUP_MODE:-docker}}

# 1. Intégrité du fichier, avant toute connexion.
db_verify_checksum "$dump_file"
db_check_dump_magic "$dump_file"

# 2. Connexion et base cible.
db_setup_connection "$MODE"
app_db=$DB_NAME

if db_database_exists "$target_db"; then
  log "Base cible '$target_db' trouvée."
elif (( create_db )); then
  log "Création de la base cible '$target_db'…"
  db_run createdb --no-password "$target_db" || die "impossible de créer la base '$target_db'"
else
  die "la base '$target_db' n'existe pas (ajouter --create-db pour une restauration de test)"
fi

if [[ $target_db == "$app_db" ]]; then
  warn "la cible '$target_db' est la base utilisée par l'application."
  warn "Arrêter l'API et le worker avant de continuer (docker compose stop api worker)"
  warn "et disposer d'une sauvegarde récente de l'état actuel (scripts/backup-db.sh)."
  warn "Démarrage dans 10 secondes — Ctrl+C pour annuler."
  sleep 10
fi

# 3. Restauration. --single-transaction : tout ou rien. --no-owner et
# --no-privileges : les objets appartiennent au rôle qui restaure, ce qui
# permet de restaurer sur un autre serveur avec un autre utilisateur.
log "Restauration de $(basename "$dump_file") dans '$target_db' (mode $DB_MODE)…"
if ! db_run pg_restore --no-password --clean --if-exists --no-owner --no-privileges \
      --single-transaction --exit-on-error --dbname="$target_db" <"$dump_file"; then
  die "pg_restore a échoué : la transaction a été annulée, '$target_db' est inchangée"
fi

# pg_restore ne restaure pas les statistiques de l'optimiseur.
log "Mise à jour des statistiques (ANALYZE)…"
db_run psql -X -q -v ON_ERROR_STOP=1 --no-password -d "$target_db" -c "ANALYZE" >/dev/null \
  || warn "ANALYZE a échoué (sans incidence sur les données restaurées)"

log "Restauration terminée dans '$target_db'."
log "À faire : contrôler les données (connexion, quelques écrans), puis relancer l'API."
