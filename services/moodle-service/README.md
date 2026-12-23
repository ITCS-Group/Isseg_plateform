# moodle-service — synchronisation ISSEG → Moodle

Microservice NestJS qui pousse vers Moodle (plateforme de cours retenue par
l'ISSEG le 22/12/2026) les comptes, les catégories de filière, les cours et
les inscriptions. Il ne doit pas être confondu avec l'installation de Moodle
elle-même, décrite dans [`SETUP.md`](./SETUP.md).

```
apps/api ──(outbox)──▶ apps/worker ──(file moodle-sync, HTTP + X-Service-Token)──▶ moodle-service ──(Web Service REST)──▶ Moodle
```

Découpage du chantier B-10 :

- **B-10a** : ce microservice ;
- **B-10b** : l'API écrit des événements d'outbox ;
- **B-10c** : le worker consomme la file `moodle-sync`, appelle les routes
  ci-dessous et réessaie si nécessaire.

Ce service n'est appelé que par le worker. Il n'a pas de base de données et
ne réessaie jamais un appel : c'est le worker qui réessaie (voir
« Comportement attendu du worker »).

## Démarrage et vérifications

```bash
cp .env.example .env          # puis renseigner les valeurs (jamais committé)
pnpm --filter moodle-service dev
pnpm --filter moodle-service test
pnpm --filter moodle-service lint
```

Les tests n'appellent jamais une vraie instance Moodle : le client HTTP est
toujours simulé.

## Variables d'environnement

Le service **refuse de démarrer** si une variable est absente ou invalide. Le
message liste les variables fautives par leur nom, sans jamais afficher leur
valeur.

| Variable | Obligatoire | Défaut | Règle |
|---|---|---|---|
| `MOODLE_BASE_URL` | oui | | URL http(s) sans identifiants ni paramètres ; **https exigé si `NODE_ENV=production`** |
| `MOODLE_API_KEY` | oui | | Jeton du service externe Moodle ; `CHANGE_ME` refusé en production |
| `MOODLE_SERVICE_SECRET` | oui | | Secret partagé avec le worker ; **32 caractères minimum en production** ; `CHANGE_ME` refusé en production |
| `MOODLE_TIMEOUT_MS` | non | `15000` | Entier de 1000 à 120000 : délai d'expiration de chaque appel Moodle |
| `MOODLE_AUTH_METHOD` | non | `manual` | Plugin d'authentification des comptes créés (hypothèse V1) |
| `MOODLE_ROLE_ETUDIANT_ID` | non | `5` | Rôle `student` d'une installation vierge (hypothèse V1) |
| `MOODLE_ROLE_ENSEIGNANT_ID` | non | `3` | Rôle `editingteacher` d'une installation vierge (hypothèse V1) |
| `MOODLE_CATEGORIE_RACINE_ID` | non | `0` | Catégorie parente des catégories de filière ; 0 = racine du site (hypothèse V1) |
| `PORT` | non | `3003` | Port d'écoute |

Côté worker (B-10c), la même valeur de `MOODLE_SERVICE_SECRET` est requise,
ainsi que l'URL du service (`MOODLE_SERVICE_URL`) : voir « Comportement du
worker (B-10c) » ci-dessous.

## Sécurité

- Toutes les routes exigent l'en-tête `X-Service-Token` égal à
  `MOODLE_SERVICE_SECRET` (garde globale, comparaison en temps constant),
  **sauf `GET /health`**. Absent ou faux : HTTP 401.
- Le jeton Moodle (`wstoken`) voyage dans le corps POST, jamais dans l'URL. Il
  n'apparaît ni dans les journaux ni dans les réponses d'erreur, même si
  Moodle le citait dans un message (il est alors masqué par `***`).
- Les journaux ne contiennent que le nom de la fonction Moodle appelée, sa
  durée et le classement de l'erreur, jamais les paramètres (qui contiennent
  des données personnelles : e-mail, nom).
- Les corps de requête sont validés en liste blanche : tout champ non déclaré
  est refusé (HTTP 400).

