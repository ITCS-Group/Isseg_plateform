# Installation de l'application Moodle (LMS)

Ce document couvre l'installation de **l'application Moodle elle-même**
(le LMS) — à ne pas confondre avec `services/moodle-service/`, notre
microservice NestJS de synchronisation qui s'y connectera plus tard. Le
`config.php` de Moodle vit dans `services/moodle-service/moodle-app/`, le
code source cloné dans `moodle-app/moodle-src/` (ignoré par git). Les
conteneurs sont décrits dans le `docker-compose.yml` **racine** (services
`moodle`, `moodle-cron` et `moodle-service`, rangés dans des profils), avec
les autres services de la plateforme : un seul fichier, un seul `.env`.

Chantier purement infrastructure : aucune donnée métier, aucun mapping
Moodle↔ISSEG, aucun cours ni donnée de test ne sont créés ici. L'objectif est
une installation Moodle **vide et fonctionnelle**, prête à être configurée
plus tard une fois les entretiens Moodle réalisés.

## Prérequis vérifiés

- **Version Moodle** : 4.5 (LTS) — support sécurité jusqu'à octobre 2027.
  (La prochaine LTS, 5.3, sort le 5 octobre 2026 avec PostgreSQL 16 minimum —
  à réévaluer si ce chantier est repris après cette date.)
- **PostgreSQL** : version 13 minimum (Moodle 4.5). Neon supporte largement
  cette plage de versions.
- **Encodage** : UTF8 (standard Neon, rien à configurer côté base).
- **Extensions PostgreSQL** : **aucune n'est requise par Moodle**
  (vérifié sur la documentation officielle). `pgcrypto` n'est pas un
  prérequis — Neon l'autorise de toute façon si un besoin futur apparaît.

## Pourquoi ce n'est pas un simple `docker compose up` avec une image "tout-en-un"

Deux fausses pistes explorées et abandonnées avant l'approche actuelle —
gardées ici pour ne pas les retenter sans raison :

1. **`bitnami/moodle`** (image applicative complète, un seul conteneur) :
   **n'est plus disponible gratuitement sur Docker Hub depuis 2025**
   (passée en abonnement commercial "Bitnami Secure Images"). Une version de
   secours existe (`bitnamilegacy/moodle:4.5.4`) mais Bitnami la qualifie
   eux-mêmes de dépréciée : *"no longer updated (...) may be removed in the
   future"* — pas une base saine pour une infra censée durer.

