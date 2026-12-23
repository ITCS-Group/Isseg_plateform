#!/bin/sh
# Exécuté (ou « sourcé ») au démarrage du conteneur Moodle par l'entrypoint de
# l'image moodlehq/moodle-php-apache, qui lit /docker-entrypoint.d/*.sh.
#
# Pourquoi : Moodle compare l'hôte ET le port de chaque requête à son wwwroot
# (MOODLE_SITE_URL, ex. http://localhost:8090) et redirige toute requête qui
# ne correspond pas, appels de Web Service compris. Pour que le navigateur et
# le microservice moodle-service (qui partage l'espace réseau de ce conteneur,
# voir docker-compose.yml) utilisent la même adresse, Apache écoute aussi, à
# l'intérieur du conteneur, sur le port publié (MOODLE_APP_PORT).
#
# Pas de « exit » ni de « set -e » ici : le script peut être sourcé.

isseg_port="${MOODLE_APP_PORT:-8090}"

case "$isseg_port" in
  ''|*[!0-9]*)
    echo "isseg : MOODLE_APP_PORT invalide, Apache reste sur le port 80 seulement" >&2
    ;;
  80)
    ;;
  *)
    cat > /etc/apache2/conf-enabled/isseg-port.conf <<EOF
# Généré par /docker-entrypoint.d/10-isseg-port.sh, ne pas modifier.
Listen ${isseg_port}
<VirtualHost *:${isseg_port}>
    DocumentRoot /var/www/html
    ErrorLog \${APACHE_LOG_DIR}/error.log
    CustomLog \${APACHE_LOG_DIR}/access.log combined
</VirtualHost>
EOF
    echo "isseg : Apache écoute aussi sur le port ${isseg_port}"
    ;;
esac

unset isseg_port