## Règles de correspondance ISSEG ↔ Moodle

| ISSEG | Moodle | Clé de rapprochement |
|---|---|---|
| `Utilisateur` (étudiant ou enseignant) | compte utilisateur | `idnumber` = `Utilisateur.id` (UUID) |
| `Filiere` | catégorie de cours | `idnumber` = `Filiere.id` (UUID) |
| `CoursClasse` (un cours donné à une classe) | cours | `idnumber` = `CoursClasse.id` (UUID) |
| affectation d'un étudiant ou d'un enseignant à un cours-classe | inscription manuelle avec rôle | (cours, utilisateur) |

- Le champ **`idnumber` de Moodle porte l'identifiant ISSEG**. C'est la seule
  clé de rapprochement, jamais le nom, l'e-mail ni le nom abrégé.
- **Un cours Moodle par cours-classe**, rangé dans **une catégorie par
  filière**.
- Le nom d'utilisateur Moodle est l'e-mail en minuscules, fixé à la création.
  Moodle génère le mot de passe et l'envoie lui-même (`createpassword=1`) :
  aucun mot de passe ne transite par la plateforme.
- **Les notes restent dans la plateforme ISSEG** (chaîne de validation à cinq
  étapes) : dans cette première version, rien ne remonte de Moodle (ni notes,
  ni activité).

## Routes

Toutes les routes de synchronisation sont en `POST`, en JSON, exigent
`X-Service-Token`, et répondent **HTTP 200** en cas de succès, y compris quand
rien n'a changé. Elles sont **idempotentes** : chacune cherche d'abord l'objet
par `idnumber` et ne crée que s'il est absent. Rejouer le même appel, par
exemple après un délai dépassé alors que Moodle avait en fait traité la
requête, ne crée donc jamais de doublon.

Si une création est refusée parce que le même objet vient d'être créé par un
appel concurrent, le service relit l'objet une fois et renvoie l'existant.

### `POST /sync/utilisateurs`

```json
{ "idnumber": "<UUID utilisateur ISSEG>", "email": "awa.bah@isseg.edu.gn", "prenom": "Awa", "nom": "BAH" }
```

1. Recherche par `core_user_get_users_by_field` (`field=idnumber`).
2. Si le compte existe : `core_user_update_users` du prénom, du nom et de
   l'e-mail, **seulement s'ils diffèrent**.
3. Sinon : `core_user_create_users` avec `username` = e-mail en minuscules,
   `auth` = `MOODLE_AUTH_METHOD`, `createpassword=1`, `idnumber`.

Réponse : `{ "moodleId": 42, "operation": "CREE" | "MIS_A_JOUR" | "INCHANGE" }`.

Contraintes : `idnumber` UUID ; `email` valide, 100 caractères maximum ;
`prenom` et `nom` non vides, 100 caractères maximum.

### `POST /sync/categories`

```json
{ "idnumber": "<UUID filière ISSEG>", "nom": "Sciences de l'éducation" }
```

Recherche par `core_course_get_categories` (critère `idnumber`, sans les
sous-catégories), sinon création par `core_course_create_categories` sous
`MOODLE_CATEGORIE_RACINE_ID`. Une catégorie existante n'est pas renommée.

Réponse : `{ "moodleId": 7, "operation": "CREE" | "EXISTANT" }`.

### `POST /sync/cours`

```json
{
  "idnumber": "<UUID cours-classe ISSEG>",
  "shortname": "SEDU-L3-PSY-2026",
  "fullname": "Psychologie de l'éducation — L3",
  "categorieIdnumber": "<UUID filière ISSEG>",
  "resume": "Texte facultatif"
}
```

1. Recherche par `core_course_get_courses_by_field` (`field=idnumber`).
2. Si le cours existe : renvoyé tel quel. **Pas de mise à jour d'un cours
   existant dans cette version.**
3. Sinon, la catégorie est résolue par son `idnumber`. Si elle est absente :
   **HTTP 422 `DEPENDANCE_ABSENTE`** (`dependance: "CATEGORIE"`).