2. **`moodlehq/moodle-docker`** (l'outillage CI officiel de Moodle HQ) :
   PostgreSQL y est bien supporté et documenté (`MOODLE_DOCKER_DB=pgsql`),
   mais en y regardant de plus près (`config.docker-template.php` du
   projet), leur `$CFG->dbhost` est **codé en dur à `'db'`** — aucun
   mécanisme prévu pour pointer vers une base externe comme Neon. Et ce
   template est taillé pour leur suite de tests (Behat/PHPUnit), pas pour
   une vraie installation : `debugdisplay=1`, `passwordpolicy=0`,
   identifiants de dev en dur, SMTP mocké (`mailpit`).

**Approche retenue** : l'image `moodlehq/moodle-php-apache` **seule**
(PHP + Apache officiels Moodle HQ, gratuite et pérenne — c'est la même image
que moodle-docker utilise en interne, sans tout son outillage CI autour) +
le code source Moodle cloné séparément + **notre propre `config.php`**,
écrit à la main à partir du vrai `config-dist.php` officiel de Moodle (pas
du template CI), sans rien de Behat/PHPUnit/debug/SMTP mocké.

Concrètement, ça veut dire une étape en plus par rapport à un conteneur
"tout-en-un" : **cloner le code source Moodle sur le disque avant de
démarrer le conteneur** (voir étape 3 ci-dessous) — c'est normal, ce n'est
pas une erreur de manipulation.

## 1. Base de données de Moodle

Moodle a **sa propre base**, distincte de celle de la plateforme (jamais le
schéma `isseg` ni la base de l'API).

### 1.0 En développement : base locale (par défaut)

Le profil `moodle` de `docker-compose.yml` démarre un PostgreSQL dédié,
`moodle-db`, sur le réseau Docker. C'est la base utilisée tant que
`MOODLE_DB_HOST` n'est pas renseigné dans le `.env` racine : seul
`MOODLE_DB_LOCALE_PASSWORD` est à définir. Rien d'autre à faire ici.

**Pourquoi pas Supabase en développement** : une page Moodle envoie des
dizaines de requêtes, l'installation des dizaines de milliers, une à une.
Mesuré le 23/12/2026 depuis un poste de Conakry vers un projet Supabase en
Irlande : **136 à 142 ms par requête**, soit environ 25 minutes pour le seul
noyau, environ 15 s par plugin (448 plugins) et plusieurs secondes par page.
Avec `moodle-db`, la latence est nulle.

Les options ci-dessous concernent la **production**, où le serveur Moodle
doit être hébergé dans la même région que la base. Pour les utiliser en
local, renseigner les `MOODLE_DB_*` dans `.env` **et**
`MOODLE_DATA_VOLUME=moodledata` (un volume `moodledata` par base : les
fichiers d'une installation ne doivent pas servir à une autre).

### 1.1 Projet Supabase dédié (option retenue le 22/12/2026)

Créer un **second projet Supabase**, réservé à Moodle, dans la même région
que l'hébergement prévu pour l'application Moodle (Moodle exécute des
centaines de requêtes par page : une base éloignée du serveur Moodle rend
chaque page lente).

1. **Avant toute installation, fermer l'API de données du projet.** Supabase
   expose le schéma `public` par son API REST, et Moodle y crée ses tables
   `mdl_*` (dont `mdl_user`, avec les mots de passe hachés). Dans le projet
   Moodle : *Project Settings → Data API* → désactiver l'API de données (ou
   retirer `public` des schémas exposés). Puis, dans le *SQL Editor* :
   ```sql
   REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
   REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
   ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
   ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
   ```
   Vérification après l'installation (étape 5) : la requête
   `SELECT count(*) FROM information_schema.role_table_grants WHERE grantee IN ('anon','authenticated') AND table_name LIKE 'mdl_%';`
   doit renvoyer 0.
2. **Connexion** : bouton *Connect* du projet → **Session pooler** (port
   5432). Ne pas prendre :
   - la *Direct connection* (`db.<ref>.supabase.co`), joignable seulement en
     IPv6, que Docker Desktop sous Windows ne gère généralement pas ;
   - le *Transaction pooler* (port 6543), qui casse les connexions
     persistantes que Moodle ouvre.
3. Reporter les valeurs **séparément** dans le `.env` racine (étape 2) :
   - `MOODLE_DB_HOST` : l'hôte seul, ex. `aws-0-eu-central-1.pooler.supabase.com`
     (sans `postgresql://`, sans identifiants, sans paramètres) ;
   - `MOODLE_DB_PORT=5432`, `MOODLE_DB_NAME=postgres` ;
   - `MOODLE_DB_USER` : `postgres.<ref-du-projet>` (le suffixe désigne le
     projet auprès du pooler) ;
   - `MOODLE_DB_PASSWORD` : le mot de passe de la base du projet Moodle
     (secret, jamais committé ; s'il contient `@`, `:` ou `/`, aucun
     encodage n'est nécessaire ici, la valeur n'étant pas une URL).
   La connexion est chiffrée (`config.php` : `require` par défaut pour toute
   base autre que `moodle-db`, voir `MOODLE_DB_SSLMODE`).

### 1.2 Neon (option d'origine)

Dans la console Neon, prendre la **Direct connection** (hôte sans
`-pooler`), base `moodleDb`, et reporter hôte, port, base, utilisateur et
mot de passe séparément dans le `.env` racine, comme ci-dessus.

## 2. Configurer l'environnement

Toutes les variables sont dans le `.env` **à la racine du dépôt** (copie de
`.env.example`, section « Application Moodle en conteneur ») :

```bash
cp .env.example .env   # si ce n'est pas déjà fait
# Renseigner MOODLE_DB_LOCALE_PASSWORD (base locale), ou les MOODLE_DB_* et
# MOODLE_DATA_VOLUME pour une base externe (étape 1), ainsi que
# MOODLE_ADMIN_USERNAME (en minuscules) et MOODLE_ADMIN_EMAIL.
```

Ne jamais committer ce `.env` (règle `.env` du `.gitignore` racine).
`MOODLE_APP_PORT` (8090 par défaut) et `MOODLE_SITE_URL`
(`http://localhost:8090`) doivent désigner le même port : Moodle n'accepte
que l'adresse de son `wwwroot`, il redirige toute autre requête (appels du
microservice compris).

## 3. Cloner le code source Moodle

```bash
cd services/moodle-service/moodle-app
git clone --depth 1 -b MOODLE_405_STABLE https://github.com/moodle/moodle.git moodle-src
```

`moodle-src/` (ou la valeur de `MOODLE_SRC_DIR` dans `.env` si différente)
est **volontairement ignoré par git** (`.gitignore` local à ce dossier) et par
Docker (`.dockerignore`) — c'est ~300 Mo de code dont le vrai dépôt
`moodle/moodle` est la source de vérité, pas nous. Moodle 4.5 accepte
PHP 8.1 à 8.3 : l'image `moodlehq/moodle-php-apache:8.2` convient.

Le conteneur ne lit pas ce dossier directement : servir les ~29 000 fichiers
de Moodle depuis un dossier Windows monté est très lent (mesuré le
23/12/2026 : environ 9 s par plugin à l'installation, contre 1 min 55 au
total depuis un volume Docker). Le service `moodle-src-init` reconstruit le
code dans le volume `moodle_src` à partir du seul `.git` du clone (12 s),
puis ne refait rien tant que le commit du clone ne change pas.

**Mise à jour de Moodle** : `git pull` dans `moodle-src`, puis recréer le
volume pour ne pas garder les fichiers retirés par la nouvelle version :

```bash
docker compose --profile moodle down
docker volume rm isseg_platform_moodle_src
docker compose --profile moodle up -d
docker compose exec -u www-data moodle php admin/cli/upgrade.php
```

## 4. Lancer le conteneur

Depuis la racine du dépôt :

```bash
docker pull --platform linux/amd64 moodlehq/moodle-php-apache:8.2   # une fois
docker compose --profile moodle up -d
docker compose logs -f moodle
```

- `moodle-src-init` : copie le code dans le volume `moodle_src` (voir § 3),
  puis s'arrête ; `moodle` attend qu'il ait réussi.
- `moodle-db` : base locale de Moodle (voir § 1.0), publiée sur
  `127.0.0.1:5433` pour l'inspecter avec un client PostgreSQL.

- `moodle` sert le code (Apache + PHP), sur
  `http://localhost:${MOODLE_APP_PORT:-8090}` ; il ne contient **aucune
  logique d'installation automatique** (contrairement à bitnami) et affiche
  une erreur tant que le schéma n'est pas installé (étape suivante).
- `moodle-cron` lance `admin/cli/cron.php` chaque minute (exigé par Moodle) ;
  ses erreurs avant l'installation sont sans conséquence.
- L'image est en `linux/amd64` : sur un Mac Apple Silicon, elle tourne en
  émulation, plus lentement.
- Apache écoute, dans le conteneur, sur le port publié
  (`docker/moodle/entrypoint.d/10-isseg-port.sh`) : c'est ce qui permet au
  microservice d'appeler Moodle à la même adresse que le navigateur.

## 5. Installer le schéma + créer le compte admin (CLI, mot de passe jetable)

`config.php` existe déjà (le nôtre, monté en volume) et pointe vers la
base configurée à l'étape 1 — il ne reste qu'à initialiser le schéma. Le script officiel
`admin/cli/install_database.php` fait les deux en une fois (schéma **et**
compte admin), sans passer par l'assistant web.

**Sur le mot de passe utilisé ici** : `install_database.php` n'accepte le
mot de passe admin QUE via l'argument `--adminpass` (vérifié dans son code
source — pas de lecture de variable d'environnement en alternative). Or
tout argument de ligne de commande est visible en clair, pendant
l'exécution du process, via `ps aux` / `/proc/<pid>/cmdline` /
`docker top isseg-moodle` — propriété inhérente à `execve()`, aucun
contournement possible côté script. On utilise donc ici un mot de passe
**jetable** — son
exposition transitoire est sans conséquence puisqu'il est immédiatement
remplacé à l'étape 6. Le vrai mot de passe définitif, lui, n'est **jamais**
passé en argument CLI.

```bash
# Depuis la racine du dépôt
set -a; source .env; set +a
docker compose exec -T -u www-data moodle php admin/cli/install_database.php \
  --agree-license \
  --fullname="ISSEG Moodle" \
  --shortname="ISSEGMoodle" \
  --adminuser="$MOODLE_ADMIN_USERNAME" \
  --adminpass="TempInstall-$(date +%s)!" \
  --adminemail="$MOODLE_ADMIN_EMAIL"
```

(`-u www-data` : le script l'exige explicitement — même utilisateur que le
process Apache. Le suffixe `$(date +%s)` évite juste de réutiliser un mot
de passe jetable identique d'une installation à l'autre, aucune autre
raison.)

**Vérification que le schéma est vraiment initialisé** (pas juste que le
conteneur tourne) : une vraie table Moodle doit exister dans la base,
ex. `mdl_config` :

```bash
psql "postgresql://<user>:<password>@<hôte>:5432/<base>?sslmode=require" \
  -c "SELECT COUNT(*) FROM mdl_config;"
```

## 6. Se connecter et définir le mot de passe définitif

1. `http://localhost:${MOODLE_APP_PORT:-8090}` — connexion avec
   `MOODLE_ADMIN_USERNAME` et le mot de passe **jetable** utilisé à
   l'étape 5 (celui qui apparaît dans la commande).
2. **Préférences → Changer le mot de passe** : définir ici le mot de passe
   définitif (à conserver dans un gestionnaire de mots de passe, pas dans
   `.env`) — c'est le seul endroit où il doit être saisi, jamais dans une
   commande CLI. Le mot de passe jetable devient alors invalide.

### ⚠️ Bug rencontré : nom d'utilisateur en majuscule = connexion impossible

Si `MOODLE_ADMIN_USERNAME` contient une majuscule (ex. `Administrateur`),
**la connexion échouera systématiquement** avec "Invalid login, please try
again", quel que soit le mot de passe — y compris juste après l'install.

**Cause** : `admin/cli/install_database.php` stocke le nom d'utilisateur
**tel quel** dans `mdl_user.username`, sans le forcer en minuscule. Mais
`authenticate_user_login()` (le code de connexion web) met systématiquement
le nom saisi en minuscule avant de comparer en base — une comparaison
stricte, jamais satisfaite si la valeur stockée a une majuscule. Confirmé en
isolant le problème via un script PHP direct (`authenticate_user_login()`
et `password_verify()` appelés hors HTTP) plutôt qu'en devinant depuis le
navigateur.

**Piège en plus** : `admin/cli/reset_password.php --username=Administrateur`
(avec la majuscule) ne trouve pas non plus la ligne existante — et au lieu
d'échouer proprement, **il crée un second compte** avec le nom en minuscule
(`administrateur`), qui n'est pas admin du site. Vérifier `mdl_config` clé
`siteadmins` pour confirmer quel id est le vrai admin avant toute correction.

**Correctif** : utiliser un `MOODLE_ADMIN_USERNAME` **entièrement en
minuscule** dans `.env` dès le départ. Si le problème survient quand même :

```sql
-- Vérifier qui est le vrai admin avant de toucher à quoi que ce soit :
SELECT value FROM mdl_config WHERE name = 'siteadmins';  -- id du vrai admin

-- Corriger la casse du vrai compte (remplacer <id> par l'id ci-dessus) :
UPDATE mdl_user SET username = lower(username) WHERE id = <id>;

-- Si reset_password.php a créé un doublon entre-temps, le supprimer
-- (vérifier d'abord qu'il n'a pas de rôle ni de référence ailleurs) :
DELETE FROM mdl_user WHERE username = '<doublon minuscule>' AND id != <id du vrai admin>;
```

Puis relancer `admin/cli/reset_password.php --username=<username minuscule>
--password=... --ignore-password-policy` pour fixer un mot de passe
fonctionnel, et se reconnecter normalement (étape 6).

## 6 bis. Serveur d'e-mail (obligatoire avant la synchronisation)

Moodle envoie un message de bienvenue à chaque inscription manuelle. S'il ne
peut pas l'envoyer, **l'inscription elle-même échoue** (« Message was not
sent ») : la synchronisation ISSEG inscrit donc des comptes et crée des cours,
mais n'inscrit personne. Constaté le 23/12/2026 sur une installation sans
SMTP.

- **Docker (développement)** : rien à faire. `docker-compose.yml` démarre
  Mailpit et `config.php` y envoie les e-mails de Moodle (`mailpit:1025`).
  Ils se lisent sur http://localhost:8025, rien ne sort de la machine.
- **Production** : renseigner `MOODLE_SMTP_HOSTS` (hôte:port),
  `MOODLE_SMTP_SECURE` (`tls` ou `ssl`), `MOODLE_SMTP_USER`,
  `MOODLE_SMTP_PASSWORD` et `MOODLE_NOREPLY_ADDRESS`. Renseignées,
  ces valeurs s'imposent : l'écran *Server → Email → Outgoing mail
  configuration* ne les modifie plus. Laisser `MOODLE_SMTP_HOSTS` vide pour
  régler le serveur dans cet écran à la place.

Vérification : *Site administration → Server → Email → Test outgoing mail
configuration*, puis lire le message dans Mailpit (ou la boîte du
destinataire).

## 6 ter. Passer Moodle en français (avant la synchronisation)

Le code source de Moodle ne contient que l'anglais ; les autres langues sont des
paquets à installer. Le faire **avant** la première synchronisation : les comptes
créés par le microservice prennent la langue par défaut du site à leur création.

1. *Site administration → General → Language → Language packs*
   (`/admin/tool/langimport/index.php`) : choisir **Français (fr)** dans la liste
   de droite, puis *Install selected language pack(s)*. L'installation est faite
   par la tâche planifiée (conteneur `moodle-cron`), une à deux minutes après.
2. *Site administration → General → Language → Language settings*
   (`/admin/settings.php?section=langsettings`) : *Default language* = Français.
3. *Site administration → General → Location → Location settings*
   (`/admin/settings.php?section=locationsettings`) : *Default timezone* =
   `Africa/Conakry`.
4. Comptes créés avant l'étape 2 : ils restent en anglais. Chacun se change sur
   `/user/language.php`, ou par l'administrateur sur `/user/language.php?id=<id>`.

Le paquet est enregistré dans `moodledata` (volume) : il survit à une recréation
des conteneurs.

## 7. Activer les Web Services REST + générer un token API

> **Mise à jour du 22/12/2026 (B-10a)** : le microservice synchronise
> désormais comptes, catégories, cours et inscriptions. Les § 7.1, 7.2, 7.5
> et 7.6 restent valables, mais le rôle minimal (§ 7.3) et le service sans
> fonction (§ 7.4) ne suffisent plus : la liste des **fonctions à ajouter au
> service**, les **capacités du rôle** du compte de service et l'autorisation
> d'attribuer les rôles `student` et `editingteacher` sont dans
> `services/moodle-service/README.md`, qui fait foi.

Nécessaire pour que `MoodleClientService` (côté `services/moodle-service/`)
puisse s'authentifier plus tard — aucune fonction Moodle précise n'est
appelée à ce stade, seule l'infrastructure d'auth est préparée ici.

### 7.1 Activer les web services et le protocole REST

1. **Site administration → General → Advanced features** : cocher
   **Enable web services**, Save changes.
   Vérification : `SELECT value FROM mdl_config WHERE name = 'enablewebservices';` → `1`.
2. **Site administration → Server → Web services → Manage protocols** :
   cliquer l'icône œil sur la ligne **REST protocol** pour l'activer.
   Vérification : `SELECT value FROM mdl_config WHERE name = 'webserviceprotocols';` → `rest`.

### 7.2 Créer un utilisateur de service dédié (pas le compte admin)

**Site administration → Users → Add a new user.** Un compte séparé, dont le
seul rôle est de porter le token — jamais le compte admin personnel.
Exemple utilisé : username `isseg-sync-service`, nom "ISSEG Sync Service".

### 7.3 Créer un rôle minimal (une seule capacité)

Par défaut, aucun rôle standard n'accorde `webservice/rest:use` — il faut un
rôle dédié plutôt que de sur-attribuer un rôle existant (Manager, etc.) :

1. **Site administration → Users → Permissions → Define roles → Add a new
   role.** "Use role or archetype" = **No role** (on part de zéro, pas d'un
   archétype qui embarquerait d'autres capacités).
2. Short name (ex. `isseg_sync_service`), full name, cocher **System** dans
   "Context types where this role may be assigned".
3. Filtrer les capacités sur `webservice/rest:use`, cocher **Allow**
   uniquement sur celle-ci. Create this role.
4. **Site administration → Users → Permissions → Assign system roles** :
   choisir ce rôle, ajouter l'utilisateur créé en 7.2 dans "Existing users".
   Vérification :
   ```sql
   SELECT u.username, r.shortname, ctx.contextlevel
   FROM mdl_role_assignments ra
   JOIN mdl_user u ON u.id = ra.userid
   JOIN mdl_role r ON r.id = ra.roleid
   JOIN mdl_context ctx ON ctx.id = ra.contextid
   WHERE r.shortname = '<short name du rôle>';
   -- contextlevel doit valoir 10 (CONTEXT_SYSTEM)
   ```

### 7.4 Créer un service externe dédié, sans fonction

**Site administration → Server → Web services → External services → Add.**
Nom (ex. "ISSEG Sync"), short name, cocher **Enabled** et **Authorised users
only**. Create service. Sur l'écran "Add functions to the service" qui
suit : **ne rien ajouter** — "This service has no functions" est l'état
voulu à ce stade (attend le mapping de données, entretiens Moodle).

⚠️ Voir **§ 7.6** : `core_webservice_get_site_info` doit être ajoutée avant
que `MoodleClientService` (y compris `ping()`) puisse fonctionner — "sans
fonction" n'est donc l'état final que tant qu'aucun appel n'est fait.

**Mise à jour (chantier B-10a, 22/12/2026)** : les routes de synchronisation
du microservice exigent désormais dix fonctions et des capacités
supplémentaires pour le rôle du § 7.3. La liste à jour est dans
[`README.md`](./README.md), section « Configuration de Moodle à prévoir ».

Puis, depuis la liste des services externes, lien **Authorised users** sur
ce service : ajouter l'utilisateur créé en 7.2 (le déplacer vers
"Authorised users").

### 7.5 Générer le token

**Site administration → Server → Web services → Manage tokens → Create
token.** User = l'utilisateur de service (7.2), Service = le service dédié
(7.4). Laisser "Valid until" à sa valeur par défaut (~1 mois) sauf besoin
contraire — **noter la date d'expiration quelque part** (voir
`STATUT_MODULES.md`), le token n'est affiché qu'une seule fois à l'écran.

