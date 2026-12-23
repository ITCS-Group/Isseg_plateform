<?php
// Configuration Moodle — écrite à la main pour ISSEG, à partir de
// config-dist.php (source officielle Moodle 4.5, PAS le
// config.docker-template.php de moodlehq/moodle-docker, qui est taillé
// pour leur CI : debug affiché, politique de mot de passe désactivée,
// SMTP mocké, Behat/PHPUnit — rien de tout ça n'a sa place ici).
//
// Toutes les valeurs de connexion viennent des variables d'environnement
// du conteneur (voir docker-compose.yml + .env, jamais commité).

unset($CFG);
global $CFG;
$CFG = new stdClass();

// ── 1. Base de données ──────────────────────────────────────────────────
$CFG->dbtype    = 'pgsql';
$CFG->dblibrary = 'native';
$CFG->dbhost    = getenv('MOODLE_DB_HOST');
$CFG->dbname    = getenv('MOODLE_DB_NAME');
$CFG->dbuser    = getenv('MOODLE_DB_USER');
$CFG->dbpass    = getenv('MOODLE_DB_PASSWORD');
$CFG->prefix    = 'mdl_';
// Chiffrement de la connexion (sslmode PostgreSQL) : MOODLE_DB_SSLMODE parmi
// disable, prefer, require, verify-full (liste acceptée par le pilote pgsql de
// Moodle). Sans valeur : 'disable' pour le conteneur local « moodle-db » de
// docker-compose.yml (réseau Docker interne, sans SSL), 'require' pour toute
// autre base (Supabase, Neon : SSL forcé sans vérification de la CA, valeur
// documentée dans config-dist.php). Une valeur inconnue retombe sur 'require'.
// PAS de dbcollation ici : ce réglage est spécifique à MySQL, config-dist.php
// dit explicitement de le retirer pour les autres bases.
$isseg_sslmode = getenv('MOODLE_DB_SSLMODE')
    ?: ($CFG->dbhost === 'moodle-db' ? 'disable' : 'require');
if (!in_array($isseg_sslmode, ['disable', 'prefer', 'require', 'verify-full'], true)) {
    $isseg_sslmode = 'require';
}
$CFG->dboptions = [
    'dbport' => getenv('MOODLE_DB_PORT') ?: '5432',
    'ssl' => $isseg_sslmode,
];
unset($isseg_sslmode);

// ── 2. Adresse du site ──────────────────────────────────────────────────
// URL complète (avec schéma et port) — voir MOODLE_SITE_URL dans .env.example.
$CFG->wwwroot = getenv('MOODLE_SITE_URL');

// ── 3. Emplacement des fichiers de données ──────────────────────────────
// Hors du docroot (/var/www/html) par exigence de sécurité Moodle —
// volume Docker dédié, voir docker-compose.yml.
$CFG->dataroot = '/var/www/moodledata';
$CFG->routerconfigured = false; // valeur par défaut Moodle 4.5

// ── 3 bis. Envoi des e-mails ────────────────────────────────────────────
// Moodle exige un serveur SMTP joignable, même pour inscrire quelqu'un à un
// cours : sans lui, enrol_manual_enrol_users échoue sur « Message was not
// sent » (message de bienvenue), et la synchronisation ISSEG avec. Valeurs
// lues dans l'environnement (docker-compose.yml : Mailpit en développement).
// Renseignées ici, elles s'imposent et ne sont plus modifiables dans
// l'administration de Moodle ; MOODLE_SMTP_HOSTS vide = réglage de
// l'administration (Server → Email → Outgoing mail configuration).
if (getenv('MOODLE_SMTP_HOSTS')) {
    $CFG->smtphosts = getenv('MOODLE_SMTP_HOSTS');          // hôte:port
    $CFG->smtpsecure = getenv('MOODLE_SMTP_SECURE') ?: '';  // '', 'ssl' ou 'tls'
    $CFG->smtpuser = getenv('MOODLE_SMTP_USER') ?: '';
    $CFG->smtppass = getenv('MOODLE_SMTP_PASSWORD') ?: '';  // secret, jamais committé
    $CFG->smtpauthtype = 'LOGIN';
}
if (getenv('MOODLE_NOREPLY_ADDRESS')) {
    $CFG->noreplyaddress = getenv('MOODLE_NOREPLY_ADDRESS');
}

// ── 4. Permissions des nouveaux répertoires ─────────────────────────────
$CFG->directorypermissions = 02777; // valeur par défaut officielle

require_once(__DIR__ . '/lib/setup.php'); // Do not edit

// There is no php closing tag in this file, it is intentional because it
// prevents trailing whitespace problems!