4. Création par `core_course_create_courses`. Le résumé est envoyé en texte
   brut (`summaryformat=2`).

Réponse : `{ "moodleId": 15, "operation": "CREE" | "EXISTANT" }`.

Le `shortname` doit être unique sur tout le site Moodle : une collision
donne un 422 `MOODLE_REJET` (`shortnametaken`).

### `POST /sync/inscriptions`

```json
{ "coursIdnumber": "<UUID cours-classe>", "utilisateurIdnumber": "<UUID utilisateur>", "role": "ETUDIANT" }
```

`role` : `ETUDIANT` ou `ENSEIGNANT`.

Résout le cours puis le compte par leur `idnumber`. Si l'un manque : **HTTP
422 `DEPENDANCE_ABSENTE`** (`dependance: "COURS"` ou `"UTILISATEUR"`), pour
que le worker synchronise d'abord la dépendance. Sinon,
`enrol_manual_enrol_users` avec `MOODLE_ROLE_ETUDIANT_ID` ou
`MOODLE_ROLE_ENSEIGNANT_ID`. Cette opération est idempotente côté Moodle.

Réponse : `{ "moodleCoursId": 15, "moodleUtilisateurId": 42, "roleId": 5, "operation": "INSCRIT" }`.

### `POST /sync/desinscriptions`

```json
{ "coursIdnumber": "<UUID cours-classe>", "utilisateurIdnumber": "<UUID utilisateur>" }
```

`enrol_manual_unenrol_users`. Si le cours ou le compte n'existe pas dans
Moodle, l'état voulu est déjà atteint : **succès** `DEJA_ABSENT`, pas
d'erreur. Moodle ne signale pas non plus d'erreur si l'utilisateur n'était
pas inscrit.

Réponse : `{ "operation": "DESINSCRIT" | "DEJA_ABSENT" }`.

### `GET /health` (publique)

Appelle `core_webservice_get_site_info` et ne renvoie **que le nom du site**
(ni compte du jeton, ni liste des fonctions, ni version) :

- `200 { "status": "ok", "moodle": { "joignable": true, "sitename": "ISSEG Moodle" } }`
- `503 { "status": "degrade", "moodle": { "joignable": false, "sitename": null } }`

## Erreurs et comportement attendu du worker

| HTTP | `error` | Cause | Ce que doit faire le worker |
|---|---|---|---|
| 400 | (validation) | Corps invalide ou champ non déclaré | Ne pas réessayer : erreur du producteur de l'événement, à corriger. |
| 401 | | `X-Service-Token` absent ou faux | Ne pas réessayer : configuration du secret à corriger. |
| 422 | `DEPENDANCE_ABSENTE` | Catégorie, cours ou compte pas encore dans Moodle (`dependance`, `idnumber`) | Synchroniser d'abord la dépendance indiquée, puis rejouer. Ne pas réessayer à l'identique en boucle. |
| 422 | `MOODLE_REJET` | Moodle refuse (paramètre, droits, jeton invalide ou expiré, `shortname` ou nom d'utilisateur déjà pris, `idnumber` porté par plusieurs comptes…) ; `code` = `errorcode` Moodle | Ne pas réessayer : marquer l'événement en échec définitif et alerter. Le rejouer manuellement une fois la cause corrigée. |
| 503 | `MOODLE_INDISPONIBLE` | Délai dépassé, réseau, HTTP 5xx, 408 ou 429, page non JSON, base Moodle momentanément indisponible | Réessayer avec backoff exponentiel et un nombre de tentatives borné. |

Format des erreurs 422 et 503 :

```json
{ "statusCode": 503, "error": "MOODLE_INDISPONIBLE", "message": "Délai d'expiration dépassé (15000 ms) lors de l'appel à Moodle.", "reessayable": true }
{ "statusCode": 422, "error": "MOODLE_REJET", "code": "invalidparameter", "message": "Invalid parameter value detected", "reessayable": false }
{ "statusCode": 422, "error": "DEPENDANCE_ABSENTE", "dependance": "CATEGORIE", "idnumber": "<UUID>", "message": "…", "reessayable": false }
```

Ordre recommandé pour un cours-classe : catégorie (filière), puis cours, puis
comptes, puis inscriptions. Le délai d'attente du worker vers ce service doit
dépasser `MOODLE_TIMEOUT_MS` multiplié par le nombre d'appels Moodle d'une
route : quatre au plus (recherche, création, relecture après une création
concurrente, mise à jour), soit 60 secondes avec le délai par défaut.

### Comportement du worker (B-10c)

Consommateur de la file `moodle-sync` :
`apps/worker/src/moodle-sync/` (configuration dans
`apps/worker/src/config/moodle-sync.config.ts`).

- **Correspondance** : le type de l'événement (`eventType`, aussi nom du
  job) choisit la route ; le `payload` est envoyé tel quel comme corps JSON,
  avec l'en-tête `X-Service-Token`.

  | `eventType` | Route |
  |---|---|
  | `MOODLE_UTILISATEUR_SYNC` | `POST /sync/utilisateurs` |
  | `MOODLE_CATEGORIE_SYNC` | `POST /sync/categories` |
  | `MOODLE_COURS_SYNC` | `POST /sync/cours` |
  | `MOODLE_INSCRIPTION_SYNC` | `POST /sync/inscriptions` |
  | `MOODLE_DESINSCRIPTION_SYNC` | `POST /sync/desinscriptions` |

  Un type inconnu ou un payload qui n'est pas un objet fait échouer le job
  sans réessai (`UnrecoverableError`), sans appeler ce service.