Reporter la valeur dans `MOODLE_API_KEY` : dans le `.env` racine si le
microservice tourne en conteneur, dans `services/moodle-service/.env` s'il est
lancé hors Docker — jamais committé, jamais en dur dans un fichier suivi par
git.

### 7.7 Lancer le microservice en conteneur

Une fois le jeton créé, et `MOODLE_SERVICE_SECRET` renseigné dans le `.env`
racine (même valeur pour le worker et le microservice) :

```bash
docker compose --profile moodle-sync up -d
```

Le conteneur `moodle-service` partage l'espace réseau du conteneur `moodle` :
il appelle Moodle à `MOODLE_SITE_URL` (la seule adresse acceptée par
Moodle), il est joint par le worker à `http://moodle:3003` et depuis l'hôte à
`http://localhost:3003`. Pour activer la chaîne complète : `LMS_MOODLE_ACTIF`,
`OUTBOX_RELAIS_ACTIF` et `MOODLE_SYNC_ACTIF` à `true` dans `.env`, puis
`docker compose up -d api worker`.

### 7.6 Autoriser `core_webservice_get_site_info` (requis pour `ping()`)

⚠️ **Sans cette étape, tout appel via `MoodleClientService` échoue** —
y compris `ping()`, qui appelle précisément cette fonction. Le service
"ISSEG Sync" créé en 7.4 est délibérément vide de toute fonction ; sans en
autoriser au moins une, Moodle rejette systématiquement le token avec :