- **Réessais** : 5 tentatives, backoff exponentiel à partir de 60 s (60, 120,
  240, 480 s), options posées par le relais d'outbox de l'API.
  - **Réessayé** (erreur ordinaire) : 503, autre 5xx, 408, 425, 429, délai
    dépassé, erreur réseau, réponse non JSON (proxy, portail captif) et
    **422 `DEPENDANCE_ABSENTE`**. Le worker ne synchronise pas lui-même la
    dépendance (il n'a pas ses données) : il compte sur l'événement de la
    dépendance, émis avant dans la même transaction, et réessaie plus tard.
    Le nombre de tentatives borné évite toute boucle.
  - **Échec définitif** (`UnrecoverableError`) : 422 `MOODLE_REJET` (code
    Moodle repris dans le message), autre 422, 400 (contrat du payload non
    respecté : à corriger côté `apps/api`), 401 (`MOODLE_SERVICE_SECRET`
    différent des deux côtés), redirection 3xx (non suivie, pour que le
    secret ne parte jamais vers une autre adresse) et autre 4xx.
- **Ordre** : concurrence de 1 par défaut (`MOODLE_SYNC_CONCURRENCE`), pour
  traiter les événements dans l'ordre où ils sont publiés (compte,
  catégorie, cours, inscriptions).
- **Délai** : chaque appel est borné par `MOODLE_SERVICE_TIMEOUT_MS` (défaut
  70 000 ms, `AbortSignal.timeout`), qui doit dépasser
  4 × `MOODLE_TIMEOUT_MS` de ce service, avec une marge. Si l'on augmente
  `MOODLE_TIMEOUT_MS` ici, augmenter aussi ce délai côté worker.
- **Journaux et erreurs** : l'id de l'événement, le type, la route, le statut
  HTTP, l'`operation`, la tentative et la durée. Jamais le payload, l'e-mail,
  le nom ni le secret ; le `message` des réponses d'erreur de ce service
  n'est jamais lu ni recopié.
- **Activation** : `MOODLE_SYNC_ACTIF=true` dans l'environnement du worker
  (défaut `false` : consommateur non démarré).

## Configuration de Moodle à prévoir

À faire dans l'instance Moodle (voir aussi [`SETUP.md`](./SETUP.md) § 7).
C'est un état applicatif de Moodle, non versionné par git : à refaire après
toute réinstallation.

### Fonctions à ajouter au service externe « ISSEG Sync »

*Site administration → Server → Web services → External services → ISSEG
Sync → Functions → Add functions* :

| Fonction | Utilisée par |
|---|---|
| `core_webservice_get_site_info` | `GET /health` |
| `core_user_get_users_by_field` | utilisateurs, inscriptions, désinscriptions |
| `core_user_create_users` | utilisateurs |
| `core_user_update_users` | utilisateurs |
| `core_course_get_categories` | catégories, cours |
| `core_course_create_categories` | catégories |
| `core_course_get_courses_by_field` | cours, inscriptions, désinscriptions |
| `core_course_create_courses` | cours |
| `enrol_manual_enrol_users` | inscriptions |
| `enrol_manual_unenrol_users` | désinscriptions |

Aucune autre fonction : le service n'en appelle pas d'autre.

### Capacités du rôle porté par le compte du jeton

Le rôle système dédié de `SETUP.md` § 7.3 (contexte **Système**) doit, en plus
de `webservice/rest:use`, recevoir **Allow** sur :

- comptes : `moodle/user:create`, `moodle/user:update`,
  `moodle/user:viewdetails`, `moodle/user:viewalldetails`,
  `moodle/user:viewhiddendetails`, `moodle/course:useremail` (pour lire
  l'e-mail et l'`idnumber` des comptes et comparer avant mise à jour) ;
- catégories : `moodle/category:manage`,
  `moodle/category:viewhiddencategories` ;
- cours : `moodle/course:create`, `moodle/course:view`,
  `moodle/course:viewhiddencourses` ;
- inscriptions : `enrol/manual:enrol`, `enrol/manual:unenrol`,
  `moodle/role:assign`.

Et, dans *Define roles → Allow role assignments*, autoriser ce rôle à
attribuer les rôles `student` et `editingteacher` (ou ceux configurés dans
`MOODLE_ROLE_*_ID`) : sans cela, `enrol_manual_enrol_users` répond
`wscannotenrol` (422).

Autres réglages :

- *Plugins → Enrolments → Manual enrolments* : « Add instance to new
  courses » à **Yes** (valeur par défaut). Sans inscription manuelle sur le
  cours, Moodle répond `wsnoinstance` (422).
- **Un serveur d'e-mail joignable est obligatoire**, pas seulement pour les
  mots de passe générés : à chaque inscription manuelle, Moodle envoie un
  message de bienvenue, et s'il ne peut pas l'envoyer, `enrol_manual_enrol_users`
  échoue sur « Message was not sent » (422 `MOODLE_REJET`, échec définitif
  côté worker). Constaté le 23/12/2026. Dans Docker, Moodle utilise Mailpit
  par défaut (`MOODLE_SMTP_*`, imposés par `config.php`) ; en production,
  configurer le vrai serveur **avant** d'activer la synchronisation.
- Le jeton expire (voir `SETUP.md` § 7.5) : un jeton expiré donne des 422
  `invalidtoken` sur toutes les routes et un 503 sur `/health`.

## Points ouverts (hypothèses de première version)

- **Rôles et catégorie racine** : `5`, `3` et `0` sont les identifiants d'une
  installation vierge. À vérifier sur l'instance de l'ISSEG.
- **Méthode d'authentification** : `manual` (compte et mot de passe propres à
  Moodle). Une authentification unique avec la plateforme reste à décider.
- **Nom d'utilisateur = e-mail** : un changement d'e-mail met à jour l'e-mail
  Moodle mais pas le nom d'utilisateur. Un e-mail contenant des caractères
  refusés par Moodle dans un nom d'utilisateur (ex. `+`) donne un 422.
- **Compte Moodle préexistant** créé à la main avec le même nom
  d'utilisateur mais sans `idnumber` : 422, rapprochement manuel à faire (en
  renseignant l'`idnumber` du compte dans Moodle).
- **Pas de mise à jour des cours ni des catégories existants** dans cette
  version (titre, résumé, filière).
- **Capacités exactes** : la liste ci-dessus est à confirmer sur l'instance,
  en appelant chaque route une fois avec le compte du jeton.
- **Rien ne remonte de Moodle** (notes, activité) dans cette version.