```json
{"exception":"webservice_access_exception","errorcode":"accessexception","message":"Access control exception"}
```

**Site administration → Plugins → Web services → External services →
ISSEG Sync → Functions → Add functions.** Chercher et ajouter
**uniquement** `core_webservice_get_site_info` — une fonction
d'introspection pure (version/nom du site, aucune donnée métier), pas une
fonction métier. Vérifier après coup qu'une seule fonction est listée (pas
plus) :

```sql
SELECT sf.functionname
FROM mdl_external_services_functions sf
JOIN mdl_external_services s ON s.id = sf.externalserviceid
WHERE s.shortname = 'isseg_sync';
-- doit retourner exactement 1 ligne : core_webservice_get_site_info
```

**C'est un état applicatif Moodle (une ligne en base), pas versionné par
git.** Si l'instance est réinstallée depuis zéro (étapes 1 à 5 refaites),
cette étape doit être **refaite manuellement** — rien dans le code ou les
migrations ne la recrée automatiquement.

## Ce qui n'est délibérément PAS fait ici

- Aucun cours, aucune donnée de test créée dans Moodle.
- Aucune fonction de web service précise activée/appelée — l'étape 7
  prépare seulement l'infrastructure d'authentification.
- Aucun mapping de champs Moodle↔ISSEG — attend les entretiens Moodle.
- `services/moodle-service/` (le microservice NestJS) et `apps/worker`
  restent inchangés par ce chantier — c'est un chantier infra pur. Le
  microservice et ses règles de correspondance sont décrits depuis dans
  [`README.md`](./README.md).
