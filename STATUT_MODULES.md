# Statut des modules — ISSEG Platform

Ce fichier distingue explicitement **"rôle testé côté authentification"** de
**"fonctionnalité métier livrée"** — ce sont deux choses différentes, et cette
distinction s'est révélée nécessaire après l'ajout des 11 rôles RBAC listés
dans `CLAUDE.md` sans module métier derrière (chantier `feature/rbac-full-roles`).

## Rôles opérationnels côté authentification, en attente du module métier

Pour chacun des rôles suivants : le rôle existe en base (`Role`), un compte de
test peut se connecter (`POST /api/v1/auth/login`), obtient un JWT contenant
le bon rôle, `GET /api/v1/auth/me` le confirme, et les guards RBAC existants
le rejettent correctement (403) sur toutes les routes métier actuelles
(Scolarité, Pédagogie, Identity) — **aucune de ces routes ne le concerne**.

**Aucune route métier n'existe encore pour ces rôles.** Se connecter avec un
de ces comptes ne donne accès à rien de plus que `GET /auth/me` — c'est
attendu, pas un bug.

| Rôle | Compte de test | Module métier associé | État du module métier |
|---|---|---|---|
| `SUPER_ADMIN` | `super_admin@isseg.local` | (aucun — traité comme identique à `ADMIN` pour l'instant, même absence de permission ; à différencier plus tard si un besoin métier concret apparaît) | N/A |
| `COMPTABLE` | `comptable@isseg.local` | (aucun — la fonction réelle est l'agence comptable, rôle `AGENT_COMPTABLE`) | N/A |
| `DIRECTEUR_INNOVATION` | `directeur_innovation@isseg.local` | Innovation Numérique | Centre d'innovation : non implémenté (agent `agent-innovation-numerique.md` non committé, non arbitré). Lecture des publications livrée (E-01, `GET /publications`, `EDITIONS_ROLES_LECTURE`), écran `/publications` en consultation |
| `PARENT` | `parent@isseg.local` | Portail Parent | Non implémenté ; besoin cité dans aucun entretien |

Mot de passe de tous les comptes ci-dessus : identique au reste des comptes de
test (`ChangeMe123!`, temporaire — cf. `apps/api/prisma/seed.ts`).

## Pour rappel — rôles avec module métier réel derrière

| Rôle | Module métier | État |
|---|---|---|
| `ADMIN` | Identity (users/roles/permissions) ; référentiels académiques (départements, filières, classes, années universitaires) ; référentiel du personnel | ✅ Livré. Référentiels : API `/departements`, `/filieres`, `/classes`, `/annees-universitaires` (P0-04, écriture ADMIN, lecture ADMIN/SCOLARITE/DGA_ETUDES/CHEF_DEPARTEMENT) et écrans `/admin/referentiels` (P0-08, ADMIN uniquement — aucun écran de consultation pour les rôles en lecture seule, désignation du directeur de département non disponible). Référentiel du personnel : API `/personnels` (B-02, écriture ADMIN/RH) et écrans `/rh`. Sections académiques : API `/sections` (B-03, écriture ADMIN/DGA_ETUDES) et écrans `/admin/referentiels/sections`, avec le rattachement des filières sur leur fiche. Lecture des ordres de recettes et des subventions trimestrielles (F-05, `GET /ordres-recettes`, `GET /subventions-trimestrielles…`, `RECETTES_ROLES_LECTURE`) ; création du registre de numérotation `ORDRES_RECETTES` (`POST /registres-numerotation`) avant la première émission. Lecture des plans de passation et des marchés publics (F-06, `GET /plans-passation`, `GET /marches`, `GET /marches/retards` ; rôle configurable `MARCHES_ROLES_LECTURE`). |
| `RH` | Référentiel du personnel (fiches, sans salaire) | Backend livré (B-02) : `GET/POST /personnels`, `GET/PATCH /personnels/:id` (écriture ADMIN et RH ; lecture ADMIN, RH, DGA_ETUDES, DIRECTEUR_GENERAL, CHEF_DEPARTEMENT). Paie, congés et carrière non implémentés. Écrans livrés (`/rh`, ouverts aussi à `ADMIN`) : liste, création depuis un compte existant, modification, désactivation et réactivation des fiches, fiche d'enseignant (spécialité, grade). |
| `SCOLARITE` | Scolarité (inscription) ; dépôt des notes publiées (N-04, lecture) | Backend livré ; écrans d'inscription livrés (`/scolarite`, `SCOLARITE` et `ADMIN` : tableau de bord, liste filtrée, création d'un dossier et de l'étudiant, fiche avec pièces, reçu Parcoursup, transitions et historique) ; écrans d'instruction des demandes de documents officiels livrés (`/scolarite/documents`, `SCOLARITE` seule : liste filtrée, demande enregistrée au guichet, fiche avec conformité, reçu, édition, remise, rejet et annulation) ; écrans des signalements d'état civil et de bourse livrés (`/scolarite/signalements`, traitement par `SCOLARITE`, lecture par `ADMIN` : liste filtrée, ouverture au guichet, transmission et clôture motivée) ; écrans des congés académiques livrés (`/scolarite/conges`, saisie et avis par `SCOLARITE`, lecture par `ADMIN` : liste filtrée, brouillon, justificatifs, soumission, avis, annulation) ; écrans des diplômes livrés (`/scolarite/diplomes`, `SCOLARITE` seule : liste filtrée, élaboration, fiche avec contenu figé, remise, rejet avant la signature de la direction, annulation après) ; écrans des notes publiées livrés (`/scolarite/notes`, `SCOLARITE` seule : liste avec recherche, notes et date de consultation par étudiant) ; écran des relevés de notes livré (`/scolarite/releves`, `SCOLARITE` seule : relevés d'un étudiant, édition pour une année, téléchargement) ; aucun écran pour l'authentification des diplômes. Dépôt de tout lot publié : `GET /lots-notes/depots` (liste) et `GET /lots-notes/:id/depot` (N-04), notifié à chaque publication. Actions du workflow (`/dossiers-inscription/:id/{submit,start-processing,register,reject}`) + lecture (`GET /dossiers-inscription` listing paginé, `GET /dossiers-inscription/stats` effectif INSCRIT, `GET /dossiers-inscription/:id` fiche avec la `version` attendue par les transitions et l'historique, consultation journalisée) — liste et effectif scopés à l'année universitaire active (`estActive=true`) ; la liste accepte `statut`, `typeDossier`, `anneeId` (autre année) et `q` (nom, prénom, matricule, INE). Relevés de notes (N-08) : `POST /releves-notes`, `GET /releves-notes?etudiantId=`, lecture des PDF de relevés. Preuves de paiement Parcoursup (S-01b) : `POST /dossiers-inscription/:id/preuves-paiement`, `POST .../preuves-paiement/:preuveId/annulation`, `GET .../preuves-paiement` (lecture aussi pour `ADMIN`) ; `register` exige une preuve en vigueur et crée l'`Inscription` de l'année. Pièces requises (S-03) : référentiel `/pieces-requises` (avec `ADMIN`), constat et retrait des pièces `/dossiers-inscription/:id/pieces` ; `submit` et `register` exigent les pièces obligatoires. Signalements d'état civil et de bourse (S-09) : `POST/GET /signalements-scolarite`, `GET /signalements-scolarite/:id`, `POST .../:id/transmission`, `POST .../:id/cloture` (rôles configurables `SIGNALEMENT_ROLES_*`, lecture aussi pour `ADMIN`). Documents officiels (S-05) : `POST/GET /demandes-documents`, `GET /demandes-documents/:id`, `POST .../:id/{conformite,paiement,generation,delivrance,rejet}` (rôles configurables `DOCUMENTS_OFFICIELS_ROLES_*`) ; diplômes : `POST/GET /diplomes`, `GET /diplomes/:id`, `POST /diplomes/:id/{rejet,delivrance}` (`DIPLOME_ROLES_ELABORATION`) ; lecture des PDF d'attestations, certificats et diplômes. Authentification des diplômes (S-08) : `POST/GET /authentifications-diplomes`, `GET /authentifications-diplomes/:id`, `GET .../:id/comparaison`, `POST .../:id/{scan,conclusion,classement}` (rôles configurables `AUTHENTIFICATION_DIPLOMES_ROLES_*`). |
| `ENSEIGNANT` | Pédagogie (cours/notes) | ✅ Livré (backend + frontend `/enseignant`, renommé depuis `/teacher` le 21/08) : cours, saisie des notes par épreuve, soumission, présentation aux étudiants, réponse aux contestations, transmission à la section, demande de correction après publication. `DELETE /epreuves/:id` : suppression d'une épreuve sans note, pour les cours dont il est titulaire (bouton dans la saisie des notes, tant que le lot n'est pas soumis). Mémoires (R-01, `/enseignant/memoires`) : mémoires encadrés ou en jury, avis de l'encadrant sur le manuscrit |
| `CHEF_DEPARTEMENT` | Pédagogie, référentiels, personnel (lecture) ; circuit des notes (décision au conseil de département, N-03) | Backend livré ; écrans des diplômes livrés (`/pedagogie` : tableau de bord, liste filtrée de son département, relecture du contenu figé, signature confirmée ou refus motivé, sans accès au PDF) et de la validation des notes (`/pedagogie/lots-notes`), aucun écran pour le reste. **Depuis B-03, lecture restreinte à son périmètre** : le département qu'il dirige (`Departement.directeurId`), ses sections, ses filières, leurs classes, cours-classes, épreuves, notes et lots de notes, et le personnel rattaché à ce département. Sans département dirigé (ou fiche du personnel désactivée), il ne voit rien. Diplômes (S-05) : première signature des diplômes des filières de son département (`POST /diplomes/:id/signature-departement`), refus motivé (`POST /diplomes/:id/rejet`), lecture limitée à son département (`GET /diplomes`, `GET /diplomes/:id`). |
| `CHEF_SECTION` | Sections académiques (lecture) ; circuit des notes (décision) | Backend livré (B-03, N-03) : `GET /sections`, `GET /sections/:id`, limités aux sections actives dont il est le chef ; lecture des notes et des lots de notes des filières de ses sections ; décision aux étapes section et comité de programme (configuration par défaut) ; dépôt des lots publiés de son périmètre (`GET /lots-notes/:id/depot`, N-04, lecture sans notification). Installation en section (S-04) : `GET/POST /installations`, `POST /installations/:id/annulation`, `GET /installations/ecarts`, `POST /installations/alertes`, limités à ses sections (rôle de saisie configurable). Aucun accès aux filières, classes et personnel en dehors de ces fiches. Écrans livrés : validation des notes (`/pedagogie/lots-notes`), réclamations (`/pedagogie/reclamations-notes`), demande de correction et ses sections en lecture (`/pedagogie/sections`), aucun pour les installations. |
| `SECRETAIRE_DEPARTEMENT` | Sections académiques (lecture) ; dépôt des notes publiées de son département (N-04) | Backend livré en lecture seulement (B-03, N-04) : `GET /sections`, `GET /sections/:id`, limités au département de sa fiche du personnel (hypothèse de première version, voir les points ouverts B-03) ; `GET /lots-notes/depots` (liste) et `GET /lots-notes/:id/depot` pour les lots publiés de ce département, notifié à chaque publication. Écrans livrés : notes publiées (`/pedagogie/depots`) et sections de son département en lecture (`/pedagogie/sections`). |
| `DGA_ETUDES` | Pédagogie (lecture + écriture) ; sections académiques (écriture, B-03) ; mémoires (R-01) | Backend livré ; écrans livrés : validation des notes (`/pedagogie/lots-notes`) et suivi des réclamations (`/pedagogie/reclamations-notes`, lecture seule), sujets, encadrement, soutenance et résultat des mémoires (`/pedagogie/memoires`), aucun pour le reste. Mémoires de fin d'études (R-01) : décision sur les sujets, encadrement, soutenance et résultat (`/memoires`, rôles configurables `MEMOIRES_ROLES_*`) |
| `DIRECTEUR_GENERAL` | Pédagogie — circuit de validation des notes (lecture, décision au Grand Conseil) | Backend livré (N-01, N-03) : `GET /lots-notes`, `GET /lots-notes/:id`, `GET /lots-notes/a-decider`, `POST /lots-notes/:id/decisions` au Grand Conseil (approbation = publication, N-04 ; rejet ou renvoi), `GET /lots-notes/:id/depot` (dépôt des lots publiés, N-04) ; décision des corrections après publication (`GET /corrections-notes/a-decider`, `POST /corrections-notes/:id/decision`, N-06, rôle configurable). Aucune lecture du détail des notes avant publication. Signature des engagements de dépense visés (F-02, `POST /engagements-depense/:id/decision`, rôle configurable `ENGAGEMENT_ROLES_SIGNATURE`). Signature ou renvoi des projets d'actes (C-03, `POST /projets-actes/:id/decision`, rôle configurable `PROJETS_ACTES_ROLES_SIGNATURE`) ; la signature numérote l'acte au registre des actes. Ordres de recettes (F-05) : signataire notifié à l'émission (`RECETTES_ROLES_SIGNATAIRES`), lecture des ordres et des subventions, alertes de trimestre en retard (`SUBVENTIONS_ROLES_ALERTE`). Écrans livrés : notes (`/pedagogie/lots-notes`), corrections (`/pedagogie/corrections-notes`), mémoires en lecture (`/pedagogie/memoires`), diplômes et congés (`/direction`), engagements de dépense (`/finance`), courrier en lecture (`/courrier`), signature ou renvoi des projets d'actes (`/courrier/projets`), annonces (`/annonces`). Lecture des plans de passation et des marchés publics (F-06, `GET /plans-passation`, `GET /marches`, `GET /marches/retards` ; rôle configurable `MARCHES_ROLES_LECTURE`). Diplômes (S-05) : seconde signature après celle du chef de département (`POST /diplomes/:id/signature-direction`, rôle configurable `DIPLOME_ROLES_SIGNATURE_DIRECTION`), qui numérote le diplôme et en demande le PDF ; refus motivé ; lecture de tous les diplômes ; écrans livrés (`/direction`, `DIRECTEUR_GENERAL` : tableau de bord, liste filtrée, relecture du contenu figé, signature confirmée ou refus motivé ; congés à décider, avis de la Scolarité et décision motivée). Lecture des demandes d'authentification et de leurs résultats (S-08, `GET /authentifications-diplomes`). |
| `BIBLIOTHECAIRE` | Bibliothèque (catalogue, emprunts, abonnés) | ✅ Backend livré (`feature/bibliotheque`, 19-20/08) : `SectionBibliotheque`/`Ouvrage`/`Emprunt`/`Abonne`/`DocumentAcademique`/`Reservation`, endpoints `/ouvrages`, `/emprunts`(+`/retour`), `/abonnes`, `/bibliotheque/stats/dashboard`. Écrans livrés (`/bibliotheque`) : tableau de bord, catalogue (liste, fiche, création, modification), emprunts (liste, prêt, retour), abonnés. |
| `RESPONSABLE_BIBLIOTHEQUE` | Bibliothèque (supervision — mêmes routes que BIBLIOTHECAIRE) | ✅ Backend livré (même chantier) — rôle distinct, pas fusionné dans `BIBLIOTHECAIRE`/`ADMIN` (décision explicite). Compte de test : `responsable_bibliotheque@isseg.local`. Écrans livrés : les mêmes que `BIBLIOTHECAIRE` (`/bibliotheque`). |
| `RESPONSABLE_NUMERISATION` | Bibliothèque (documents académiques — thèses/mémoires) | ✅ Backend livré (même chantier) : `/documents-academiques` (CRUD, visibilité conditionnée à `diffusionAutorisee`/embargo). Écrans livrés (`/bibliotheque/documents`) : liste, fiche, création, modification. |
| `ETUDIANT` | Bibliothèque (lecture catalogue, réservation) | ✅ Backend livré (même chantier) pour la partie Bibliothèque uniquement : `GET /ouvrages`, `GET /emprunts` (scopé à ses propres emprunts, actuellement toujours vide), `POST /reservations`, lecture `/documents-academiques` diffusés. **Ne peut plus emprunter à domicile depuis le 20/08** (restriction ENSEIGNANT-only, réactivable par configuration sans nouveau code). Ses inscriptions par année : `GET /etudiants/moi/inscriptions` (donne l'`anneeId` attendu par ses demandes de documents et de relevés). Notes publiées : `GET /resultats` (N-04, ses seuls lots publiés ; la première lecture d'un lot date la preuve de communication). Notes présentées avant la section (N-02b) : `GET /presentations-notes`, `POST /presentations-notes/:reponseId/reponse` (valider ou contester, une fois, avant l'échéance). Relevés de notes (N-08) : `POST /releves-notes/moi`, `GET /releves-notes/moi`, lecture de ses PDF. Signalements d'état civil et de bourse (S-09) : `POST/GET /signalements-scolarite/mes-signalements`, `GET /signalements-scolarite/:id` (les siens). Documents officiels (S-05) : `POST/GET /demandes-documents/mes-demandes`, `GET /demandes-documents/:id` (les siennes), `GET /diplomes/mes-diplomes`, `GET /diplomes/:id` (les siens) ; PDF lisible une fois le document délivré. Mémoire de fin d'études (R-01) : `POST /memoires`, `GET /memoires/moi`, `PUT /memoires/:id`, `POST /memoires/:id/manuscrit`, répertoire des sujets. **Écrans livrés** (`/etudiant`, 25/12/2026) : accueil, notes à vérifier (`/etudiant/presentations-notes`), notes publiées et dépôt d'une réclamation (`/etudiant/resultats`), suivi des réclamations (`/etudiant/reclamations`, `/etudiant/reclamations/:id`), résultats de l'année (`/etudiant/resultats-annuels`), relevés de notes (`/etudiant/releves`), demandes de documents officiels et diplômes (`/etudiant/documents`, `/etudiant/documents/nouveau`, `/etudiant/documents/:id`, `/etudiant/diplomes/:id`), mémoire de fin d'études (`/etudiant/memoire`, `/etudiant/memoire/nouveau`, `/etudiant/memoire/sujets`, `/etudiant/memoire/:id`), signalements (`/etudiant/signalements`, `/etudiant/signalements/nouveau`, `/etudiant/signalements/:id`), congés académiques en lecture seule (`/etudiant/conges`, `/etudiant/conges/:id`). L'accueil n'appelle jamais `GET /resultats`, dont la première lecture date la preuve de communication. Limites venant de l'API : une réclamation porte sur tout le cours (`GET /resultats` ne renvoie pas l'identifiant des notes) et la page des résultats annuels n'affiche que la dernière année (le choix de l'année peut désormais s'appuyer sur `GET /etudiants/moi/inscriptions`). À confirmer par la Scolarité : le relevé s'obtient par deux voies, `POST /releves-notes/moi` (immédiate, sans paiement) et une demande `RELEVE_EXTRAIT_ANNUEL` (payante par défaut). Reste sans écran : le profil, qui n'a pas de route non plus. |
| `RESPONSABLE_IT` | Support Informatique (supervision — tous sous-services) | ✅ Backend livré (`feat/support-it-module`, 25-26/08) : `Requete`/`Intervention`/`Technicien`/`CoursSupportIT`/`InscriptionCoursSupportIT`/`EvaluationSupportIT`/`Poste`, endpoints `/requetes`(+`/cloturer`), `/requetes/:id/interventions`, `/cours-support-it`(+`/inscriptions`), `/inscriptions-support-it`(+`/evaluation`), `/postes`(+`/statut`, `/stats/disponibilite`), `/support-it/stats/synthese-mensuelle`. Sort d'auth-only à cette occasion. Écrans livrés (`/it`) : tableau de bord, requêtes, cours, inscriptions, postes, synthèse mensuelle. |
| `TECHNICIEN` | Support Informatique (traitement des requêtes de son sous-service) | ✅ Backend livré (même chantier) — rôle nouveau, distinct de `RESPONSABLE_IT` (spécialisation de `Personnel`, `Technicien.sousService`). Compte de test : `technicien@isseg.local`. Écrans livrés (`/it`) : les mêmes que `RESPONSABLE_IT`, sauf la synthèse mensuelle, limités par l'API à son sous-service pour les requêtes. |
| `SECRETARIAT_CENTRAL` | Registres du courrier et des actes (C-01) ; diffusions ciblées (B-07) | Backend livré (C-01) : `POST/GET /courriers`, `GET /courriers/rubriques`, `GET/PATCH /courriers/:id`, `POST /courriers/:id/annulation`, `POST /courriers/:id/pieces` (rôle d'écriture configurable). Diffusion d'annonces : `POST /diffusions` (B-07). Diffusion des actes avec accusé (C-02) : `POST/GET /courriers/:id/diffusions`, `GET /courriers/:id/diffusions/:diffusionId/accuses`. Projets d'actes (C-03) : `GET/POST /modeles-actes`, `PATCH /modeles-actes/:id`, `POST/GET /projets-actes`, `GET/PATCH /projets-actes/:id`, `GET /projets-actes/:id/revisions/:numero`, `POST /projets-actes/:id/soumission`, `POST /projets-actes/:id/abandon` (rôle configurable `PROJETS_ACTES_ROLES_REDACTION`). Écrans livrés (`/courrier`, lecture seule pour `DIRECTEUR_GENERAL`) : registres filtrés, enregistrement, fiche, scans, correction et annulation motivées, diffusion des actes et suivi des accusés. Projets d'actes (`/courrier/projets`) : rédaction, soumission, abandon. Modèles d'actes (`/courrier/modeles`) et annonces (`/annonces`). |
| `DAF` | Finance — engagement de dépense (F-02), pièces par type de dépense (F-03), liquidation (F-04), ordre de recettes (F-05) ; demandes de travaux (MB-01) : validation des devis | Backend livré (F-02) : constitution du dossier (`POST /engagements-depense`, `PATCH /engagements-depense/:id`, `POST .../pieces`, `PATCH .../pieces/:fichierId`, `POST .../transmission`, `POST .../annulation`) et lecture (`GET /engagements-depense`, `GET /engagements-depense/:id`). Rôle configurable (`ENGAGEMENT_ROLES_CONSTITUTION`). Référentiel des types de dépense et des pièces exigées (F-03, `/types-depense`), avec le contrôle financier (`ENGAGEMENT_TYPES_ROLES_GESTION`). Bon de liquidation d'un engagement pris en charge (F-04, `POST /liquidations-depense`, rôle configurable `LIQUIDATION_ROLES_CREATION`), lecture des liquidations et mandats ; notifiée du paiement et de l'annulation des mandats. Demandes de travaux (MB-01) : `GET /demandes-travaux/devis-a-valider`, `POST /demandes-travaux/:id/devis/:devisId/decision` (validation ou refus motivé), lecture des demandes ; rôle configurable (`TRAVAUX_ROLES_VALIDATION`, pour ajouter un suppléant). Ordres de recettes (F-05) : saisie, modification, pièces, émission et annulation (`/ordres-recettes`, `RECETTES_ROLES_SAISIE`) ; échéancier et réceptions des subventions trimestrielles, alertes de retard (`/subventions-trimestrielles`, `SUBVENTIONS_ROLES_GESTION`). Écrans livrés pour l'engagement (`/finance` : tableau de bord, liste filtrée, constitution, pièces, transmission, annulation) et les types de dépense (`/finance/types-depense`). Lecture des plans de passation et des marchés publics (F-06, `GET /plans-passation`, `GET /marches`, `GET /marches/retards` ; rôle configurable `MARCHES_ROLES_LECTURE`). |
| `CONTROLEUR_FINANCIER` | Finance — engagement de dépense (F-02), pièces par type de dépense (F-03), liquidation (F-04, lecture), ordre de recettes (F-05, lecture) | Backend livré (F-02) : visa ou rejet motivé (`POST /engagements-depense/:id/decision` sur un dossier `SOUMIS_CONTROLE`) et lecture. Rôle configurable (`ENGAGEMENT_ROLES_CONTROLE`). Tient avec la DAF le référentiel des types de dépense et des pièces exigées (F-03, `/types-depense`, `ENGAGEMENT_TYPES_ROLES_GESTION`). Lecture des liquidations et mandats (F-04, `GET /liquidations-depense`, `LIQUIDATION_ROLES_LECTURE`). Lecture des ordres de recettes et des subventions trimestrielles (F-05). Écrans livrés pour l'engagement (`/finance` : liste filtrée, visa ou rejet motivé) et les types de dépense (`/finance/types-depense`). Lecture des plans de passation et des marchés publics (F-06, `GET /plans-passation`, `GET /marches`, `GET /marches/retards` ; rôle configurable `MARCHES_ROLES_LECTURE`). |
| `AGENT_COMPTABLE` | Finance — engagement de dépense (F-02), mandats (F-04), ordre de recettes (F-05) | Backend livré (F-02) : prise en charge ou rejet motivé d'un dossier signé (`POST /engagements-depense/:id/decision`) et lecture. Rôle configurable (`ENGAGEMENT_ROLES_PRISE_EN_CHARGE`). Suivi des mandats (F-04) : `POST /liquidations-depense/:id/mandat/pret-a-payer`, `.../paiement`, `.../annulation` (motivée), lecture ; jamais le paiement d'une liquidation qu'il a établie. Rôle configurable (`LIQUIDATION_ROLES_MANDAT`). Ordres de recettes (F-05) : notifié à l'émission (signataire), constat du recouvrement (`POST /ordres-recettes/:id/recouvrement`, `RECETTES_ROLES_RECOUVREMENT`), pièces ; réceptions des subventions trimestrielles avec la DAF (`SUBVENTIONS_ROLES_GESTION`). Écrans livrés pour l'engagement seulement (`/finance` : liste filtrée, prise en charge ou rejet motivé). |
| `RESPONSABLE_MARCHES` | Finance — marchés publics (F-06) | Backend livré (F-06) : plans de passation par exercice et leurs lignes (`POST/GET /plans-passation`, `GET/PATCH /plans-passation/:id`, `POST/GET /plans-passation/:id/lignes`, `PATCH /plans-passation/:id/lignes/:ligneId`), marchés et transitions (`POST/GET /marches`, `GET /marches/:id`, `POST /marches/:id/{passation,attribution,execution,reception,liquidation,infructueux,annulation}`), retards (`GET /marches/retards`) et déclenchement des alertes de dépassement (`POST /marches/alertes`). Rôle configurable (`MARCHES_ROLES_GESTION`). Aucun écran. |
| `CHARGE_TRAVAUX` | Demandes de travaux, maintenance des bâtiments (MB-01) ; énergie (MB-02) | Backend livré (MB-01) : constat, devis, exécution, rapport, clôture et annulation (`POST /demandes-travaux/:id/{constat,devis,execution,rapport,cloture,annulation}`), pièces (`POST /demandes-travaux/:id/pieces`), lecture de toutes les demandes (`GET /demandes-travaux`, registre par local avec `?localId=`). Rôle configurable (`TRAVAUX_ROLES_TRAITEMENT`). Énergie (MB-02) : relevés de carburant et coupures (`POST /groupes-electrogenes/:id/releves`, `POST /coupures-courant`), gestion des groupes électrogènes, alerte de niveau bas ; rôles configurables (`ENERGIE_ROLES_*`). Aucun écran. |
| `RESPONSABLE_PUBLICATIONS` | Éditions universitaires (E-01) | Backend livré (E-01) : notices (`POST/GET /publications`, `GET/PUT /publications/:id`), pièces, transmission au comité de lecture, avis, ISBN, parution, copie à la Bibliothèque et retrait (`POST /publications/:id/{pieces,transmission,avis,isbn,publication,depot-bibliotheque,retrait}`) ; la décision du comité revient à `DGA_RECHERCHE`. Rôles configurables (`EDITIONS_ROLES_*`). Compte de test : `responsable_publications@isseg.local`. Écrans livrés (`/publications`). |
| `DGA_RECHERCHE` | Éditions universitaires (E-01) : décision du comité de lecture | Backend livré : lecture de tous les dossiers (`GET /publications`, `GET /publications/:id`) et décision motivée (`POST /publications/:id/decision`, `EDITIONS_ROLES_DECISION`). Rôle créé par le seed ; sur une base déjà en service, le créer dans l'administration ou relancer le seed, puis l'attribuer. Compte de test : `dga_recherche@isseg.local`. Écrans livrés (`/publications`) : arrivée sur les publications en lecture, avis et fichiers, décision du comité. |

**Requêtes informatiques — étapes** : `OUVERTE` → `EN_COURS` → `CLOTUREE`, sans
saut (décision du 28/12/2026). La prise en charge se fait par
`PATCH /requetes/:id/prendre-en-charge` (technicien du sous-service,
`RESPONSABLE_IT` ou `ADMIN`) ou par la première intervention d'un technicien.
La clôture d'une requête encore ouverte est refusée (409). Aucune intervention
n'est exigée avant la clôture.

**Requêtes informatiques — demandeur prévenu** : la personne qui a ouvert une
requête reçoit une notification à la prise en charge et à la clôture, avec un lien vers sa fiche (`/assistance/:id`). Rien quand
elle est elle-même l'auteur de l'action, ni pour les interventions suivantes ;
ni la description ni le compte rendu ne sont recopiés.

**Attestation Support IT — document numéroté** : une formation réussie
(`POST /inscriptions-support-it/:id/evaluation`) demande aussitôt un document
du socle B-06 : numéro du registre `ATTESTATIONS_SUPPORT_IT`, modèle
`ATTESTATION_SUPPORT_IT_V1` (worker), PDF avec QR code de vérification. Il
porte le participant, la formation, son niveau et la date de réussite, jamais
la note. Lecture (fiche et PDF) : le participant, `RESPONSABLE_IT` et la
personne qui l'a demandé. `GET /inscriptions-support-it` et sa fiche donnent
`reussite` et la dernière `attestation`. Écrans livrés : demande et PDF dans
`/it/inscriptions`, téléchargement par le participant dans
`/assistance/formations`.
- **Prérequis d'exploitation** : l'`ADMIN` crée le registre
  `ATTESTATIONS_SUPPORT_IT` ; le worker doit générer les PDF
  (`DOCUMENTS_ACTIFS=true`). Sans registre, l'évaluation est enregistrée quand
  même et l'attestation se demande ensuite par
  `POST /inscriptions-support-it/:id/attestation` (`RESPONSABLE_IT`, `ADMIN`),
  aussi pour les réussites antérieures. Une attestation en vigueur est
  renvoyée telle quelle ; une attestation révoquée peut être remplacée.
- **À arrêter par l'ISSEG** : signataire et valeur de l'attestation. En
  attendant, le PDF ne porte ni signature ni cachet.

**Migration Prisma du module Support IT** : appliquée sur `isseg_test`
(25/08) puis sur `isseg` (dev, 26/08) après feu vert explicite de
l'utilisateur. Supprime aussi l'ancien modèle `Message` (Parent), mort
et jamais branché (0 ligne en base sur les deux bases, vérifié avant
suppression), remplacé par `MessageInterne` — module transverse
(`apps/api/src/messagerie/`), hors périmètre Support IT, ouvert à tout
compte authentifié.

## Tableau de bord de l'administration (`/admin`)

Compteurs et aperçus lus sur les routes ouvertes à `ADMIN` : étudiants inscrits
(`GET /dossiers-inscription/stats`), dossiers soumis et derniers dossiers
(`GET /dossiers-inscription`), prêts (`GET /bibliotheque/stats/dashboard`),
demandes de support ouvertes (`GET /requetes?statut=OUVERTE`). `SUPER_ADMIN`
ouvre l'espace mais l'API lui refuse ces données : un message le dit.

Éléments de la maquette retirés, faute de donnée derrière :

- **Taux de paiement** : les frais d'inscription se paient sur
  parcoursupguinee.org et aucun taux global n'existe côté ISSEG. À rouvrir si
  un indicateur est défini avec la Scolarité ou la DAF ;
- **Évolution mensuelle des inscriptions et abandons** : demande une route
  d'agrégation, à créer si la direction en confirme le besoin ;
- **menus Étudiants, Cours, Paiements, Rapports, icône Messages et onglet
  Intégrations** : ils n'ouvraient aucun écran.

## Points ouverts — circuit de validation des notes

- **Modèle (N-01)** : `LotNotes` (un lot par cours-classe, année universitaire
  et session) et `DecisionLotNotes` (historique : étape, décision, approbateur,
  date, motif). Routes `POST /lots-notes` (enseignant titulaire ou ADMIN),
  `GET /lots-notes`, `GET /lots-notes/:id`.
- **Feuille de notes de l'enseignant** : `GET /cours-classes/:id/annees` (années
  où constituer un lot) et `GET /cours-classes/:id/etudiants?anneeId=` (étudiants
  de la classe avec leurs notes dans ce cours, consultation journalisée).
  `ENSEIGNANT` titulaire du cours uniquement, aucun rôle dispensé : le
  référentiel des années et la liste des inscriptions restent fermés à ce rôle.
- **Transitions (N-03, livrées le 23/12/2026)** :
  `POST /lots-notes/:id/decisions` (`APPROUVE`, `REJETE`, `RENVOYE`, motif
  obligatoire pour les deux derniers, version du lot exigée) et
  `GET /lots-notes/a-decider` (lots sur lesquels l'appelant peut décider).
  En une transaction : étape suivante sous verrou optimiste, ligne
  `DecisionLotNotes`, audit `UPDATE`, notification des comptes habilités à
  l'étape résultante. Soumission (approbation à la saisie) refusée pour un lot
  sans note. Séparation des rôles : le titulaire du cours ne décide qu'à la
  saisie et à la présentation aux étudiants (N-02b). ADMIN ne décide que s'il
  est configuré.
- **Notes d'un lot** : `GET /notes-etudiant?lotId=` renvoie les notes du
  cours-classe, de l'année et de la session du lot, groupées par étudiant, dans
  la portée de lecture habituelle (B-03) ; consultation journalisée. **À décider
  par l'ISSEG** : `DIRECTEUR_GENERAL` ne lit pas les notes avant publication, il
  décide donc au Grand Conseil sur l'état du lot, son historique et la
  présentation aux étudiants, sans voir les notes.
- **Écrans des validateurs** (`/pedagogie/lots-notes`, `CHEF_SECTION`,
  `CHEF_DEPARTEMENT`, `DGA_ETUDES`, `DIRECTEUR_GENERAL`) : lots à décider ou par
  étape, fiche (notes par étudiant, bilan de la présentation et contestations,
  historique), puis approbation confirmée, renvoi ou rejet motivés. L'écran
  reprend les rôles **par défaut** de chaque étape : si `CIRCUIT_NOTES_ROLES_*`
  change, reporter la valeur dans `apps/web/src/app/pedagogie/_lib/lots-notes.ts`
  (l'API reste seule juge du droit de décider). Le lien de dépôt des
  notifications ouvre la même fiche.
- **Écrans des notes publiées** (`/scolarite/notes`, `/pedagogie/depots`) : même
  liste et même fiche pour la Scolarité et le secrétariat de département. Le
  layout de `/pedagogie` conduit chaque destinataire d'une notification à
  l'écran de son rôle (`adresseDuLot`). `ADMIN`, que l'API admet encore, n'a pas
  d'entrée de menu.
- **Écrans de l'enseignant** (`/enseignant`) : `cours/:id` (année, session,
  épreuves, notes par page d'étudiants) et `lots-notes` (même liste et même
  fiche que les validateurs). Les notes partent une par une, sans nouvel essai
  automatique ; celles qui ne sont pas confirmées restent à l'écran. L'API ne
  signale pas les étudiants sans note à la soumission : l'écran le rappelle.
- **Publication (N-04, livrée le 23/12/2026)** : l'approbation au Grand Conseil
  fait passer le lot à `PUBLIE` et date `publieLe` (contrainte CHECK : date
  renseignée si et seulement si le lot est publié). Dans la même transaction
  (délai porté à 20 s) : une ligne `CommunicationNotesEtudiant` par étudiant
  noté du lot (date de mise à disposition), notification de ces étudiants
  (lien `/etudiant/resultats`) et des destinataires du **dépôt unique**
  (spécification Chefs de département § 3.3 : département, Scolarité, DGA
  Études). Audit `UPDATE` du lot avec le nombre d'étudiants ; une entrée
  d'audit par notification, écrites en une requête (`AuditService.recordMany`).
  Routes de lecture, chacune journalisée comme consultation :
  - `GET /lots-notes/:id/depot` : étudiants du lot (paginés par nom), notes et
    preuve de communication ; `SCOLARITE`, `DGA_ETUDES`, `DIRECTEUR_GENERAL`,
    `ADMIN` pour tout lot, `CHEF_DEPARTEMENT`, `SECRETAIRE_DEPARTEMENT`,
    `CHEF_SECTION` dans leur périmètre, `ENSEIGNANT` pour ses cours ; `409`
    avant publication ;
  - `GET /lots-notes/depots` : lots publiés dont l'appelant peut ouvrir le
    dépôt (mêmes rôles, même périmètre), derniers publiés d'abord ; filtres
    `anneeId`, `session` et `q` (cours, classe, année). Sans note ni étudiant,
    donc non journalisée ;
  - `GET /resultats` (`ETUDIANT`) : ses lots publiés, les plus récents
    d'abord ; la première lecture d'un lot renseigne `consulteLe` (une seule
    fois, audit `UPDATE` de la communication).
- **Hypothèses N-04 (à confirmer)** :
  - le département destinataire du dépôt est représenté par son directeur et
    ses secrétaires (`SECRETAIRE_DEPARTEMENT` de la fiche du personnel) ; les
    chefs de section lisent le dépôt de leur périmètre sans être notifiés ;
  - la Scolarité et la DGA Études : tous leurs comptes actifs (100 au plus par
    notification, comme pour les étapes) ;
  - `ADMIN` lit le dépôt, comme il lit déjà les notes (`GET /notes-etudiant`) :
    à revoir au titre du moindre privilège (REGLES § 5 règle 2) ;
  - la consultation des résultats n'exige pas la régularité de l'étudiant
    (exigée pour les relevés officiels, N-08) ;
  - le dépôt est consultable dans l'application ; aucun fichier PDF n'est
    produit (relevés : N-08).
- **Réclamations après publication (N-05, livrées le 24/12/2026)** : modèles
  `ReclamationNotes` (statut `DEPOSEE` → `FONDEE` ou `NON_FONDEE`, puis
  `FONDEE` → `CORRIGEE` à l'approbation d'une correction qui la cite (N-06), motif de
  l'étudiant, note visée facultative, décideur, date et motif de la décision,
  version ; contraintes CHECK : motif non vide, décision complète si et
  seulement si la réclamation est décidée) et `EvenementReclamationNotes`
  (historique). Routes, aucune ouverte à `ADMIN` :
  - `POST /reclamations-notes` (`ETUDIANT`) : sur un lot publié qui lui a été
    communiqué, pendant la période ouverte ; une transaction verrouille sa
    communication (`FOR UPDATE`), refuse une seconde réclamation non instruite
    sur le même lot (`409`), écrit réclamation, historique et audit `CREATE`
    (sans le motif), notifie les comptes de l'étape Section du lot ;
  - `GET /reclamations-notes/miennes` (`ETUDIANT`) ;
  - `GET /reclamations-notes` (rôles de l'étape Section du circuit, lots de
    leur périmètre, hors cours dont ils sont titulaires ; `DGA_ETUDES` en
    supervision, lecture seule) et `GET /reclamations-notes/:id` (mêmes
    comptes et l'étudiant auteur ; `404` sinon) ;
  - `POST /reclamations-notes/:id/decision` (habilités à l'étape Section du
    lot) : `FONDEE` ou `NON_FONDEE`, motif obligatoire, version exigée ;
    historique, audit `UPDATE` (sans le motif), notification de l'étudiant ;
  - `GET /reclamations-notes/lots/:lotId/etat` : échéance, période ouverte,
    compteurs et clôture du lot (compteurs masqués à l'étudiant).
  Toutes les lectures sont journalisées comme consultations.
- **Écrans des réclamations** (`/pedagogie/reclamations-notes`) : décision par le
  chef de section, suivi par la DGA Études. L'écran reprend le rôle de décision
  **par défaut** : si `CIRCUIT_NOTES_ROLES_SECTION` change, reporter la valeur
  dans `apps/web/src/app/pedagogie/_lib/reclamations.ts`.
- **Hypothèses N-05 (à confirmer)** :
  - durée de la période de réclamation : **15 jours** après `publieLe`,
    hypothèse non sourcée, paramétrable par `NOTES_RECLAMATION_DUREE_JOURS`
    (1 à 90, `reclamations-notes.config.ts`). L'échéance est calculée à la
    lecture : modifier la variable déplace aussi l'échéance des lots déjà
    publiés ;
  - une seule réclamation non instruite par étudiant et par lot (elle peut
    viser une note précise) ; un nouveau dépôt est possible après décision,
    tant que la période est ouverte ;
  - instruction par les rôles de l'étape Section du circuit
    (`CIRCUIT_NOTES_ROLES_SECTION`, `CHEF_SECTION` par défaut), dans leur
    périmètre, jamais par le titulaire du cours ; la DGA Études supervise
    sans décider ;
  - une décision reste possible après l'échéance ; aucun délai d'instruction
    n'est imposé ;
  - clôture **calculée**, sans statut stocké : période écoulée, aucune
    réclamation `DEPOSEE` ni `FONDEE`. Une réclamation `FONDEE` bloque la
    clôture jusqu'à l'approbation d'une correction formelle qui la cite
    (N-06), qui la fait passer à `CORRIGEE` ; compteur `corrigees` dans l'état
    du lot.
- **Hypothèses de première version (D-02 à trancher par l'ISSEG)** :
  - rôles par étape, **en configuration** (`CIRCUIT_NOTES_ROLES_<ETAPE>`,
    `apps/api/src/pedagogie/lot-notes/circuit-notes.config.ts`), par défaut :
    saisie → `ENSEIGNANT` titulaire ; section et comité de programme →
    `CHEF_SECTION` (le même chef décide donc deux fois) ; conseil de
    département → `CHEF_DEPARTEMENT` ; commission pédagogique → `DGA_ETUDES` ;
    Grand Conseil → `DIRECTEUR_GENERAL`. Un rôle ajouté par configuration
    décide, mais n'obtient pas la lecture générale des lots et des notes sans
    modification du code ;
  - un rejet renvoie à la saisie enseignant, un renvoi à l'étape précédente
    (dans le code, `circuit-notes.ts`) ;
  - destinataires d'étape : chef de la section de la filière, directeur du
    département, tous les comptes actifs `DGA_ETUDES` ou `DIRECTEUR_GENERAL`. Sans compte
    désigné, la décision est enregistrée, un avertissement est journalisé et le
    lot attend à cette étape ;
  - la présentation des notes aux étudiants avant la section est insérée dans
    le circuit depuis N-02b (voir ci-dessous).
- **Présentation aux étudiants (N-02b, livrée le 23/12/2026)** : étape
  `PRESENTATION_ETUDIANTS` entre la saisie et la section (entretien Groupe 3,
  REGLES § 6.1). La soumission du lot par le titulaire l'y fait passer et ouvre
  une présentation (`PresentationLotNotes`, numérotée) : une réponse
  `EN_ATTENTE` par étudiant noté (`ReponsePresentationEtudiant`), échéance au
  délai configuré, étudiants notifiés (lien `/etudiant/presentations-notes`).
  Les notes restent verrouillées (N-02). Routes :
  - `GET /presentations-notes` (`ETUDIANT`) : ses présentations ouvertes, avec
    ses notes du lot et sa réponse, paginées ; consultation journalisée ;
  - `POST /presentations-notes/:reponseId/reponse` (`ETUDIANT`) : `VALIDE`, ou
    `CONTESTE` avec un motif ; une seule réponse, avant l'échéance ; le
    titulaire est notifié d'une contestation (sans le motif) ;
  - `GET /lots-notes/:id/presentation` : état de la dernière présentation et
    réponses (paginées par nom, filtre `reponse`, motifs compris, sans les
    notes) ; `ADMIN`, `DGA_ETUDES`, `DIRECTEUR_GENERAL` pour tout lot,
    `CHEF_DEPARTEMENT`, `SECRETAIRE_DEPARTEMENT`, `CHEF_SECTION` dans leur
    périmètre, `ENSEIGNANT` pour ses cours ; consultation journalisée ;
  - `POST /lots-notes/:id/presentation/contestations/:reponseId/traitement`
    (`ENSEIGNANT` titulaire seulement) : réponse écrite à une contestation,
    étudiant notifié.
  La transmission à la section est l'approbation du titulaire à l'étape
  `PRESENTATION_ETUDIANTS` (`POST /lots-notes/:id/decisions`). Elle est refusée
  (`409`) tant qu'une contestation n'est pas traitée, et avant l'échéance si un
  étudiant n'a pas répondu. À la transmission, les réponses encore en attente
  passent à `SANS_REACTION`, datées : c'est la trace de l'absence de réaction.
  Un rejet ou un renvoi en saisie depuis la présentation l'interrompt (close,
  non transmise) ; la soumission suivante en ouvre une nouvelle. Contraintes
  CHECK sur la cohérence des compteurs, des dates et des réponses.
- **Hypothèses N-02b (à confirmer avec les chefs de département)** :
  - délai de réaction : **7 jours** par défaut, en configuration
    (`CIRCUIT_NOTES_DELAI_PRESENTATION_JOURS`, entier de 1 à 60) ; aucune
    durée n'est donnée par l'entretien ;
  - à l'échéance, l'absence de réaction vaut acceptation ; aucune réponse
    n'est reçue après l'échéance ;
  - une contestation se règle par une réponse écrite du titulaire, ou par le
    renvoi du lot en saisie pour corriger ; une contestation traitée ne bloque
    plus la transmission et l'étudiant n'a pas de second recours à ce stade
    (la réclamation après publication relève de N-05) ;
  - la décision de l'étape est prise par le titulaire (`ENSEIGNANT`,
    `CIRCUIT_NOTES_ROLES_PRESENTATION_ETUDIANTS`) ; le chef de section n'y a
    pas de rôle ;
  - un lot renvoyé de la section à la présentation n'est pas présenté de
    nouveau (ses notes n'ont pas changé) : le titulaire le retransmet ;
  - un lot déjà dans le circuit avant N-02b, sans présentation, est
    transmissible tel quel (trace `presentation: null` dans l'audit).
- **Correction après publication (N-06, livrée le 24/12/2026)** : seul chemin
  qui modifie une note d'un lot `PUBLIE` (le verrou N-02 reste entier pour la
  saisie directe). Modèles `CorrectionNotes` (demande : motif, réclamation
  citée facultative, statut `EN_ATTENTE`/`APPROUVEE`/`REFUSEE`, version,
  décideur, motif de décision, numéro de version rectificative) et
  `LigneCorrectionNotes` (note, ancienne et nouvelle valeur) ; compteur
  `LotNotes.versionRectificative` (exposé sur les lots et le dépôt).
  Contraintes CHECK : décision cohérente avec le statut, motif de refus non
  vide, décideur distinct du demandeur, nouvelle valeur positive et différente.
  Routes (`/corrections-notes`) :
  - `POST /` : demande motivée sur une ou plusieurs notes d'un lot publié
    (`409` avant publication ; une note ne figure que dans une demande en
    attente à la fois) ; les comptes habilités à décider sont notifiés ;
  - `GET /a-decider` : demandes en attente, hors demandes de l'appelant et lots
    de ses propres cours ; `POST /:id/decision` : approbation ou refus motivé,
    version de la demande exigée (verrou optimiste) ;
  - `GET /?lotId=` (historique d'un lot, périmètre du dépôt N-04) et
    `GET /:id` (demandeur, décideurs, lecteurs du dépôt ; sinon `404`), chaque
    lecture journalisée comme consultation.
  À l'approbation, en une transaction (20 s) : numéro de version rectificative
  du lot, notes modifiées seulement si elles valent encore la valeur relevée à
  la demande (sinon `409`, demande obsolète, rien n'est appliqué, aucun
  réessai), `NoteEtudiantHistory`, preuve de communication des étudiants
  concernés remise à zéro, audit (demande, lot, communications) et
  notifications (demandeur ; étudiants concernés ; destinataires du dépôt). Le
  refus ne notifie que le demandeur.
  Réclamation citée (`reclamationId`, clé étrangère vers `ReclamationNotes`) :
  contrôlée à la demande, sous verrou (même lot, statut `FONDEE`, aucune
  autre demande en attente qui la cite ; sinon `400` ou `409`) ; à
  l'approbation, passée à `CORRIGEE` dans la même transaction (historique de
  la réclamation, audit, auteur notifié avec les étudiants concernés). Un refus
  la laisse `FONDEE` : une nouvelle demande peut la citer.
- **Écrans des corrections** : demande depuis la fiche d'un lot publié (titulaire
  dans `/enseignant`, chef de section dans `/pedagogie`) ou depuis une
  réclamation fondée ; décision par le directeur général
  (`/pedagogie/corrections-notes`) ; historique sur la fiche du lot. Le layout de
  `/pedagogie` conduit l'enseignant à son espace (`adresseDeLaCorrection`).
  L'écran reprend les rôles **par défaut** : si `CORRECTION_NOTES_ROLES_*`
  change, reporter la valeur dans `apps/web/src/app/pedagogie/_lib/corrections.ts`.
- **Hypothèses N-06 (à confirmer)** :
  - rôles **en configuration** (`CORRECTION_NOTES_ROLES_DEMANDE`,
    `CORRECTION_NOTES_ROLES_DECISION`,
    `apps/api/src/pedagogie/correction-notes/correction-notes.config.ts`), par
    défaut : demande par l'`ENSEIGNANT` titulaire du cours ou le `CHEF_SECTION`
    de la filière ; décision par le `DIRECTEUR_GENERAL` (autorité de
    publication). Ni le demandeur ni le titulaire du cours ne décident ;
    `ADMIN` n'a aucun passe-droit ;
  - auteur de l'entrée `NoteEtudiantHistory` : le demandeur (auteur des
    valeurs rectifiées) ; l'approbateur figure dans la demande et l'audit ;
  - preuve de communication : la version rectifiée est une nouvelle mise à
    disposition (`misADispositionLe` re-daté, `consulteLe` remis à nul et
    re-daté à la prochaine lecture de l'étudiant) ; les dates précédentes sont
    conservées dans le journal d'audit ;
  - une demande cite au plus une réclamation, facultative : une correction
    peut naître d'une erreur constatée sans réclamation ;
  - décideurs notifiés sans filtre de périmètre (tous les comptes actifs du
    rôle, 100 au plus, hors demandeur et titulaire) ;
  - aucune borne de délai : une correction reste possible après la fin de la
    période de réclamation (N-05), une erreur matérielle pouvant être
    constatée tard ; aucun PDF produit (N-08).
- **Étapes** : l'enum `EtapeCircuitNotes` reprend les 6 niveaux du diagnostic,
  la présentation aux étudiants (N-02b) et `PUBLIE` ; modifier la liste impose
  une migration de l'enum.
- **Verrouillage des notes (N-02, livré le 23/12/2026)** : une note n'est
  créée, modifiée ou supprimée que si le lot dont elle relève (cours-classe de
  l'épreuve, année de l'inscription, session déduite du type d'épreuve) est à
  `SAISIE_ENSEIGNANT` ou n'existe pas encore ; sinon `409`, pour tous les rôles,
  ADMIN compris. Le lot est lu `FOR SHARE` dans la transaction de la note, ce
  qui la sérialise avec une transition concurrente du lot (N-03). Limite
  acceptée : un lot créé puis soumis pendant la transaction d'une note ne la
  bloque pas. Une modification après soumission passe par un rejet du lot
  (retour à la saisie, N-03) ou, après publication, une correction formelle
  (N-06).
- **Hors périmètre** : le calcul des moyennes relève de N-07 et les relevés de N-08 (ci-dessous).

## Points ouverts — cours et leur validation

- **Backend livré** (`apps/api/src/pedagogie/cours-scenarises/`). Jusque-là,
  seul le seed créait des cours : le circuit des notes ne pouvait servir
  qu'avec les données de démonstration.
- **Écrans livrés** : `/enseignant/mes-cours` (l'enseignant crée et révise ses
  cours), `/pedagogie/cours` (chef de département et DGA Études : liste,
  création pour un enseignant, décision, rattachement à une classe par la DGA
  Études) et `/admin/referentiels/cours` (`ADMIN` : rattachement et retrait
  d'une classe, possible tant qu'aucune épreuve n'y est ajoutée).
- **Routes** (`/api/v1/cours-scenarises`) : `GET` (paginé, recherche, statut,
  titulaire), `GET /:id` (contenu, décisions, `modifiable`, `decidable`),
  `POST`, `PUT /:id`, `POST /:id/decision`. Chaque écriture sur un cours porte
  la `version` lue (409 sinon).
- **Circuit** : `EN_ATTENTE` → `APPROUVE`, `A_REVISER` (motif ; le titulaire
  modifie, le cours repart en attente) ou `REJETE` (motif, définitif). Seul un
  cours approuvé se rattache à une classe (`POST /cours-classes`).
- **Droits** (CLAUDE.md, « Rôles académiques ») : saisie par `ENSEIGNANT` pour
  lui-même, `CHEF_DEPARTEMENT` pour les enseignants de son département,
  `DGA_ETUDES` pour tous ; décision par `DGA_ETUDES`, jamais sur un cours dont
  elle est titulaire. `ADMIN` lit seulement.
- **Données** : `ValidationCours` garde les décisions, dont l'auteur est
  désormais un compte (`decideurId`).
- **Hypothèses de première version (à confirmer avec la DGA Études)** :
  1. une seule validation, sans avis préalable du chef de département ;
  2. la DGA Études peut approuver un cours qu'elle a saisi pour un autre ;
  3. le code est saisi librement, faute de règle de codification ;
  4. un cours approuvé ne se modifie plus.
- **Reste à faire** : changer le titulaire d'un cours approuvé (départ d'un
  enseignant). L'effet sur les notes en cours et sur les inscriptions Moodle
  est à décider ; en attendant, un nouveau cours se crée sous un autre code.

## Points ouverts — écrans Moodle (B-10)

Écrans livrés : bouton « Ouvrir dans Moodle » sur la page de saisie de
l'enseignant ; bouton « Moodle » par classe sur la fiche d'un cours approuvé
(lien, et relance de la synchronisation pour `ADMIN`) ; relance pour un compte
`ETUDIANT` ou `ENSEIGNANT` dans les paramètres de l'administration. Les envois en
échec se suivent dans `/admin/supervision`.

- **Écran de l'étudiant livré** (`/etudiant/cours`) : ses cours approuvés de
  l'année active, avec leur adresse Moodle quand elle est disponible.
- **Régularité et cours en ligne, à confirmer** : la régularité est une condition
  d'accès aux cours en ligne, mais ni le lien Moodle ni l'inscription dans Moodle
  ne la vérifient aujourd'hui. À décider avec l'ISSEG : faut-il masquer le lien,
  ou suspendre l'accès dans Moodle ?
- Le lien apparaît dès que la création du cours est demandée : le cours peut
  n'être disponible dans Moodle qu'un moment après.
  `GET /cours-classes/:id/etat-moodle` donne l'état réel (non approuvé, jamais
  envoyé, en cours, disponible, en échec) ; l'enseignant et l'administration le
  lisent à la place du bouton tant que le cours ne s'ouvre pas.
- Une fois par minute, l'API relève les envois Moodle et les e-mails que le
  worker a abandonnés : ils passent en `FAILED` dans l'outbox, donc visibles et
  relançables dans `/admin/supervision`. Les PDF gardent leur propre relance, sur
  la fiche du document.

## Points ouverts — résultats annuels (N-07)

- **Backend livré le 24/12/2026** : moyennes pondérées par
  cours et générale, mention, crédits validés par année, dettes, rattrapage,
  progression vers l'objectif de crédits du diplôme. Calcul **à la demande**
  à partir des seuls lots publiés (N-04) ; aucun résultat n'est stocké, une
  correction (N-06) ou un changement de paramètres se reflète donc
  immédiatement.
- **Écrans de saisie livrés** (`/pedagogie`, `DGA_ETUDES` seul) : règles de
  calcul par filière et par année (`/pedagogie/regles-calcul`), reprise de la
  saisie la plus récente de la filière, relecture avant enregistrement ;
  coefficient et crédits des cours d'une classe (`/pedagogie/maquettes`). Aucune
  valeur n'est proposée d'office.
- **Écrans de consultation livrés** : choix de l'année et de la classe,
  résultats des étudiants par nom, puis détail cours par cours, dans
  `/pedagogie/resultats-annuels` (`DGA_ETUDES`, `CHEF_DEPARTEMENT`) et
  `/scolarite/resultats-annuels` (`SCOLARITE`). Un calcul impossible dit ce qui
  manque et mène la DGA Études à la saisie. **Pas encore d'écran pour
  `DIRECTEUR_GENERAL`, `CHEF_SECTION` et `SECRETAIRE_DEPARTEMENT`** : l'API leur
  ouvre les résultats mais pas la liste des classes, et un lot de notes ne porte
  pas l'identifiant de sa classe. Leur ouvrir cette liste est une décision de
  droits à prendre.
- **Paramètres (D-03 : aucune valeur par défaut)**, saisis par la DGA Études
  par filière et par année universitaire (`ParametresCalculResultats`) :
  poids CC, TP et examen, nombre de décimales (0 à 3) et mode d'arrondi
  (demi supérieur, demi pair, troncature), seuil de validation d'un cours,
  règle de rattrapage (remplace la moyenne du cours, remplace l'examen ou
  meilleure des deux), traitement d'une note manquante (cours incomplet ou
  zéro), barème des mentions (libellé et seuil, 10 au plus). Sans paramètres,
  tout calcul répond `409`. La répartition 30/20/50 évoquée n'est pas sourcée
  et n'est reprise nulle part.
- **Maquette** (`MaquetteCoursClasse`) : coefficient et crédits de chaque
  cours-classe, saisis par la DGA Études ; un cours publié sans maquette
  bloque le calcul de la classe (`409` qui nomme les cours).
- **Routes** :
  - `GET /parametres-calcul-resultats` (paginé), `GET` et
    `PUT /parametres-calcul-resultats/:filiereId/:anneeId` (création puis
    remplacement avec la version lue, verrou optimiste, audit des seuls champs
    modifiés) ;
  - `GET /maquettes-cours?classeId=` (paginé), `PUT /maquettes-cours/:coursClasseId` ;
  - `GET /resultats-annuels/classes/:classeId?anneeId=` (paginé par nom),
    `GET /resultats-annuels/etudiants/:etudiantId?anneeId=` (détail par cours,
    dettes, progression), `GET /resultats-annuels/moi` (`ETUDIANT`, année
    demandée ou dernière inscription).
- **Droits** : écriture `DGA_ETUDES` seul ; lecture des paramètres et des
  résultats `SCOLARITE`, `DGA_ETUDES`, `DIRECTEUR_GENERAL` pour tout,
  `CHEF_DEPARTEMENT`, `CHEF_SECTION`, `SECRETAIRE_DEPARTEMENT` dans leur
  périmètre (B-03 ; hors périmètre : `404`). `ENSEIGNANT` et `ADMIN` n'y ont
  pas accès (moindre privilège). Chaque lecture nominative est journalisée
  (`READ` sur la classe ou l'étudiant).
- **Objectif de crédits** : 129 (entretien), modifiable par
  `RESULTATS_CREDITS_OBJECTIF_DIPLOME`.
- **Hypothèses de première version (à confirmer avec la DGA Études)** :
  1. moyenne d'un cours : moyenne pondérée des types d'épreuve organisés et de
     poids non nul, poids renormalisés ; plusieurs épreuves d'un même type
     sont moyennées à parts égales ;
  2. une épreuve est « organisée » pour l'année dès qu'une note y est saisie
     (les épreuves et les cours-classes ne portent pas d'année) ; un cours
     appartient à l'année de la classe s'il a un lot de session normale ;
  3. rattrapage : seulement pour un cours non validé (dette) et seulement une
     fois le lot de rattrapage publié ;
  4. arrondi de chaque moyenne de cours, puis de la moyenne générale calculée
     sur les moyennes arrondies ;
  5. **aucune compensation** entre cours : un cours sous le seuil reste une
     dette, quelle que soit la moyenne générale ;
  6. moyenne générale et mention seulement quand tous les cours de l'année
     sont calculés ; sinon résultat « incomplet » avec crédits partiels ;
  7. la règle « 3 évaluations pour un module de 6 crédits » n'est pas
     imposée ;
  8. les paramètres restent modifiables après publication (modification
     auditée) : à verrouiller si l'ISSEG le décide.
- **Pour les relevés (N-08)** : `ResultatsAnnuelsService.calculerPourEtudiant`
  et `calculerPourInscriptions` calculent sans contrôle d'accès ni journal,
  qui restent à la charge de l'appelant.

## Points ouverts — règles de prêt de la Bibliothèque

- **Valeurs à confirmer avec la Bibliothèque** : durées, emprunts simultanés
  et renouvellements par type d'abonné ne figurent dans aucun entretien. Les
  valeurs de travail (14 j / 3 / 1 pour L1-L2, 21 j / 5 / 1 pour L3-M2,
  30 j / 10 / 2 pour les enseignants, 14 j / 3 / 1 pour le personnel) sont
  désormais des **défauts de configuration** (B-09) : variables
  `BIBLIOTHEQUE_PRET_<TYPE_ABONNE>_DUREE_JOURS|EMPRUNTS_MAX|RENOUVELLEMENTS_MAX`,
  documentées dans `.env.example`. La décision changera une variable, pas le
  code.
- Le quota et la durée sont recopiés sur l'`Abonne` à sa création : une
  nouvelle valeur ne s'applique pas aux abonnés existants (pas de reprise
  automatique). Aucun endpoint de renouvellement n'existe encore ; la
  condition « si aucune réservation en attente » n'est donc pas appliquée.
- **Appels simultanés** : le plafond, le stock et le retour sont contrôlés dans la
  transaction, sous verrou (abonné, puis ouvrage) ; un refus reste un 409. En
  base, l'index partiel `Reservation_abonneId_ouvrageId_en_attente_key` interdit
  deux réservations en attente du même ouvrage par abonné, et une contrainte
  garde le stock entre 0 et le nombre d'exemplaires. La migration
  `20261227010000_bibliotheque_concurrence` s'arrête sans rien modifier si des
  réservations en double existent déjà : la requête pour les lister figure dans
  le fichier. Les réservations sont désormais auditées.
- Pénalités de retard : non sourcées et non calculées (le champ
  `Emprunt.montantPenalite` n'est alimenté par aucun code) — hors B-09.

## Points ouverts — référentiel du personnel (B-02)

- **Listes de choix** (`ADMIN`, `RH`) : `GET /personnels/comptes-disponibles`
  (comptes actifs sans fiche, étudiants écartés ; nom, prénom, e-mail) et
  `GET /personnels/departements` (identifiant et nom). `RH` ne lit ni
  `/utilisateurs` ni `/departements` : ces deux routes ne lui donnent que ce
  qu'il faut pour créer une fiche.
- **Salaire isolé** : `Personnel.salaire` est devenu facultatif et n'est ni
  lu, ni écrit, ni renvoyé, ni journalisé par `/personnels`. Il relèvera du
  futur module de paie, avec ses propres droits.
- **Statut d'emploi** : liste de première version (`FONCTIONNAIRE`,
  `CONTRACTUEL`, `VACATAIRE`) à confirmer avec les ressources humaines.
  Les fiches antérieures à B-02 ont reçu `FONCTIONNAIRE` par défaut lors de la
  migration : à revoir fiche par fiche.
- **Fiche d'enseignant** : `PUT /personnels/:id/enseignant` (`ADMIN`, `RH` ;
  spécialité et grade) crée ou remplace la fiche qui permet d'être titulaire
  d'un cours ; `GET /personnels?enseignant=true` liste ces personnes. Pas de
  suppression : un départ désactive la fiche du personnel. La route n'attribue
  pas le rôle `ENSEIGNANT` au compte, nécessaire pour saisir des notes : c'est
  l'administration qui le donne. Le grade est un texte libre, faute de liste
  officielle. Écran livré sur la fiche du personnel (`/rh/:id`), avec un filtre
  « Enseignants » dans la liste.
- **Périmètre** : depuis B-03, `CHEF_DEPARTEMENT` ne lit que le personnel
  rattaché au département qu'il dirige (`Personnel.departementId`) ; une fiche
  d'un autre département répond 404.

## Points ouverts — sections académiques et périmètre (B-03)

- **Écrans livrés** : liste, création, fiche, désignation et retrait du chef,
  désactivation, sur `/admin/referentiels/sections` (`ADMIN`) et
  `/pedagogie/sections` (`DGA_ETUDES`) ; lecture seule sur `/pedagogie/sections`
  pour `CHEF_DEPARTEMENT`, `CHEF_SECTION` et `SECRETAIRE_DEPARTEMENT`, dans leur
  périmètre. Le rattachement d'une filière se fait sur sa fiche (`ADMIN`).
  Désigner un chef ne lui donne pas le rôle `CHEF_SECTION`, qui s'attribue dans
  les paramètres des utilisateurs : l'écran le rappelle.
- **Arborescence à valider avec l'ISSEG** : la chaîne département → section →
  filière est modélisée (`SectionAcademique`, `Filiere.sectionId` facultatif),
  mais aucune section réelle n'est connue. Le seed n'en crée aucune ; les
  filières existantes restent sans section. Seule règle imposée : une filière
  rattachée à une section appartient au même département qu'elle.
- **Secrétaire de département (hypothèse de première version)** : aucun lien
  dédié n'existe ; son périmètre est le département de rattachement de sa fiche
  du personnel (`Personnel.departementId`). À confirmer ; un lien explicite
  (comme `Departement.directeurId` pour le chef) serait à créer sinon.
- **Rattachements utilisés** (une seule source par rôle) : chef de département
  = `Departement.directeurId` ; chef de section = `SectionAcademique.chefSectionId`
  (sections actives seulement) ; la fiche du personnel doit être active. Un
  chef sans rattachement ne voit rien (avertissement journalisé), jamais tout.
- **Accès encore fermés à `CHEF_SECTION` et `SECRETAIRE_DEPARTEMENT`** : ils ne
  lisent que `/sections`. Les ouvrir aux filières, classes, notes ou au
  personnel est une décision de droits (N-03, S-04), le filtre de périmètre
  étant déjà prêt.
- **Lectures non filtrées** : `GET /cours-classes/:id/lien-moodle` reste ouvert à
  `CHEF_DEPARTEMENT` pour tout cours-classe (lien seul, accès contrôlé par
  Moodle). Les années universitaires ne relèvent d'aucun département.
- **Comportements ENSEIGNANT conservés tels quels** (hors périmètre de B-03,
  à revoir) : un enseignant lit toutes les épreuves, et le détail de n'importe
  quel cours-classe ou note par identifiant ; seules les listes de cours-classes
  et de notes, et les lots, sont restreintes à ses cours.
- **Désignation du directeur de département** : `PATCH /departements/:id`
  n'exige pas une fiche du personnel active (contrairement au chef de section) ;
  une fiche désactivée ne donne de toute façon aucun périmètre. Écran livré sur
  la fiche du département (`/admin/referentiels/departements/:id`), qui ne
  propose que des personnes en activité.

## Points ouverts — import des exports Parcoursup (S-02)

Backend livré (S-02, `apps/api/src/scolarite/import-parcoursup/`). Aucune API
Parcoursup n'est supposée : la Scolarité dépose un fichier CSV exporté de la
plateforme du ministère. Écrans livrés (`/scolarite/imports`, `SCOLARITE` ;
`ADMIN` en lecture) : dépôt, contrôle ligne par ligne, écart motivé, abandon,
validation puis création des dossiers par lots, avec reprise après une coupure.

- **Routes** (`SCOLARITE` en écriture, `SCOLARITE` et `ADMIN` en lecture) :
  `POST /imports-parcoursup` (multipart : `fichier`, `anneeId`,
  `classeParDefautId` facultatif), `GET /imports-parcoursup`, `GET
  /imports-parcoursup/:id` (rapport de réconciliation), `GET
  /imports-parcoursup/:id/lignes?statut=` (consultation journalisée), `POST
  /imports-parcoursup/:id/lignes/:ligneId/ecart` (motif), `POST
  /imports-parcoursup/:id/validation`, `POST /imports-parcoursup/:id/application`
  (à rappeler tant que `restantes` > 0), `POST /imports-parcoursup/:id/abandon`
  (motif).
- **Rien n'est créé avant la validation** : le dépôt analyse chaque ligne et lui
  donne un sort — `A_CREER`, `A_RATTACHER` (étudiant connu, dossier de l'année à
  créer), `DOUBLON`, `REJETEE` (avec toutes les raisons). L'application crée le
  compte inactif, l'étudiant et un dossier `BROUILLON` : pièces, reçu Parcoursup
  et validation physique suivent le circuit ordinaire, l'import n'inscrit
  personne et n'attribue aucun matricule.
- **Rejouable sans doublon** : une transaction par ligne ; après une coupure, la
  même requête reprend la suite ; un fichier déjà importé ne donne que des
  doublons. Le rapprochement est refait au moment d'appliquer.
- **Correspondance vérifiée, jamais déduite** : un INE connu n'est rapproché que
  si nom, prénom et date de naissance concordent (casse et accents
  indifférents). Une identité connue sans INE, ou sous un autre INE, est
  rejetée : la Scolarité saisit l'INE sur la fiche (`PATCH /etudiants/:id`) puis
  redépose le fichier. Une fiche existante n'est jamais modifiée.
- **Hypothèses de première version (à confirmer avec la Scolarité, D-05)** :
  1. le format officiel de l'export n'est pas connu : en-têtes reconnus
     paramétrables (`PARCOURSUP_COLONNE_*`), CSV seulement (un classeur Excel
     est à enregistrer en CSV), UTF-8, UTF-16 ou Windows-1252 ;
  2. INE, nom, prénom, e-mail et date de naissance obligatoires (les quatre
     derniers le sont déjà pour créer un étudiant) : une ligne sans e-mail est
     rejetée, aucune adresse n'est inventée. **Si l'export ne contient pas
     d'e-mail, la règle est à trancher** ;
  3. dates `AAAA-MM-JJ` ou `JJ/MM/AAAA` ;
  4. classe lue par son code (`Classe.codeClasse`) ou choisie pour tout le
     fichier ; aucune correspondance filière Parcoursup → classe n'est supposée ;
  5. deux homonymes nés le même jour ne passent pas par l'import : le second se
     saisit à la main.
- **À décider** : durée de conservation des lignes (identités) des imports
  terminés ou abandonnés. Le fichier lui-même n'est pas conservé, seulement son
  empreinte.

## Points ouverts — preuve de paiement Parcoursup et régularité (S-01b)

Backend livré (S-01b, `apps/api/src/scolarite/preuves-paiement/` et
`scolarite/regularity/`). Les frais d'inscription et de réinscription sont
payés exclusivement sur parcoursupguinee.org : l'ISSEG n'encaisse rien, la
Scolarité constate le reçu sur le dossier d'inscription.

- **Routes** (`SCOLARITE` en écriture, `SCOLARITE` et `ADMIN` en lecture) :
  `POST /dossiers-inscription/:id/preuves-paiement` (référence, date, montant
  facultatif ; idempotent sur le même reçu), `POST
  /dossiers-inscription/:id/preuves-paiement/:preuveId/annulation` (motif
  obligatoire), `GET /dossiers-inscription/:id/preuves-paiement` (paginé,
  consultation journalisée).
- **Garanties** : une référence n'est en vigueur que sur un seul dossier, un
  dossier n'a qu'une preuve en vigueur (index uniques en base, y compris sous
  concurrence) ; aucune preuve n'est modifiée ni supprimée, une erreur se
  corrige par annulation motivée puis nouvelle saisie ; chaque saisie et
  annulation est auditée.
- **Régularité recalculée** : inscription active + preuve en vigueur sur le
  dossier de la même année + aucun abandon sans reprise accordée. Les frais
  de scolarité (`FraisScolarite`, `Transaction`) ne sont plus lus ; ces
  tables restent sans route.
- **Hypothèses de première version (à confirmer avec la Scolarité)**, chacune
  débrayable par variable d'environnement (`.env.example`) :
  1. un dossier ne passe à `INSCRIT` qu'avec une preuve en vigueur
     (`SCOLARITE_INSCRIPTION_PREUVE_PAIEMENT_OBLIGATOIRE`) ; aucun cas
     d'exonération n'est modélisé ;
  2. la preuve se saisit sur un dossier `EN_TRAITEMENT` (validation physique)
     ou déjà `INSCRIT` (régularisation) ;
  3. référence normalisée (espaces retirés, majuscules ; lettres, chiffres
     et `- _ / .`) : le format réel des reçus Parcoursup n'est pas connu ;
     date de paiement non postérieure au jour de saisie ; montant en GNF
     facultatif, non contrôlé contre un barème ;
  4. preuve en vigueur exigée pour la régularité
     (`SCOLARITE_REGULARITE_PREUVE_PAIEMENT`) et abandon bloquant
     (`SCOLARITE_REGULARITE_ABANDON_BLOQUANT`) ; congé académique accordé
     en cours bloquant (`SCOLARITE_REGULARITE_CONGE_BLOQUANT`, S-06).
- **Inscription de l'année** (branche `feat/api-inscription-a-la-validation`) :
  le passage d'un dossier à `INSCRIT` crée, dans la même transaction,
  l'`Inscription` (rattachement de l'étudiant à la classe du dossier pour
  l'année) dont partent régularité, notes et relevés ; son identifiant est
  renvoyé par la transition et porté par l'événement d'outbox. Une
  inscription préexistante (reprise de données) est reprise si elle porte la
  même classe ; dans une autre classe, la validation est refusée (`409`) :
  la Scolarité doit d'abord corriger l'une ou l'autre, aucune route ne le
  permettant encore. Les inscriptions des années précédentes restent
  actives (`estActive` ne marque que l'abandon) ; la régularité retient la
  plus récente. Migration `20261224160000_inscriptions_dossiers_inscrits` :
  crée l'inscription manquante des dossiers déjà `INSCRIT`, inactive en cas
  d'abandon sans reprise accordée, sans toucher aux inscriptions existantes.
- **Seed** : les trois étudiants de démonstration reçoivent un dossier
  `INSCRIT` avec une preuve fictive (`DEMO-<matricule>`).

## Points ouverts — congés académiques (S-06)

Backend livré (S-06, `apps/api/src/scolarite/conges/`) : demande de congé
académique constituée par la Scolarité, instruite par le moteur de circuits
(C-04), prise en compte par la régularité. L'étudiant suit ses demandes
(`/etudiant/conges`), la Scolarité les constitue et donne son avis
(`/scolarite/conges`), la direction décide (`/direction/conges`).

- **Sources** : analyse des entretiens (§ 4.2) — décision du DG, durée d'un an
  au plus, pièces exigées selon le motif ; plan backend (S-06) — motifs
  maladie, voyage, double inscription, accident, avis de la Scolarité.
- **Routes** : `POST /conges-academiques` (brouillon, par matricule ; étudiant
  avec une inscription active), `GET /conges-academiques` (filtres `statut`,
  `etudiantId`, `anneeId`, recherche `q` ; paginé), `GET
  /conges-academiques/miens` (étudiant connecté, hors brouillons), `GET
  /conges-academiques/:id` (pièces, étape du circuit ; rôles de lecture ou
  étudiant concerné, 404 sinon), `PATCH /conges-academiques/:id` (brouillon),
  `POST .../:id/pieces` (fichier déposé par `POST /fichiers` avec
  `entity=CongeAcademique`), `POST .../:id/soumission`, `POST
  .../:id/annulation` (motif). Verrou optimiste (`version`) partout.
- **Instruction** : la soumission lance le circuit `CONGE_ACADEMIQUE` (C-04)
  — avis de la Scolarité (5 jours), décision du directeur général
  (10 jours). La décision se prend par `POST
  /circuits/instances/:id/decisions` ; l'issue (accordé, refusé, annulé) est
  appliquée à la demande dans la même transaction, puis notifiée à
  l'étudiant et à l'agent qui l'a saisie. Le moteur interdit à l'agent qui a
  soumis la demande d'en prendre la décision. Choix du moteur plutôt qu'un
  circuit propre : mêmes besoins (étapes, rôles paramétrables, échéances,
  relances, historique) que la reprise de cours.
- **Règles** : une seule demande en cours (brouillon ou instruction) par
  étudiant, garantie en base ; aucune période ne chevauche un congé déjà
  accordé (409) ; pièces jusqu'à la décision, sans retrait ; un congé
  accordé qui couvre la date du jour rend l'étudiant irrégulier (bibliothèque,
  relevés…). Contraintes CHECK : dates ordonnées, copie « en cours »
  cohérente avec le statut, décision et annulation complètes.
- **Hypothèses V1 (configurables)** : `CONGE_ROLES_SAISIE` (`SCOLARITE` —
  l'étudiant ne dépose pas sa demande lui-même), `CONGE_ROLES_LECTURE`
  (`ADMIN`, `SCOLARITE`, `DGA_ETUDES`, `DIRECTEUR_GENERAL`), `CONGE_MOTIFS`,
  `CONGE_DUREE_MAX_JOURS` (365), `CONGE_PIECE_OBLIGATOIRE` (au moins une
  pièce, sans liste par motif) ; avis préalable de la Scolarité et délais du
  circuit (`CIRCUIT_CONGE_ACADEMIQUE_*`).
- **À confirmer avec la Scolarité** : pièces exigées par motif ; congé
  rétroactif admis ou non (aucune borne sur la date de début) ; une
  annulation pendant l'instruction n'est possible que par l'agent qui a
  soumis (règle du moteur C-04) ; pas de retour anticipé ni de prolongation
  d'un congé accordé ; effets du congé au-delà de la régularité (accès
  Moodle, prêts à rendre, réinscription au retour) non traités.

## Points ouverts — signalements d'état civil et de bourse (S-09)

Backend livré (S-09, `apps/api/src/scolarite/signalements/`) : signalement
déposé par l'étudiant ou par la Scolarité, instruit par la Scolarité. Écrans
livrés : `/etudiant/signalements` et `/scolarite/signalements`.

- **Sources** : analyse des entretiens (§ 4.2, domaines absents du plan) —
  « signalement des problèmes de bourse (déclaratif) ; incidents d'état civil,
  renvoyés au service des examens » ; plan backend (S-09). Rien d'autre n'est
  sourcé.
- **Routes** : `POST /signalements-scolarite` (Scolarité, par matricule ;
  l'étudiant est notifié), `GET /signalements-scolarite` (filtres `statut`,
  `type`, `etudiantId`, recherche `q` ; paginé ; lignes sans exposé ni
  valeurs), `POST /signalements-scolarite/mes-signalements` (étudiant, pour
  lui-même ; la Scolarité est notifiée), `GET
  /signalements-scolarite/mes-signalements` (signalements le concernant, qu'il
  les ait déposés ou non), `GET /signalements-scolarite/:id` (rôles de
  lecture ou étudiant concerné, 404 sinon), `POST .../:id/transmission`
  (destinataire en texte libre, commentaire), `POST .../:id/cloture` (motif).
  Verrou optimiste (`version`) sur les transitions.
- **Cycle** : `OUVERT` → `TRANSMIS` → `CLOS`, ou `OUVERT` → `CLOS` ; aucune
  réouverture (un nouveau signalement se dépose). État civil : champ
  concerné, valeurs constatée et attendue obligatoires. Bourse : exposé seul,
  ni champ ni valeur. Contraintes CHECK : contenu cohérent avec le type,
  transmission et clôture complètes.
- **Règles** : purement déclaratif — l'état civil de l'étudiant n'est jamais
  modifié, aucune bourse n'est calculée ni payée. Le service des examens n'a
  pas de rôle : la transmission est tracée (date, auteur, destinataire), sans
  notification hors plateforme. L'exposé et les valeurs ne sont copiés ni
  dans le journal d'audit ni dans les notifications.
- **Hypothèses V1 (configurables)** : `SIGNALEMENT_ROLES_INSTRUCTION`
  (`SCOLARITE`), `SIGNALEMENT_ROLES_LECTURE` (`ADMIN`, `SCOLARITE`),
  `SIGNALEMENT_ETAT_CIVIL_CHAMPS` (nom, prénom, date et lieu de naissance,
  sexe, nationalité), `SIGNALEMENT_ETAT_CIVIL_DESTINATAIRE` (« Service des
  examens »), `SIGNALEMENT_BOURSE_DESTINATAIRE` (aucun : saisi à la
  transmission), `SIGNALEMENT_MAX_OUVERTS_ETUDIANT` (5 signalements non clos
  déposés par l'étudiant lui-même).
- **À confirmer avec la Scolarité** : champs d'état civil concernés ; à qui
  s'adressent les problèmes de bourse (service, organisme) et qui les traite ;
  pièces justificatives (extrait d'acte de naissance…) à joindre, non
  prévues ; retour du service des examens (aujourd'hui saisi comme motif de
  clôture) ; correction effective de l'état civil, hors de ce module.

## Points ouverts — relevés de notes (N-08)

- **Écrans livrés** : espace étudiant (`/etudiant/releves`) et délivrance au
  guichet (`/scolarite/releves`). La Scolarité peut donc délivrer un relevé de
  deux façons : directement ici, ou par une demande de document instruite avec
  reçu (`/scolarite/documents`, S-05). **À confirmer** : garder les deux, ou
  une seule.
- **Livré le 24/12/2026, côté API (N-08a)** :
  `apps/api/src/pedagogie/releves-notes/`. Un relevé est un document
  numéroté du socle B-06 : registre `RELEVE_NOTES`, modèle `RELEVE_NOTES_V1`,
  rattaché à l'`Inscription` de l'étudiant pour l'année. Ses données sont
  les résultats annuels (N-07) figés à la demande (contrat avec le worker :
  `donnees-releve.ts`) ; le PDF est produit par le worker (modèle
  `RELEVE_NOTES_V1` : N-08b) et vérifiable par QR code. Aucune table
  nouvelle, aucune migration.
- **Routes** :
  - `POST /releves-notes` (`SCOLARITE`) : délivrer le relevé d'un étudiant
    pour une année ; `GET /releves-notes?etudiantId=` (`SCOLARITE`, paginé) ;
  - `POST /releves-notes/moi` et `GET /releves-notes/moi` (`ETUDIANT`, pour
    lui-même) ;
  - le PDF se lit par `GET /documents/:id` puis
    `GET /fichiers/:fichierId/contenu` : la Scolarité et l'étudiant titulaire
    (règle de lecture du modèle), plus le demandeur ; `ADMIN` voit les
    métadonnées (administration des documents), jamais le PDF.
  Lectures journalisées (`READ` sur l'étudiant) ; la demande est auditée par
  le socle (`CREATE` du document).
- **Prérequis d'exploitation** : l'`ADMIN` crée le registre `RELEVE_NOTES`
  (`POST /registres-numerotation`, préfixe choisi par l'ISSEG, non
  modifiable ensuite) ; sans lui, toute demande répond `409`.
- **Hypothèses de première version (à confirmer avec la Scolarité et la DGA
  Études)** :
  1. relevé **annuel** (une inscription = une année), à la demande ; pas de
     génération automatique à chaque publication (un relevé consolide
     plusieurs lots) ;
  2. délivré seulement si les résultats de l'année sont **complets** (tous
     les cours calculés, N-07) et **clôturés pour l'étudiant** : période de
     réclamation terminée pour chaque lot publié (N-05), aucune réclamation
     de l'étudiant à instruire ou fondée non soldée, aucune correction en
     attente sur ses notes (N-06), aucun rattrapage en cours de validation
     sur une de ses dettes. Les réclamations des autres étudiants ne
     bloquent pas ;
  3. étudiant **régulier** au sens de `RegularityService` (preuve de
     paiement Parcoursup, aucun abandon : voir S-01b) et doté d'un matricule ISSEG, que la demande
     vienne de lui ou de la Scolarité ; aucun frais de délivrance (les
     « 2 000 GNF » de `agent-scolarite.md` ne sont pas sourcés) ; pas de
     distinction relevé provisoire / officiel ;
  4. des résultats identiques désignent le **même relevé** (aucun nouveau
     numéro) ; des résultats différents, après une correction N-06, donnent
     un nouveau relevé qui indique le numéro de celui qu'il remplace, et les
     relevés antérieurs de l'étudiant pour l'année sont **révoqués** dans la
     même transaction (B-06c, voir « Révocation ») : la vérification publique
     ne les déclare plus valides. Un relevé révoqué n'est jamais réutilisé. À
     confirmer avec la Scolarité ;
  5. délivrance réservée à la Scolarité (ni `ADMIN`, ni rôles de
     département) ; aucune notification à la génération ;
  6. signature numérique non traitée (socle B-06).

## Points ouverts — documents officiels et diplômes (S-05)

Backend livré (S-05, `apps/api/src/scolarite/documents-officiels/`).
Écrans livrés : espace étudiant (`/etudiant/documents`) et instruction des
demandes par la Scolarité (`/scolarite/documents`), signature des diplômes par
la direction (`/direction/diplomes`), élaboration, remise, rejet et annulation
par la Scolarité (`/scolarite/diplomes`), première signature par le chef de
département (`/pedagogie/diplomes`). Documents produits par le socle B-06 ; relevé délégué à N-08.

- **Sources** : analyse des entretiens (§ 4.2, Groupe 4) — attestations de
  niveau, d'inscription, de réinscription, d'orientation de fin de cycle et de
  soutenance ; certificat de scolarité ; relevés en extrait ou en bulletin ;
  « délivrance payante » ; diplômes « élaborés par la Scolarité, signés par le
  chef de département puis par le DG ». CLAUDE.md : numéro unique, trace de
  signature, PDF archivé, journal de délivrance ; régularité pour recevoir
  relevés et certificats.
- **Demandes** (`DemandeDocument`, journal `JournalDemandeDocument`) :
  déposées par l'étudiant pour lui-même (`/demandes-documents/mes-demandes`)
  ou par la Scolarité (par matricule), pour une année où l'étudiant est
  inscrit. Cycle `DEPOSEE` → `CONFORME` (mention complémentaire facultative,
  ex. soutenance) → `PAIEMENT_CONSTATE` (types payants : référence de reçu,
  date, montant s'il figure ; un reçu ne paie qu'une demande en vigueur) →
  génération (`POST .../generation` : numéro et `DocumentGenere` B-06, statut
  inchangé) → `DELIVREE` (PDF archivé exigé ; à qui, par qui, quand).
  `REJETEE` avec motif à toute étape avant la génération ; après, le document
  numéroté est délivré ou annulé. S'il est révoqué avant sa délivrance
  (B-06c), il n'est plus délivrable et la demande se régénère sous un nouveau
  numéro. Verrou `version`, audit et notifications dans la transaction ; l'usage déclaré n'est copié ni dans
  l'audit ni dans les données du document.
- **Génération** : registres `ATTESTATIONS` (modèle `ATTESTATION_V1`, les cinq
  attestations) et `CERTIFICATS_SCOLARITE` (`CERTIFICAT_SCOLARITE_V1`) ; le
  relevé en extrait annuel est demandé à N-08 (`RELEVE_NOTES`,
  `RELEVE_NOTES_V1`), qui applique ses conditions (résultats complets et
  clôturés, régularité) et réutilise un relevé de résultats identiques.
  Matricule ISSEG exigé ; régularité exigée pour les types configurés.
- **Diplômes** (`Diplome`, journal `JournalDiplome`) : élaborés par la
  Scolarité (intitulé, mention ; identité, filière, département et année
  figés avec leur empreinte SHA-256 ; `GET /diplomes/:id` les renvoie dans
  `donnees`, pour que chaque signataire relise ce qu'il signe), un seul en
  vigueur par étudiant et par année. `ELABORE` → `SIGNE_DEPARTEMENT` (chef du département de la filière,
  fiche du personnel active) → `SIGNE_DIRECTION` (direction, personne
  distincte ; numéro `DIPLOMES` et document `DIPLOME_V1` demandés dans la
  même transaction, avec les deux signataires et l'empreinte) → `DELIVRE`.
  `REJETE` motivé avant la signature de la direction, par la Scolarité ou le
  signataire attendu ; une nouvelle élaboration est alors possible.
- **Annulation d'un document numéroté (S-05c)** : `POST
  /demandes-documents/:id/annulation` (`ANNULEE`) et `POST
  /diplomes/:id/annulation` (`ANNULE`), délivré ou non, motif obligatoire et
  communiqué à l'étudiant. Le document est révoqué dans la même transaction
  (B-06c) ; signatures, délivrance et journal sont conservés. Le reçu d'une
  demande annulée est libéré : il peut payer la demande de remplacement
  (hypothèse V1). Un diplôme annulé libère l'année pour une nouvelle
  élaboration ; les signataires sont notifiés. L'étudiant ne lit plus le PDF
  annulé, la Scolarité garde l'archive. **Relevé** : il peut servir plusieurs
  demandes et appartient à N-08 ; la demande n'est annulable qu'une fois le
  relevé remplacé (correction des notes) ou révoqué par `ADMIN`.
- **Lecture des PDF** : agents de la Scolarité (et rôles de lecture des
  diplômes) ; l'étudiant seulement une fois le document délivré.
- **Contraintes CHECK** : conformité, paiement, génération, délivrance et
  rejet cohérents avec le statut ; signatures ordonnées et document présent
  exactement après la signature de la direction.
- **Prérequis d'exploitation** : l'`ADMIN` crée les registres `ATTESTATIONS`,
  `CERTIFICATS_SCOLARITE` et `DIPLOMES` (et `RELEVE_NOTES` pour N-08) ; sans
  eux, génération ou signature de la direction répondent `409`.
- **PDF (S-05b, worker)** : modèles `ATTESTATION_V1`,
  `CERTIFICAT_SCOLARITE_V1` et `DIPLOME_V1` livrés, mises en page
  **provisoires** (D-07) : à valider par la Scolarité avant toute délivrance
  réelle. Contrat : données construites par `demandes-documents.service.ts` et
  `diplomes.service.ts`.
- **Hypothèses V1 (configurables)** : `DOCUMENTS_OFFICIELS_ROLES_INSTRUCTION`
  et `..._ROLES_LECTURE` (`SCOLARITE`), `DOCUMENTS_OFFICIELS_TYPES_PAYANTS`
  (tous les types ; `AUCUN` possible ; aucun montant fixé),
  `DOCUMENTS_OFFICIELS_TYPES_REGULARITE` (certificat et relevé),
  `DOCUMENTS_OFFICIELS_MAX_EN_COURS_ETUDIANT` (10), `DIPLOME_ROLES_ELABORATION`
  (`SCOLARITE`), `DIPLOME_ROLES_SIGNATURE_DIRECTION` (`DIRECTEUR_GENERAL`),
  `DIPLOME_ROLES_ANNULATION` (`SCOLARITE` ; à confirmer : la direction,
  signataire, devrait-elle seule annuler un diplôme ?),
  `DIPLOME_ROLES_LECTURE` (`SCOLARITE`, `DIRECTEUR_GENERAL`). Non
  configurables : la première signature par `CHEF_DEPARTEMENT` (sourcée) ; un
  registre par famille de documents.
- **Non traité, à confirmer avec la Scolarité** : relevé en extrait
  semestriel et bulletin (tout le cursus) ; formulaire commun LMD / ancien
  système ; montants, lieu et mode de paiement (seul le reçu est constaté) ;
  contenu exact de chaque attestation et modèles officiels (D-07) ; contrôle
  académique avant le diplôme (crédits, délibération), laissé à la Scolarité ;
  signature numérique (l'empreinte
  et le QR code B-06 en tiennent lieu) ; moteur de circuits C-04 non utilisé
  pour le diplôme (deux signatures fixes et sourcées, un refus de signer, PDF
  demandé à la dernière signature : un circuit à étapes surchargeables
  aurait permis de retirer ou d'inverser les signatures).

## Points ouverts — authentification des diplômes (S-08)

Backend livré (S-08, `apps/api/src/scolarite/authentification-diplomes/`),
à distinguer de la vérification publique par QR code (B-06), sans instruction.
Écrans livrés : enregistrement, scan, comparaison, conclusion et classement
(`/scolarite/authentifications`, `SCOLARITE`) ; consultation
(`/direction/authentifications`, `DIRECTEUR_GENERAL`).

- **Source** : analyse des entretiens (§ 4.2) — quatre résultats :
  authentique, faux, falsifié, dénaturé. Rien d'autre n'est sourcé.
- **Demande** (`DemandeAuthentification`, journal `JournalAuthentification`) :
  un tiers est enregistré avec ce qui est **lu** sur le diplôme présenté ;
  scan facultatif, déposé par `POST /fichiers` puis joint une seule fois.
  `DEPOSEE` → `CONCLUE` (avec un résultat) ou `SANS_SUITE` (motif, sans
  résultat). Clôture définitive : une erreur demande une nouvelle demande.
- **Comparaison** : avec le diplôme du numéro lu, ou celui choisi ; à défaut,
  dix candidats au plus de mêmes nom et prénom (à la casse près, accents
  compris). Champ par champ, sans tenir compte de la casse, des accents ni de
  la ponctuation, avec les données figées à l'élaboration (S-05). La
  plateforme signale les écarts, **une personne conclut**. Consultation
  journalisée ; comparaison figée à la conclusion.
- **Règles** : hors « faux », le diplôme d'origine est désigné (diplôme de la
  plateforme, ou référence au registre papier pour un diplôme antérieur).
  Motif obligatoire, sauf « authentique » sans écart. Un diplôme annulé,
  révoqué ou non délivré n'est jamais déclaré authentique. Contraintes CHECK
  en base ; ni identité ni motif dans l'audit.
- **Hypothèses V1 (configurables)** :
  `AUTHENTIFICATION_DIPLOMES_ROLES_INSTRUCTION` (`SCOLARITE`),
  `AUTHENTIFICATION_DIPLOMES_ROLES_LECTURE` (`SCOLARITE`,
  `DIRECTEUR_GENERAL`).
- **À confirmer avec la Scolarité** : définitions de « falsifié » et de
  « dénaturé » ; réponse à faire pour un diplôme annulé (sans suite
  aujourd'hui) ; validation de la conclusion par la direction ; accord du
  diplômé avant de répondre à un tiers ; service payant ou non.
- **Non traité** : dépôt en ligne par le tiers, lettre de réponse en PDF,
  notification.

## Points ouverts — numérotation et documents générés (B-06)

Backend livré (B-06a, `apps/api/src/documents/`) : registres de numérotation,
documents numérotés générés en PDF par le worker, archivés par le stockage
(B-04) et vérifiables publiquement. Générateur livré (B-06b,
`apps/worker/src/documents-pdf/`) : consommateur de la file `documents-pdf`,
désactivé par défaut (`DOCUMENTS_ACTIFS=false`). Premier module métier
consommateur : relevés de notes (N-08). Écran des registres livré
(`/admin/registres`, `ADMIN`) : il signale les registres que la plateforme
attend et qui manquent, les crée, les renomme et les suspend. Un nouveau
registre attendu par un module s'ajoute à `REGISTRES_ATTENDUS`
(`apps/web/src/app/admin/registres/_lib/registres.ts`).

Écrans livrés : `/admin/documents` (`ADMIN` : liste filtrée, fiche, relance,
révocation) et `/verification` (**public**, sans compte : saisie du code,
`/verification/:jeton` pour le QR code, comparaison d'un PDF à l'empreinte
archivée, calculée dans le navigateur sans envoi du fichier).
`DOCUMENTS_URL_VERIFICATION` doit désigner cette page, `<portail>/verification`,
**avant** le premier document officiel : l'adresse est imprimée à vie. Sans
écran, volontairement : `POST /documents/demonstration`, qui consomme un numéro
du registre choisi. La date renvoyée par la vérification est celle de la
production du PDF, la date imprimée celle de la demande : elles peuvent
différer, la page le dit.

- **Routes** : `GET/POST /registres-numerotation`, `PATCH
  /registres-numerotation/:id` (`ADMIN`) ; `GET /documents` (`ADMIN`, paginé),
  `GET /documents/:id` (demandeur, `ADMIN`, lecteurs ouverts par le module du
  modèle), `POST /documents/:id/relancer`, `POST /documents/:id/revocation` et
  `POST /documents/demonstration` (`ADMIN`) ; `GET
  /documents/verification/:jeton` (**public**, 20 requêtes par minute et par
  IP). Routes internes du worker : `/interne/documents/:id/
  {contenu,fichier,echec}`, protégées par `DOCUMENTS_SERVICE_SECRET` (503 sans
  lui).
- **Format du numéro (hypothèse V1, non sourcée)** : `<préfixe>-<année>-
  <séquence>` complétée par des zéros (`RN-2026-00042`), séquence par registre
  et par année civile, remise à 1 le 1er janvier (heure de Conakry = UTC). Le
  préfixe et le nombre de chiffres (5 par défaut) sont des paramètres de chaque
  registre, non modifiables après création. Un préfixe déjà pris par un autre
  registre, même inactif, est refusé à la création (409) : deux registres de
  même préfixe délivreraient les mêmes numéros. Les registres créés avant ce
  contrôle ne sont pas modifiés. À confirmer avec la Scolarité et le
  Secrétariat central (forme des numéros existants, registre unique ou par
  type de pièce, remise à zéro annuelle ou par année universitaire).
- **Aucun registre n'est créé par le seed** : chaque module crée le sien (ou
  l'`ADMIN` par l'API) au moment où il est livré.
- **Modèles versionnés** : un document garde à vie le modèle demandé
  (`RELEVE_NOTES_V1`) ; une nouvelle mise en page est une nouvelle version.
  Modèles existants : `DEMONSTRATION_V1` (B-06b), `RELEVE_NOTES_V1`
  (relevé de notes annuel, N-08b), `LIQUIDATION_V1` (bon de liquidation,
  F-04b), `ATTESTATION_V1` (cinq types), `CERTIFICAT_SCOLARITE_V1` et
  `DIPLOME_V1` (documents officiels, S-05b), `ATTESTATION_SUPPORT_IT_V1`
  (formations du support informatique), `CERTIFICAT_CIP_V1` (certificats du
  Centre d'innovation pédagogique ; l'API qui les demande reste à livrer). Hors
  démonstration, toutes les
  mises en page sont **provisoires** : aucun modèle officiel reçu (D-07),
  aucune formule réglementaire, signature ni cachet supposés.
- **Vérification publique** : renvoie numéro, type (libellé du registre),
  date, empreinte SHA-256, validité (`GENERE` et non révoqué) et date de
  révocation, jamais le contenu, le titulaire ni le motif de révocation.
- **Révocation (B-06c)** : date, auteur et motif obligatoires ensemble (CHECK
  en base), indépendants du statut de génération. Définitive : aucune levée,
  un nouveau document porte un nouveau numéro. Le PDF reste archivé et lisible
  par ses lecteurs (qui voient le motif) ; l'empreinte reste publiée, pour
  distinguer un original révoqué d'un faux. Un document révoqué ne se relance
  plus. Déclencheurs : annulation d'un mandat (bon de liquidation, F-04), d'un
  document officiel ou d'un diplôme (S-05c), nouveau relevé après correction
  (N-08), et `ADMIN` pour tout document
  (hypothèse V1 : `ADMIN` seul sur la route générique, chaque module décide
  pour les siens par `DocumentsService.revoquer`). **Pas de reprise** : les
  bons et relevés déjà périmés avant ce chantier restent valides tant que
  l'`ADMIN` ne les révoque pas. Aucune notification au titulaire.
- **Lecture du PDF** : le demandeur (déposant de l'archive) et les règles par
  modèle (`DocumentsService.enregistrerRegleLecture`) ; aucun passe-droit
  `ADMIN` sur le contenu, `ADMIN` ne lit que les métadonnées.
- **Idempotence côté worker** : portée par la machine d'états du document
  (transitions conditionnelles `DEMANDE → GENERE / ECHEC`) et non par la table
  `ProcessedJob`, le worker n'ayant pas accès à la base. Un document en `ECHEC`
  se relance avec le même numéro ; un numéro attribué n'est jamais réattribué.
- **Générateur PDF (B-06b)** : PDFKit et qrcode (JavaScript pur, sans binaire
  natif ni navigateur headless). Mise en page commune : en-tête de
  l'établissement, intitulé, numéro et date ; QR code de vérification,
  adresse et pagination sur chaque page. Rendu déterministe (même document,
  mêmes octets) : un rejeu produit la même empreinte. Polices standard
  (Helvetica) : français couvert, écritures non latines non prises en
  charge. Mise en page provisoire, à remplacer par les modèles officiels de
  l'ISSEG (REGLES § 7) ; aucun logo ni cachet.
- **Échecs du worker** : modèle inconnu, données non conformes, requête
  refusée par l'API ou tentatives épuisées (3) → document signalé `ECHEC`
  avec motif, relançable par `ADMIN`. Si l'API est injoignable jusqu'au bout,
  le document reste `DEMANDE` (visible par `GET /documents?statut=DEMANDE`) et
  l'événement `FAILED` dans BullMQ ; aucune relance automatique.
- **Docker** : `docker-compose.yml` ne fixe pas encore
  `DOCUMENTS_API_URL=http://api:3001/api/v1` pour le conteneur worker (hors
  périmètre du chantier) : à renseigner dans `.env` en attendant.
- **Signature numérique** (exigée par `CLAUDE.md` pour les documents
  officiels) : non traitée ; l'empreinte archivée et la vérification par QR
  code en tiennent lieu en V1.

## Points ouverts — diffusions ciblées (B-07)

Backend livré (B-07, `apps/api/src/notifications/diffusions/`) : une annonce
adressée à tout un rôle, un département ou une section, une notification par
destinataire (mécanisme unique, REGLES § 6.5), avec suivi des lectures et des
accusés de prise de connaissance. Source : entretien Groupe 5B (Secrétariat
central), notifications « ciblées par service ou par activité » avec accusé.

- **Écran** (`/annonces`) : envoi d'une annonce relue avant de partir, liste des
  envois avec compteurs, tableau des lectures et des accusés. Ouvert aux rôles
  émetteurs par défaut et aux rôles à périmètre ; une autre valeur de
  `DIFFUSION_ROLES_EMETTEURS` demande de mettre à jour `ROLES_ESPACE_ANNONCES`.
  Le destinataire lit et accuse l'annonce dans le centre de notifications.
  `POST /diffusions` n'a pas de clé d'idempotence : sans réponse du serveur,
  l'écran demande d'actualiser la liste et signale un envoi de même titre aux
  mêmes destinataires. Le champ `lien` n'est pas proposé.

- **Routes** : `POST /diffusions` (émettre), `GET /diffusions/cibles?typeCible=`
  (rôles, départements ou sections ouvertes que le compte peut viser, selon son
  périmètre ; paginé), `GET /diffusions` (ses
  diffusions, toutes pour `ADMIN`, paginé, avec compteurs destinataires / lues
  / accusées), `GET /diffusions/:id`, `GET /diffusions/:id/accuses` (tableau
  des accusés, un destinataire par ligne, filtre `statut` = `ACCUSE`,
  `NON_ACCUSE`, `LU`, `NON_LU`, consultation journalisée). Lecture réservée à
  l'émetteur et à `ADMIN` (404 sinon). Les destinataires voient et accusent
  la notification par les routes existantes de `/notifications`.
- **Émetteurs (hypothèse V1, configurable)** : `DIFFUSION_ROLES_EMETTEURS`
  (défaut `ADMIN`, `DIRECTEUR_GENERAL`, `DGA_ETUDES`, `SECRETARIAT_CENTRAL`,
  `SCOLARITE`) visent n'importe quelle cible. Les rôles à périmètre (B-03 :
  `CHEF_DEPARTEMENT`, `CHEF_SECTION`, `SECRETAIRE_DEPARTEMENT`) diffusent
  seulement à un département ou une section de leur périmètre, jamais à un
  rôle. À confirmer avec l'ISSEG (qui diffuse à qui).
- **Destinataires (hypothèses V1)**, figés à l'envoi, comptes actifs
  seulement, émetteur exclu :
  - rôle : les comptes qui portent ce rôle ;
  - département, public `PERSONNEL` : les fiches du personnel actives
    rattachées au département et son directeur ; public `ETUDIANTS` : les
    étudiants dont l'inscription active de l'année universitaire active est
    dans une filière du département ou de l'une de ses sections ;
  - section (active, 422 sinon), public `PERSONNEL` : son chef de section
    seulement, aucune fiche du personnel n'étant rattachée à une section ;
    public `ETUDIANTS` : les étudiants inscrits cette année dans une filière
    de la section ;
  - public `TOUS` : l'union des deux.
  Un étudiant en abandon constaté (inscription inactive) n'est pas
  destinataire.
- **Garde-fous** : aucune cible vide (422), plafond de destinataires
  `DIFFUSION_DESTINATAIRES_MAX` (défaut 5000, 422 au-delà), lien limité à un
  chemin relatif de l'application. Diffusion et notifications écrites dans
  une seule transaction (tout ou rien).
- **Accusé** : demandé par défaut pour une diffusion émise par la route
  (`requiertAccuse`, catégorie `ANNONCE`). Aucune relance automatique des
  non-accusés ni échéance d'accusé : à concevoir avec le Secrétariat central
  (C-02).
- **Diffusions immuables** : ni modification ni suppression (traçabilité).
- **API interne** : `DiffusionsService.diffuser(tx, …)` pour les modules
  métier (courrier C-02, écarts d'installation S-04, finance), sans contrôle
  d'habilitation, dans la transaction de l'appelant. Aucun envoi e-mail ou
  SMS (B-05).

## Points ouverts — registres du courrier (C-01)

Backend livré (C-01, `apps/api/src/courrier/`) : les trois registres du
Secrétariat central (courrier arrivé, courrier départ, actes de la DG), source
entretien Groupe 5B.

- **Écrans livrés le 26/12/2026** (`/courrier`) : registres filtrés (registre,
  rubrique, année, recherche), enregistrement, fiche avec scans et historique,
  correction et annulation motivées. `POST /courriers` n'a pas de clé
  d'idempotence : après un envoi resté sans réponse, l'écran cherche le courrier
  dans le registre avant d'en enregistrer un autre. Les rôles par défaut sont
  repris dans `apps/web/src/app/courrier/_lib/courriers.ts`, à aligner si
  `COURRIER_ROLES_*` change.
- **Routes** : `POST /courriers` (enregistrer), `GET /courriers` (filtres
  `registre`, `annee`, `rubrique`, `statut`, recherche `q` dans le numéro,
  l'objet, le correspondant et le numéro d'origine ; paginé), `GET
  /courriers/rubriques`, `GET /courriers/:id` (pièces et historique des
  corrections), `PATCH /courriers/:id` (correction), `POST
  /courriers/:id/annulation`, `POST /courriers/:id/pieces` (joindre un scan).
- **Rôles (hypothèse V1, configurable)** : écriture `COURRIER_ROLES_ECRITURE`
  (défaut `SECRETARIAT_CENTRAL`) ; lecture en plus `COURRIER_ROLES_LECTURE`
  (défaut `DIRECTEUR_GENERAL`). `ADMIN` n'a aucun accès par défaut : le
  contenu du courrier ne relève pas de l'administration technique. À
  confirmer : qui consulte les registres (DGA, DAF, chefs de service ?).
- **Numérotation** : par la numérotation contrôlée (B-06a), registres
  `COURRIER_ARRIVEE`, `COURRIER_DEPART`, `ACTES_DG` **à créer par l'ADMIN**
  (`POST /registres-numerotation`, préfixe au choix, ex. ARR, DEP, ACT) ; sans
  eux, l'enregistrement est refusé (409). Séquence propre à chaque registre,
  remise à 1 en janvier (sourcé). Format `ARR-2026-00042` : celui de B-06,
  le plan évoquait `ARR/AAAA/NNNNN` ; **format exact à confirmer** (D-09).
- **Rubriques (hypothèse V1, configurable)** : `COURRIER_RUBRIQUES`, défaut
  `NOTE_SERVICE`, `CIRCULAIRE`, `ORDRE_MISSION`, `ORDRE_SERVICE`,
  `ATTESTATION` (citées par le service), `CORRESPONDANCE`, `AUTRE` (ajoutées).
  Une seule liste pour les trois registres ; libellés laissés au frontend.
- **Saisie** : correspondant obligatoire à l'arrivée (expéditeur) et au départ
  (destinataire), absent pour un acte ; numéro d'origine à l'arrivée
  seulement ; date de la pièce facultative, jamais dans le futur. Contraintes
  CHECK en base en second rideau.
- **Aucune suppression** : correction avec motif obligatoire et verrou
  optimiste (`version`), valeurs avant / après des seuls champs modifiés
  conservées ; annulation motivée d'un enregistrement erroné, dont le numéro
  n'est jamais réutilisé. Le registre et le numéro ne se corrigent pas.
- **Scans** : fichier déposé par `POST /fichiers` (B-04) avec
  `entity=Courrier` et `entityId` = identifiant du courrier, par le compte qui
  le joint, puis rattaché par `POST /courriers/:id/pieces`. Un fichier ne se
  joint qu'une fois ; aucun retrait d'une pièce (à prévoir si besoin, par
  historique). La lecture du scan suit les droits de lecture du registre.
- **Non traité** : statut de traitement et transmission du courrier arrivé à
  un service (preuve de transmission, REGLES § 6.4 : à concevoir avec C-04), courrier reçu par e-mail, durée de conservation (points restant à
  préciser selon l'entretien), confidentialité d'un courrier particulier.

## Points ouverts — diffusion des actes (C-02)

Backend livré (C-02, `apps/api/src/courrier/diffusion-actes/`) : un acte de la
DG enregistré au registre des actes (C-01) est diffusé numériquement aux
services avec accusé de prise de connaissance, à la place de la transmission
physique (entretien Groupe 5B). Repose sur les diffusions ciblées (B-07).

- **Écrans livrés le 26/12/2026** : sur la fiche d'un acte (`/courrier/<id>`),
  diffusion relue avant l'envoi, compteurs et tableau des accusés ; pour tout
  compte connecté, `/actes-recus` et la page de l'acte, avec le document et
  l'accusé. `POST /courriers/:id/diffusions` n'a pas de clé d'idempotence :
  après un envoi sans réponse, l'écran demande de relire la liste, et signale
  une cible déjà servie.

- **Routes du Secrétariat central** (rôles du registre, C-01) : `POST
  /courriers/:id/diffusions` (écriture : diffuser à un rôle, un département ou
  une section, message d'accompagnement facultatif), `GET
  /courriers/:id/diffusions` et `GET
  /courriers/:id/diffusions/:diffusionId/accuses` (lecture : suivi par acte,
  tous émetteurs confondus, consultation des accusés journalisée).
- **Routes des destinataires** (tout compte authentifié, chacun ses seules
  réceptions, 404 sinon) : `GET /actes-recus` (une ligne par réception, avec
  lecture et accusé), `GET /actes-recus/:id` (acte, scans, réceptions). Le
  scan se lit par `GET /fichiers/:id/contenu` : la règle d'accès des fichiers
  du courrier admet les destinataires d'une diffusion de l'acte. La lecture
  et l'accusé passent par `/notifications`.
- **Contenu de la notification** : catégorie `COURRIER`, titre « numéro —
  objet » (200 caractères au plus), message d'accompagnement ou objet de
  l'acte, lien `/actes-recus/<id>`, accusé toujours
  demandé. Le destinataire ne voit ni les observations internes ni
  l'historique des corrections.
- **Contrôles** : registre `ACTE` seulement (422) ; acte annulé (409) ; au
  moins un scan joint (422), règle configurable
  `COURRIER_DIFFUSION_PIECE_OBLIGATOIRE` (défaut `true`) ; cible et plafond
  selon B-07. Diffusion, notifications et audit de l'acte dans une seule
  transaction, l'acte étant verrouillé pendant la diffusion.
- **Hypothèses V1** : un acte se diffuse autant de fois que voulu (cibles
  différentes) ; pas de restriction de périmètre pour le Secrétariat central ;
  un acte annulé après diffusion reste lisible par ses destinataires, avec le
  statut `ANNULE`, sans notification d'annulation (à confirmer) ; pas de
  publication publique d'un acte (« parfois publiés » selon l'entretien).

## Points ouverts — engagement de dépense (F-02)

Backend livré (F-02, `apps/api/src/finance/engagements/`) : la chaîne de
dépense du diagnostic (§ 4.1, REGLES § 6.3) jusqu'à la prise en charge par
l'agence comptable. Aucun paiement.

- **Écrans livrés** : espace Finance (`/finance`), commun à la DAF, au
  contrôle financier, à la Direction et à l'agence comptable — ce qui attend
  le compte, liste filtrée, constitution et pièces, transmission, décision à
  chaque étape, historique. La direction y passe par « Autres espaces ». Les
  notifications ouvrent la fiche. L'écran reprend les rôles par défaut : si
  `ENGAGEMENT_ROLES_*` change, reporter la valeur dans
  `apps/web/src/app/finance/_lib/engagements.ts`. L'historique des
  engagements, mandats, marchés et ordres de recettes donne le nom et le
  prénom de chaque acteur (`acteur`), affichés dans les étapes des fiches.
- **Consultations journalisées (25/12/2026, REGLES § 5.3)** : toute lecture
  aboutie des engagements, liquidations et mandats, ordres de recettes,
  subventions, plans de passation et marchés écrit une entrée `READ` dans
  `AuditLog` (auteur, objet, filtres, nombre de lignes, jamais les montants).
  Posée sur le contrôleur (`@JournaliserConsultations`), elle couvre aussi ses
  futures routes de lecture. Le référentiel des types de dépense, sans donnée
  financière, n'est pas concerné. Durée de conservation du journal à décider.

- **Routes** : `POST /engagements-depense` (constituer un brouillon, clé
  d'idempotence facultative), `GET /engagements-depense` (filtres `statut`,
  `aTraiter`, recherche `q` dans le numéro, l'objet et le bénéficiaire ;
  paginé), `GET /engagements-depense/:id` (pièces et historique), `PATCH
  /engagements-depense/:id` (modifier un brouillon ou un dossier rejeté),
  `POST /engagements-depense/:id/pieces` (joindre un justificatif), `POST
  /engagements-depense/:id/transmission` (envoyer au contrôle financier),
  `POST /engagements-depense/:id/decision` (approuver ou rejeter avec motif,
  selon l'étape), `POST /engagements-depense/:id/annulation` (motivée).
- **Circuit** : `BROUILLON` → `SOUMIS_CONTROLE` (transmission par la DAF) →
  `VISE` (contrôle financier) → `SIGNE` (Direction) → `PRIS_EN_CHARGE`
  (agence comptable). Un rejet, possible aux trois étapes de décision, est
  toujours motivé et renvoie le dossier à la DAF (`REJETE`), qui le corrige
  et le retransmet ; il repasse alors toutes les étapes. Annulation motivée
  d'un brouillon ou d'un dossier rejeté seulement (`ANNULE`). Chaque action
  est historisée (acteur, horodatage, statuts avant / après, motif, valeurs
  avant / après d'une modification) et journalisée ; verrou optimiste
  (`version`) sur chaque action.
- **Rôles (hypothèse V1, configurable)** : `ENGAGEMENT_ROLES_CONSTITUTION`
  (défaut `DAF`), `ENGAGEMENT_ROLES_CONTROLE` (`CONTROLEUR_FINANCIER`),
  `ENGAGEMENT_ROLES_SIGNATURE` (`DIRECTEUR_GENERAL`),
  `ENGAGEMENT_ROLES_PRISE_EN_CHARGE` (`AGENT_COMPTABLE`). Tous les acteurs de
  la chaîne lisent tous les dossiers (« statut visible en temps réel ») ;
  `ADMIN` n'a aucun accès. À confirmer : qui signe pour la Direction (DG
  seul, ou aussi un délégué ?).
- **Séparation des rôles** : un compte qui a constitué le dossier (création,
  modification, transmission, annulation, pièce jointe) ne peut décider à
  aucune étape, et un même compte ne décide qu'à une seule étape d'un
  dossier, même s'il cumule plusieurs rôles (403).
- **Numérotation** : numéro attribué à la première transmission par la
  numérotation contrôlée (B-06a), registre `ENGAGEMENTS_DEPENSE` **à créer
  par l'ADMIN** (`POST /registres-numerotation`, préfixe au choix, ex. ENG) ;
  sans lui, la transmission est refusée (409) sans rien consommer. Le numéro
  est conservé lors d'une retransmission et n'est jamais réutilisé.
- **Pièces** : fichier déposé par `POST /fichiers` (B-04) avec
  `entity=EngagementDepense` et `entityId` = identifiant du dossier, par le
  compte qui le joint, puis rattaché. Au moins une pièce avant transmission
  (`ENGAGEMENT_PIECE_OBLIGATOIRE`, défaut `true`). Pas de retrait d'une
  pièce. Lecture réservée aux rôles de la chaîne. Pièces exigées par type de
  dépense : voir F-03 ci-dessous.
- **Notifications** (catégorie `FINANCE`, lien `/engagements-depense/<id>`) :
  à la transmission, les comptes du contrôle financier ; après un visa, ceux
  de la signature ; après la signature, ceux de l'agence comptable (jamais
  les comptes ayant constitué le dossier ni l'auteur de l'action) ; au rejet
  et à la prise en charge, les comptes ayant constitué le dossier.
- **Hypothèses V1** : montant en francs guinéens, décimal à deux chiffres,
  strictement positif ; imputation budgétaire en texte libre (pas encore de
  référentiel budgétaire) ; pas de relance automatique (avec C-04) ; aucun
  rejeu automatique (REGLES § 6.3), la clé d'idempotence protège seulement
  la création. Contraintes CHECK en base en second rideau (montant, numéro,
  motif de rejet, motif d'un rejet ou d'une annulation).

## Points ouverts — pièces par type de dépense (F-03)

Backend livré (F-03, `apps/api/src/finance/types-depense/` et
`apps/api/src/finance/engagements/`) : référentiel des types de dépense et des
pièces exigées par type ; un dossier d'engagement porte un type ; chaque
pièce jointe peut être rattachée à une pièce exigée ; la transmission au
contrôle financier est refusée tant qu'une pièce obligatoire du type manque.
La fiche d'un dossier (`/finance/engagements`) montre les pièces exigées et y
rattache les pièces jointes. Le référentiel se tient sur
`/finance/types-depense` (types, pièces exigées, retrait) ; les autres acteurs
de la chaîne le consultent. L'API n'a pas de version sur ce référentiel :
l'écran n'envoie que les champs changés, et deux saisies simultanées du même
champ laissent la dernière.

- **Routes** : `GET /types-depense` (filtres `actif`, recherche `q` dans le
  code et le libellé ; paginé ; chaque type avec ses pièces exigées),
  `GET /types-depense/:id`, `POST /types-depense`, `PATCH /types-depense/:id`
  (libellé, description, ordre, désactivation ; code immuable),
  `POST /types-depense/:id/pieces`, `PATCH /types-depense/:id/pieces/:pieceId`
  (libellé, description, obligatoire, ordre, désactivation). Aucune
  suppression. Côté engagement : `typeDepenseId` à la création et à la
  modification (`null` le retire), `pieceExigeeId` facultatif sur `POST
  /engagements-depense/:id/pieces`, `PATCH
  /engagements-depense/:id/pieces/:fichierId` (rattacher une pièce déjà
  jointe, ou la déclarer complémentaire avec `null` ; version exigée,
  historisé), et `completude` dans le détail (pièces exigées actives du
  type, fichiers qui les fournissent, `complet`).
- **Référentiel vide** : le document de référence du contrôle financier
  n'est pas disponible ; **aucun type ni aucune pièce n'est semé**, rien
  n'est présenté comme une règle de l'ISSEG. À remplir par la DAF et le
  contrôle financier dès réception du document.
- **Rôles (hypothèse V1, configurable)** : gestion du référentiel
  `ENGAGEMENT_TYPES_ROLES_GESTION` (défaut `DAF`, `CONTROLEUR_FINANCIER` : le
  plan le fait remplir « avec le document de référence du contrôle
  financier », qui en fixe le contenu ; la DAF, qui constitue les dossiers, en
  connaît les types). Lecture : ces rôles et tous les acteurs de la chaîne.
  À confirmer : un seul des deux services tient-il la liste ?
- **Type exigé (hypothèse V1)** : `ENGAGEMENT_TYPE_OBLIGATOIRE` (défaut
  `false`) tant que le référentiel est vide ; à passer à `true` une fois
  rempli. Les pièces obligatoires du type choisi sont exigées dans tous les
  cas. Les dossiers antérieurs à F-03 (sans type) restent transmissibles
  comme avant.
- **Règles** : type inconnu ou désactivé refusé (422) ; une pièce jointe ne
  se rattache qu'à une pièce exigée active du type du dossier (422) ; une
  pièce exigée désactivée n'est plus exigée ; un changement de type ne
  compte plus les pièces rattachées à l'ancien type (elles restent jointes) ;
  le rattachement est historisé comme une modification : son auteur compte
  parmi les acteurs de la constitution (séparation des rôles).
- **Hors périmètre** : nombre d'exemplaires, seuils de montant par type,
  liaison du type à une ligne budgétaire, modèle de bordereau.

## Points ouverts — liquidation et mandats (F-04)

Backend livré (F-04, `apps/api/src/finance/liquidations/`) : bon de
liquidation établi depuis un engagement pris en charge (F-02) et suivi du
mandat de paiement par l'agence comptable. Écrans livrés
(`/finance/liquidations`) : bon établi par la DAF depuis la fiche de
l'engagement, suivi et paiement du mandat, PDF du bon.

- **Routes** : `POST /liquidations-depense` (établir une liquidation, clé
  d'idempotence facultative), `GET /liquidations-depense` (filtres
  `engagementId`, `statutMandat`, `aTraiter`, recherche `q` dans le numéro de
  liquidation, le numéro et le bénéficiaire de l'engagement ; paginé), `GET
  /liquidations-depense/:id` (mandat, historique, situation de l'engagement :
  engagé, liquidé, reste), `POST /liquidations-depense/:id/mandat/pret-a-payer`,
  `POST /liquidations-depense/:id/mandat/paiement` (référence du règlement
  facultative), `POST /liquidations-depense/:id/mandat/annulation` (motivée).
  Version du mandat exigée sur chaque transition.
- **Liquidation** : seulement depuis un engagement `PRIS_EN_CHARGE` (409
  sinon) ; montant strictement positif ; liquidations partielles admises, le
  cumul des liquidations dont le mandat n'est pas annulé ne dépasse jamais le
  montant engagé (422), contrôlé sous verrou de la ligne de l'engagement
  (deux liquidations simultanées ne passent pas ensemble). Une liquidation
  n'est pas modifiable : une erreur se corrige en annulant son mandat, ce qui
  libère le montant, puis en établissant une nouvelle liquidation.
- **Numérotation** : numéro attribué à la création par la numérotation
  contrôlée (B-06a), registre `LIQUIDATIONS` **à créer par l'ADMIN** (`POST
  /registres-numerotation`, préfixe au choix, ex. LIQ) ; sans lui, la
  liquidation est refusée (409) sans rien consommer.
- **Mandat** : créé avec la liquidation (`EN_PREPARATION`) → `PRET_A_PAYER` →
  `PAYE` (date d'enregistrement et référence du règlement), ou `ANNULE` avec
  motif depuis les deux premiers statuts. Chaque transition est historisée
  (acteur, horodatage, statuts avant / après, motif), journalisée dans la même
  transaction, conditionnée à la version et au statut lus.
- **Paiement strictement unique** (REGLES § 6.3) : une requête rejouée (réseau
  coupé, double clic) échoue en 409 sans rien écrire ; aucun réessai
  automatique.
- **Séparation des tâches** : le compte qui a établi la liquidation ne peut
  pas en enregistrer le paiement (403), même s'il détient le rôle de
  l'agence comptable.
- **Rôles (hypothèse V1, configurable)** : `LIQUIDATION_ROLES_CREATION`
  (défaut `DAF`), `LIQUIDATION_ROLES_MANDAT` (`AGENT_COMPTABLE`),
  `LIQUIDATION_ROLES_LECTURE` (`DAF`, `CONTROLEUR_FINANCIER`, `ADMIN`, en plus
  des deux précédents). À confirmer : qui établit la liquidation (DAF ou
  agence comptable) et si la Direction doit la lire.
- **Notifications** (catégorie `FINANCE`, lien `/liquidations-depense/<id>`) :
  à la création, les comptes de l'agence comptable (« mandat à préparer ») ;
  au paiement et à l'annulation, les comptes des rôles de liquidation (DAF)
  et l'auteur de la liquidation, jamais l'auteur de l'action.
- **PDF du bon de liquidation (F-04b)** : modèle `LIQUIDATION_V1` livré dans
  le worker, mise en page **provisoire** (modèle officiel de la DAF non
  reçu ; aucune signature).
- **Demande du PDF (F-04c)** : faite par l'API à la création de la
  liquidation, dans la même transaction et avec le même numéro
  (`numeroAttribue` de `DocumentsService.demander`). Les montants imprimés sont
  ceux de ce moment et ne changent plus. `GET /liquidations-depense/:id`
  renvoie `bon` (document, statut, fichier), `null` pour une liquidation
  antérieure ; PDF par `GET /fichiers/:id/contenu`, lisible par les rôles de
  lecture des liquidations. L'annulation du mandat **révoque son bon** dans la
  même transaction (B-06c) : il n'est plus valide à la vérification publique,
  et `bon.revoqueLe` est renseigné.
- **Hors périmètre** : numéro propre du mandat, éligibilité budgétaire (pas de référentiel budgétaire),
  lien avec le Trésor ou la banque, mode dégradé hors ligne.
- Contraintes CHECK en base en second rideau (montant, version, motif
  d'annulation, date et référence de paiement, motif de l'historique).

## Points ouverts — ordre de recettes et subventions trimestrielles (F-05)

Backend livré (F-05, `apps/api/src/finance/recettes/`) : saisie de l'ordre de
recettes, émission numérotée avec notification des signataires, constat du
recouvrement ; échéancier des subventions trimestrielles de l'État, réceptions
constatées, suivi attendu / reçu / écart et retards. Écrans livrés pour les
ordres (`/finance/recettes`) : saisie, pièces, émission, recouvrement,
annulation ; aucun écran pour les subventions. Source :
entretien Finances (« ordre de recettes et suivi des subventions
trimestrielles, dont les versements sont irréguliers ») ; le fichier de l'ordre
de recettes de la DAF (D-08) n'est **pas encore reçu** : les champs sont
minimaux.

- **Hors recettes** : les frais d'inscription et de réinscription, payés
  exclusivement sur parcoursupguinee.org, ne sont pas encaissés par l'ISSEG ;
  aucune origine ne les représente (`SUBVENTION_ETAT`, ou `AUTRE` avec partie
  versante obligatoire).
- **Routes des ordres** : `POST /ordres-recettes` (brouillon, clé
  d'idempotence facultative), `GET /ordres-recettes` (filtres `statut`,
  `origine`, `exercice`, recherche `q` dans le numéro, l'objet et la partie
  versante ; paginé), `GET /ordres-recettes/:id` (pièces et historique),
  `PATCH /ordres-recettes/:id` (brouillon seulement), `POST
  /ordres-recettes/:id/pieces`, `POST /ordres-recettes/:id/emission`, `POST
  /ordres-recettes/:id/recouvrement` (date, référence), `POST
  /ordres-recettes/:id/annulation` (motif).
- **Circuit** : `BROUILLON` → `EMIS` (numéro attribué, signataires et agence
  comptable notifiés) → `RECOUVRE` ; annulation motivée d'un brouillon ou d'un
  ordre émis (`ANNULE`, signataires notifiés si l'ordre était émis) ; un ordre
  recouvré ne s'annule pas. Historique de chaque action, audit dans la
  transaction, verrou optimiste (`version`). Séparation des rôles : un compte
  qui a saisi, modifié ou émis l'ordre ne constate pas son recouvrement (403).
- **Numérotation** : registre `ORDRES_RECETTES` **à créer par l'ADMIN**
  (`POST /registres-numerotation`, préfixe au choix, ex. OR) ; sans lui,
  l'émission est refusée (409) sans rien consommer.
- **Pièces** : fichier déposé par `POST /fichiers` (B-04) avec
  `entity=OrdreRecettes` et `entityId` = identifiant de l'ordre, joint par la
  saisie ou l'agence comptable (avis de crédit) tant que l'ordre est en
  brouillon ou émis. Aucun retrait. Lecture réservée aux rôles de lecture.
- **Écrans des subventions** (`/finance/subventions`) : suivi d'un exercice,
  saisie du montant attendu, versements reçus et leur annulation, retards et
  envoi des alertes.
- **Routes des subventions** : `POST /subventions-trimestrielles` (exercice,
  trimestre 1 à 4, montant attendu, échéance facultative), `GET
  /subventions-trimestrielles` (filtre `exercice`, paginé), `GET
  /subventions-trimestrielles/suivi?exercice=` (quatre trimestres, attendu /
  reçu / écart, totaux, trimestres en retard), `GET
  /subventions-trimestrielles/retards` (paginé, `aAlerter`), `POST
  /subventions-trimestrielles/alertes`, `GET` et `PATCH
  /subventions-trimestrielles/:id`, `POST …/:id/receptions` (versement total
  ou partiel, rattachement facultatif à un ordre `SUBVENTION_ETAT` émis ou
  recouvré du même exercice), `POST …/:id/receptions/:receptionId/annulation`
  (motif ; aucune suppression). État déduit à la lecture : `A_VENIR`,
  `PARTIEL`, `EN_RETARD` (échéance passée, reçu < attendu), `RECU`.
- **Alertes** : `POST
  /subventions-trimestrielles/alertes` notifie les rôles d'alerte pour chaque
  trimestre en retard, au plus une fois par
  `SUBVENTIONS_ALERTE_INTERVALLE_JOURS` (défaut 7). Même traitement sans
  action d'un gestionnaire avec `ALERTES_AUTOMATIQUES=true`
  (`apps/api/src/alertes/`, désactivé par défaut) : un passage toutes les
  `ALERTES_INTERVALLE_MINUTES` (défaut 60) pour les subventions, les marchés
  (F-06) et les circuits (C-04) ; traces d'audit sans acteur.
- **Hypothèses V1 (configurables, à confirmer avec la DAF)** :
  `RECETTES_ROLES_SAISIE` (`DAF`), `RECETTES_ROLES_SIGNATAIRES`
  (`CONTROLEUR_FINANCIER`, `AGENT_COMPTABLE`, `DIRECTEUR_GENERAL` : les trois
  signataires cités par la DAF, entretien Groupe 1),
  `RECETTES_ROLES_RECOUVREMENT` (`AGENT_COMPTABLE`), `RECETTES_ROLES_LECTURE`
  (`DAF`, `CONTROLEUR_FINANCIER`, `AGENT_COMPTABLE`, `DIRECTEUR_GENERAL`,
  `ADMIN`), `SUBVENTIONS_ROLES_GESTION` (`DAF`, `AGENT_COMPTABLE`),
  `SUBVENTIONS_ROLES_ALERTE` (`DAF`, `AGENT_COMPTABLE`,
  `DIRECTEUR_GENERAL`). Une seule subvention attendue par exercice et
  trimestre ; échéance par défaut au dernier jour du trimestre ; aucune
  signature tracée (les signataires sont notifiés) ; un ordre est recouvré en
  une fois (pas de recouvrement partiel) ; une réception peut dépasser
  l'attendu (écart négatif). Montants en GNF, deux décimales, contraintes
  CHECK en base en second rideau.

## Points ouverts — marchés publics (F-06)

Backend livré (F-06, `apps/api/src/finance/marches/`) : plan de passation
par exercice, marchés suivis de la planification à la liquidation, retards et
alertes de dépassement. Écrans livrés (`/marches`) : plans et marchés prévus,
ouverture d'un marché, suivi des étapes, retards et alertes. Le rattachement
d'un engagement ou d'une liquidation n'a pas d'écran : le responsable des
marchés n'a pas accès à ces listes. Sources : plan § 6 (F-06), REGLES § 6.3,
entretien Groupe 1 ; les formulaires de passation des marchés n'ont pas encore
été reçus.

- **Plan de passation** : un par exercice (409 sinon), intitulé et
  observations modifiables (version exigée). **Lignes** (marchés prévus) :
  objet, type de marché, mode de passation, montant estimé (GNF, > 0), dates
  prévisionnelles de lancement, d'attribution et de fin d'exécution (dans cet
  ordre, 400 sinon) ; rang attribué par le système sous verrou du plan ;
  modifiables avec la version. L'ajout accepte une clé d'idempotence
  facultative (`cleIdempotence`) : renvoyer la même clé rend la ligne déjà
  ajoutée ; 409 si la clé vient d'un autre compte ou d'un autre plan. L'écran
  l'envoie.
- **Référentiels (hypothèse V1, configurable)** : aucun type de marché, aucun
  mode de passation ni aucun seuil réglementaire n'est sourcé. `MARCHES_TYPES`
  et `MARCHES_MODES_PASSATION` (codes) ferment la saisie une fois remplis
  (422 hors liste) ; vides par défaut, la saisie est libre. Aucun seuil de
  montant n'oriente vers un mode de passation.
- **Marché** : ouvert depuis une ligne (`PLANIFIE`), au plus un marché en
  cours ou liquidé par ligne, contrôlé sous verrou de la ligne (409) ; un
  nouveau marché est possible après un marché infructueux ou annulé.
  Référence officielle facultative, unique, saisie à l'ouverture ou à
  l'attribution. Étapes : `PLANIFIE` → `EN_PASSATION` → `ATTRIBUE`
  (titulaire, montant, date) → `EN_EXECUTION` (engagement F-02 facultatif,
  ni rejeté ni annulé ; fin contractuelle facultative) → `CONTROLE` (date de
  réception) → `LIQUIDE` (liquidations F-04 facultatives : mandat non annulé,
  même engagement que le marché s'il est renseigné, une liquidation pour un
  seul marché) ; `INFRUCTUEUX` depuis la passation, `ANNULE` depuis toute
  étape en cours, motif obligatoire. Chaque transition : version exigée,
  conditionnée au statut lu, historisée (statuts, échéance fixée, acteur,
  motif), journalisée dans la même transaction.
- **Délais internes (hypothèse V1, configurable)** :
  `MARCHES_DELAI_JOURS_<ETAPE>` pour `PLANIFIE` (30 j), `EN_PASSATION` (60),
  `ATTRIBUE` (15), `EN_EXECUTION` (90), `CONTROLE` (15) — valeurs
  arbitraires, à confirmer avec le responsable des marchés. L'échéance est
  figée à l'entrée dans l'étape ; elle suit la date de lancement prévue de la
  ligne pour `PLANIFIE` et la fin contractuelle saisie pour `EN_EXECUTION`.
- **Retards et alertes** : `GET /marches/retards` (échéance dépassée, plus
  anciens d'abord, paginé, jours de retard) ; `POST /marches/alertes`
  (déclenchement manuel, ou automatique avec
  `ALERTES_AUTOMATIQUES=true`, voir F-05) notifie les comptes
  de `MARCHES_ROLES_GESTION` et l'auteur du marché (catégorie `FINANCE`,
  lien `/marches/<id>`), au plus une fois par marché et par
  `MARCHES_ALERTE_INTERVALLE_JOURS` (défaut 2) ; le compteur repart à zéro à
  chaque changement d'étape. Une alerte ne change pas la version du marché.
- **Rôles (hypothèse V1, configurable)** : gestion `MARCHES_ROLES_GESTION`
  (défaut `RESPONSABLE_MARCHES`) ; lecture `MARCHES_ROLES_LECTURE` (`DAF`,
  `CONTROLEUR_FINANCIER`, `DIRECTEUR_GENERAL`, `ADMIN`).
- **Hors périmètre** : seuils réglementaires et contrôle a priori (DNCMP ou
  autre organe), pièces du dossier d'appel d'offres, avenants, révision
  formelle du plan, numérotation contrôlée des marchés, retrait d'une ligne
  du plan.
- Contraintes CHECK en base en second rideau (exercice, montants, rang,
  versions, motif de clôture, échéance absente des seules étapes finales,
  attribution et réception renseignées, motif de l'historique).

## Points ouverts — installation en section (S-04)

Backend livré (S-04, `apps/api/src/scolarite/installation/`) : fiche
d'installation établie par le chef de section et écart d'effectifs inscrits /
installés (entretien Groupe 3, § 4 : exemple cité de 35 absents sur environ
650). Écrans livrés pour l'année active (`/pedagogie/installations`,
`/scolarite/installations`) : effectifs par section et par classe, liste des
inscrits, installation et annulation par le chef de section, alerte de la
Scolarité. Pas encore d'écran pour les observations ni les années passées.

- **Routes** : `GET /installations` (inscriptions actives de l'année et leur
  installation ; filtres `anneeId`, `sectionId`, `classeId`, `statut` =
  `INSTALLE` ou `NON_INSTALLE` — liste nominative de l'écart —, recherche `q`
  ; paginé), `POST /installations` (établir, ou réinstaller après
  annulation), `POST /installations/:id/annulation` (motif, verrou
  optimiste), `GET /installations/ecarts` (par classe : inscrits, installés,
  écart, avec totaux ; filtres `anneeId`, `departementId`, `sectionId` ;
  paginé par classe), `POST /installations/alertes` (signaler l'écart d'une
  section).
- **Rôles (hypothèse V1, configurable)** : saisie `INSTALLATION_ROLES_SAISIE`
  (défaut `CHEF_SECTION`, limité à ses sections) ; lecture sans restriction
  `INSTALLATION_ROLES_LECTURE` (défaut `ADMIN`, `SCOLARITE`, `DGA_ETUDES`,
  `DIRECTEUR_GENERAL`) ; les rôles à périmètre (B-03) lisent leur périmètre ;
  destinataires de l'alerte `INSTALLATION_ROLES_ALERTE` (défaut `SCOLARITE`).
- **Fiche d'installation** : une par inscription ; inscription active
  (non abandonnée) de l'année universitaire active (422 sinon) ; date
  constatée, aujourd'hui par défaut, jamais dans le futur. Le « reçu de la
  Scolarité » de l'entretien n'est pas saisi : l'inscription créée à la
  validation du dossier en tient lieu (à confirmer : numéro du reçu à
  relever ?). Une filière sans section n'a pas de chef de section : ses
  inscrits ne s'installent que par un rôle de saisie sans périmètre.
- **Écart** : inscriptions actives de l'année − installations en vigueur
  (une installation annulée, ou d'une inscription devenue inactive, ne compte
  plus). Calculé à la demande, rien n'est stocké.
- **Alerte** : manuelle, par le chef de section (ou un lecteur), refusée sans
  écart ; une diffusion ciblée (B-07) par rôle destinataire, catégorie
  `INSCRIPTION`, accusé demandé, lien vers la liste des non-installés.
  Aucune alerte automatique ni seuil ni échéance (à définir : à partir de
  quand un écart doit-il être signalé ?), aucun lien avec la régularité ou le
  paiement des bourses (risque cité par l'entretien).

## Points ouverts — pièces requises (S-03)

Backend livré (S-03, `apps/api/src/scolarite/pieces-requises/`) : liste des
pièces paramétrable par type de dossier, constat des pièces sur le dossier et
contrôle de complétude avant soumission. Remplace, pour le contrôle,
`documentsFournis` (texte libre conservé, plus lu par aucune règle). Écrans
livrés : constat des pièces sur la fiche d'un dossier (`/scolarite/dossiers/:id`)
et tenue de la liste (`/scolarite/pieces-requises` : ajout, modification, retrait
et remise d'une pièce, par type de dossier).

- **Routes** (`SCOLARITE` et `ADMIN`) :
  - référentiel : `GET /pieces-requises` (paginé, filtres `typeDossier`,
    `actif`), `POST /pieces-requises`, `PATCH /pieces-requises/:id`
    (libellé, caractère obligatoire, scan exigé, exemplaires, ordre, source,
    désactivation ; type, code et filière immuables, jamais de suppression) ;
  - dossier : `GET /dossiers-inscription/:id/pieces` (liste de contrôle,
    `complet`, historique des constats retirés), `POST
    /dossiers-inscription/:id/pieces` (constat, scan facultatif ou exigé),
    `POST /dossiers-inscription/:id/pieces/:pieceId/retrait` (motif
    obligatoire, constat conservé).
- **Modèles** : `PieceRequise` (type de dossier, code unique par type,
  filière facultative, `obligatoire`, `fichierExige`, `nombreExemplaires`,
  `actif`, `source`) ; `PieceDossier` (constat par un agent, scan facultatif,
  retrait motivé ; un seul constat en vigueur par pièce et par dossier,
  garanti en base). `DossierInscription.typeDossier` (`INSCRIPTION` ou
  `REINSCRIPTION`).
- **Liste initiale** (seed, à chaque exécution, création seulement : une
  pièce modifiée par la Scolarité n'est jamais écrasée) :
  - inscription en L1, note n° 24/017 du 12/10/2024 : reçu Parcoursup,
    copie légalisée de l'extrait d'acte de naissance, copie légalisée du
    diplôme et de l'attestation de réussite au baccalauréat (scan exigé pour
    ces trois documents), 4 photos prises à l'ISSEG, enveloppe A4 ;
  - réinscription, note n° 24/016 : badge de l'année en cours, 2 photos,
    reçu Parcoursup (scan exigé).
- **Scans** : déposés par `POST /fichiers` (B-04) avec
  `entity=DossierInscription` et `entityId=<dossier>` par l'agent qui
  constate, puis joints au constat ; lisibles par `SCOLARITE` et `ADMIN`
  seulement, et seulement une fois joints à une pièce du dossier.
- **Complétude** : `submit` (vers `SOUMIS`) et `register` (vers `INSCRIT`)
  refusent un dossier dont une pièce obligatoire applicable (type du dossier,
  pièce commune ou de la filière de la classe, active) n'a pas de constat en
  vigueur (`422`, libellés cités). Règle débrayable :
  `SCOLARITE_DOSSIER_PIECES_OBLIGATOIRES` (défaut `true`). Constat et
  retrait verrouillent le dossier comme les transitions.
- **Hypothèses V1 à confirmer** :
  - notes de 2024 reprises pour 2026-2027 (D-06) ;
  - type du dossier : `REINSCRIPTION` par défaut si l'étudiant a déjà un
    matricule, sinon `INSCRIPTION`, modifiable à la création seulement ; la
    migration classe en réinscription les dossiers dont l'étudiant a un
    dossier `INSCRIT` antérieur ;
  - liste commune à toutes les filières, masters compris : pour un master,
    les pièces propres au programme (entretien Groupe 5B) s'ajoutent par
    filière, mais une pièce commune ne peut pas être écartée pour une seule
    filière ;
  - photos, enveloppe et badge : constat physique seul ; scan exigé pour les
    documents ;
  - pièces modifiables jusqu'à `INSCRIT` ou `REJETE`, figées ensuite (`409`) ;
    un retrait après soumission est permis, la complétude est revérifiée à
    l'inscription ;
  - le reçu Parcoursup est à la fois une pièce (présence du document) et une
    preuve de paiement (S-01b, référence et montant) : double saisie à
    réévaluer ;
  - aucun dépôt par l'étudiant lui-même, aucune vérification d'authenticité
    des copies légalisées.

## Points ouverts — circuits paramétrables (C-04)

Backend livré (C-04, `apps/api/src/circuits/`) : moteur générique de circuits
à étapes ordonnées, chaque étape ayant ses rôles responsables, son délai et sa
nature (avis, décision ou traitement). Une instance est rattachée à un objet
métier (`entity`, `entityId`), les décisions sont tracées étape par étape
(`DecisionCircuit`), les étapes en retard sont relancées. Premier circuit :
**demande de reprise de cours** (`REPRISE_COURS`). Écrans : ceux de la reprise
(S-07) et des congés (S-06).

- **Circuit `REPRISE_COURS`** (entretien Groupe 2, Secrétariat Central,
  21/10/2026) : enregistrement (Secrétariat Central) → avis du chef de section
  → avis du chef de département → décision (DGA Études) → transmission
  (Secrétariat Central) → exécution (Scolarité). Le décideur est
  **paramétrable** (`CIRCUIT_REPRISE_COURS_ROLES_DECISION`, ex.
  `DIRECTEUR_GENERAL` selon l'entretien Groupe 4) : la contradiction reste
  ouverte (`docs/REGLES_IMPLEMENTATION.md` § 7).
- **Branchement sur le dossier d'abandon** : fait par S-07 (voir « Points
  ouverts — reprise après abandon (S-07) »). Aucune route ne lance une
  instance : chaque module métier garde la main sur ses propres contrôles.
- **Routes** (préfixe `/api/v1/circuits`) : `GET definitions` et `GET
  a-traiter` (tout compte authentifié ; « à traiter » = étapes en cours dont
  il est responsable, échéance la plus proche d'abord) ; `GET instances/:id`
  (rôles de suivi, lanceur, auteurs d'une décision, responsables de l'étape
  en cours ; 404 sinon) ; `POST instances/:id/decisions` (responsable de
  l'étape) ; `POST instances/:id/annulation` (lanceur seul, motif
  obligatoire) ; `GET instances` (suivi, filtres circuit, statut, retard) et
  `POST relances` (rôles de suivi).
- **Responsables** : comptes actifs portant l'un des rôles de l'étape ; pour
  un chef de section, un chef de département ou un secrétaire de département,
  seulement celui de la section ou du département de l'instance, avec une
  fiche du personnel active. Une étape sans responsable actif est journalisée
  (avertissement) et reste à l'état d'attente.
- **Contrôles** : décision conforme à la nature de l'étape (avis : favorable /
  défavorable ; décision : accordé / refusé ; traitement : fait), sinon 400 ;
  commentaire obligatoire pour un avis défavorable ou un refus ; personne ne
  prend la décision d'une demande qu'il a lancée (séparation des rôles, 403) ;
  verrou optimiste (`version`, 409) ; au plus une instance en cours par objet
  et par circuit (409) ; contraintes `CHECK` en base sur la cohérence des
  statuts.
- **Hypothèses V1, à confirmer** :
  - natures et délais des étapes (2, 5, 5, 7, 2 et 5 jours calendaires),
    surchargeables par `CIRCUIT_REPRISE_COURS_DELAI_JOURS_<ETAPE>` ; ordre et
    présence des étapes par `CIRCUIT_REPRISE_COURS_ETAPES` ;
  - un avis défavorable n'arrête pas le circuit : seul le décideur clôt la
    question, l'avis reste tracé ; pas de renvoi à une étape précédente ;
  - rôles de suivi `SECRETARIAT_CENTRAL`, `DGA_ETUDES`
    (`CIRCUITS_ROLES_SUIVI`) ;
  - relance au plus tous les 2 jours par étape en retard
    (`CIRCUITS_RELANCE_INTERVALLE_JOURS`), déclenchée par `POST
    /circuits/relances`, ou automatique avec `ALERTES_AUTOMATIQUES=true`
    (voir F-05) ;
  - les étapes sont figées dans chaque instance au lancement : un changement
    de configuration ne s'applique qu'aux instances suivantes ;
  - annulation par le lanceur seul.
- **Non couvert** : circuit du courrier arrivé (statut de traitement et preuve
  de transmission aux services, § 6.4 des règles) — le moteur le permet, la
  définition reste à écrire sur une source validée.

## Points ouverts — mémoires de fin d'études (R-01)

Backend livré (R-01, `apps/api/src/memoires/`), d'après REGLES § 6.8 (sujet,
encadrant, jury, validations, prévention des doublons) et l'entretien Groupe 5B.
Écrans livrés :

- **étudiant** (`/etudiant/memoire`) : sujet, dépôt du manuscrit, avancement ;
- **enseignant** (`/enseignant/memoires`) : mémoires qu'il encadre ou dont il est
  membre du jury ; avis de l'encadrant (soutenance autorisée ou corrections
  demandées). La même fiche s'ouvre dans `/pedagogie/memoires` : un chef de
  département qui encadre y rend aussi son avis ;
- **DGA Études** (`/pedagogie/memoires`) : décision sur le sujet, encadrement,
  soutenance (date, lieu, jury), résultat avec le procès-verbal, constat
  d'abandon ; lecture pour le directeur général, et dans leur périmètre
  pour les chefs de département et de section et le secrétariat de département.
  L'écran reprend les rôles **par défaut** : si `MEMOIRES_ROLES_*` ou
  `MEMOIRES_JURY_MINIMUM` change, reporter la valeur dans
  `apps/web/src/app/pedagogie/_lib/memoires.ts`.

Restent sans écran : la reformulation d'un sujet par la DGA Études, la saisie
pour un étudiant, et l'encadrant ou membre du jury qui n'a aucun rôle ouvrant
`/enseignant` ou `/pedagogie`.

- **Circuit** : `PROPOSE` → `VALIDE` (encadrant désigné) → `DEPOSE` (manuscrit)
  → `AUTORISE` (avis de l'encadrant) → `PROGRAMME` (date, lieu, jury) →
  `SOUTENU`. Des corrections demandées ou un ajournement ramènent à `VALIDE` et
  ouvrent un nouveau tour. `REFUSE` et `ABANDONNE`, motivés, sont définitifs :
  l'étudiant propose alors un nouveau sujet. Historique, audit et notification à
  chaque étape.
- **Routes** (préfixe `/memoires`) : `POST /`, `GET /`, `GET /moi`,
  `GET /encadres`, `GET /sujets`, `GET /sujets-proches?sujet=`, `GET /:id`,
  `PUT /:id` ; actions `POST /:id/decision-sujet`, `/:id/encadrement`,
  `/:id/manuscrit`, `/:id/avis-encadrant`, `/:id/soutenance`, `/:id/resultat`,
  `/:id/abandon`. Chaque action porte la `version` lue (409 sinon). Le détail
  indique au compte appelant s'il est l'encadrant (`estEncadrant`), seul à
  pouvoir rendre l'avis.
- **Doublons** : un sujet identique à l'accent, à la casse et à la ponctuation
  près est refusé tant que l'autre n'est ni refusé ni abandonné, même pour deux
  propositions simultanées. Les sujets ressemblants, dont les titres de la
  Bibliothèque, sont signalés (`/sujets-proches`) : une personne juge.
- **Accès** : l'étudiant, l'encadrant et le jury en vigueur voient leur mémoire ;
  les rôles configurés, tous ; un rôle à périmètre (B-03), les siens ; 404 pour
  les autres, `ADMIN` compris. L'étudiant ne lit pas le procès-verbal.
- **Hypothèses V1 à confirmer avec le service Recherche et Formation** :
  - ce service n'a pas de rôle : la DGA Études gère et décide
    (`MEMOIRES_ROLES_GESTION`, `MEMOIRES_ROLES_DECISION_SUJET`) ; un chef de
    département ajouté à l'une de ces listes n'agit que dans son département,
    mais n'est pas notifié des propositions ;
  - tout étudiant inscrit dans l'année peut proposer un sujet, quel que soit son
    niveau, un seul mémoire à la fois ;
  - l'avis favorable de l'encadrant est obligatoire avant la soutenance ;
  - jury de trois membres au moins (`MEMOIRES_JURY_MINIMUM`), un seul président ;
    membres extérieurs et co-encadrant (partenariats) saisis par leur nom ;
  - résultat `ADMIS` ou `AJOURNE` : ni note ni mention, qui figurent sur le
    procès-verbal joint (règles de calcul ouvertes, D-03) ;
  - seuil de ressemblance de 45 % (`MEMOIRES_SEUIL_RESSEMBLANCE`), à ajuster sur
    de vrais sujets.
- **Hors périmètre** : admission en master (voir la section dédiée), envoi
  automatique du mémoire soutenu à la Bibliothèque (`/documents-academiques`
  reste saisi par la numérisation), mémoire exigé pour élaborer un diplôme (S-05).

## Points ouverts — demandes de travaux (MB-01)

Backend livré (MB-01, `apps/api/src/travaux/`) : circuit de maintenance des
bâtiments décrit par le diagnostic (§ 4.7.2) — signalement → constat → devis →
validation DAF → exécution → rapport → clôture. Le service n'a ni poste ni accès
Internet sur place : la saisie se fait depuis un mobile ou par un service relais.

Écrans livrés (`apps/web/src/app/travaux/`) : espace `/travaux` ouvert à tout le
personnel, avec signalement, suivi, constat, devis en lignes, décision de la
DAF (`/travaux/devis`), lancement, rapport, pièces, clôture et annulation. Un
compte sans fiche du personnel active y entre, mais l'API refuse son
signalement. Les étapes de la fiche nomment la personne qui a signalé, celle
qui a fait le constat, l'auteur du devis, le décideur et la personne qui a
clôturé ; l'API n'enregistre pas l'auteur du lancement ni du rapport.

- **Routes** (préfixe `/demandes-travaux`) : `POST /` (signaler), `GET /`
  (filtres `statut`, `localId`, `corpsMetier`, `urgent`, paginé), `GET /:id`,
  `GET /devis-a-valider` ; actions `POST /:id/constat`, `/:id/devis`,
  `/:id/devis/:devisId/decision`, `/:id/execution`, `/:id/rapport`,
  `/:id/cloture`, `/:id/annulation`, `/:id/pieces`. Chaque action porte la
  `version` lue (verrou optimiste, 409 sinon) ; tout saut d'étape est refusé.
- **Rôles configurables** : traitement `TRAVAUX_ROLES_TRAITEMENT` (défaut
  `CHARGE_TRAVAUX`), validation des devis `TRAVAUX_ROLES_VALIDATION` (défaut
  `DAF`), lecture seule `TRAVAUX_ROLES_LECTURE` (défaut `DIRECTEUR_GENERAL`).
- **Hypothèses V1 à confirmer avec le service** :
  - signale tout compte ayant une fiche du personnel active, ou un rôle de
    traitement ; l'accueil qui reçoit un appel saisit pour le signalant (champ
    libre `signalantExterne`) ; les étudiants ne signalent pas ;
  - lieu : un local du référentiel ou, à défaut, un emplacement libre ;
  - corps de métier : plomberie, électricité, maçonnerie, autre (liste à
    compléter) ; « urgent » est un simple indicateur, sans délai ni priorité
    de traitement tant que l'urgence n'est pas définie ;
  - devis chiffré en GNF par lignes (quantité × prix unitaire, arrondi au
    centime) ; un devis refusé (motif obligatoire) renvoie la demande au
    constat pour un nouveau devis (rang suivant) ;
  - aucun seuil de dispense par défaut : tout devis passe par la DAF. Avec
    `TRAVAUX_SEUIL_DISPENSE_VALIDATION`, un devis strictement inférieur est
    validé d'office (`dispenseSeuil`) — montant à fixer par la DAF ;
  - séparation des rôles : ni l'auteur du devis ni le signalant ne le décident ;
  - ouvriers saisis par leur nom (pas forcément de compte) ; aucune annulation
    après le début de l'exécution ; le signalant annule seul tant que la
    demande n'est pas constatée ;
  - clôture : facture et reçu joints exigés quand le devis validé n'est pas nul
    (`TRAVAUX_CLOTURE_PIECES_OBLIGATOIRES`, défaut `true`) ;
  - le signalant voit sa demande et ses photos, jamais les devis ni les
    factures ; il est notifié de la clôture et d'une annulation faite par un
    autre (catégorie de notification `TRAVAUX`, nouvelle) ;
  - module distinct du Support IT (§ 6.9) ; pas de numérotation contrôlée des
    demandes ni de lien avec la comptabilité (engagement, paiement) en V1 ;
    `Local.enChantier` n'est pas mis à jour automatiquement.

## Points ouverts — éditions universitaires (E-01)

Backend livré (E-01, `apps/api/src/editions/`), d'après l'entretien Groupe 5a :
manuscrit reçu → comité de lecture → décision → ISBN → parution et archivage →
copie à la Bibliothèque.

Écrans livrés (`apps/web/src/app/publications/`) : espace `/publications` avec
la liste filtrée, l'enregistrement et la modification de la notice, les
fichiers, la transmission au comité, les avis, la décision, l'ISBN, la parution,
la remise à la Bibliothèque et le retrait. `DGA_RECHERCHE` y enregistre la
décision du comité, que le service ne voit plus. `DIRECTEUR_INNOVATION` et
`DIRECTEUR_GENERAL` y consultent les dossiers. Catalogue des publications parues
(`GET /publications/catalogue`) : `/publications/catalogue` pour cet espace et
`/bibliotheque/publications` pour les rôles de la Bibliothèque, dont `ETUDIANT`
et `ENSEIGNANT`. L'API l'ouvre à tout compte ; les autres rôles n'ont pas encore
d'accès à l'écran.

- **Routes** (préfixe `/publications`) : `GET /catalogue` (publications parues,
  notice seule, tout compte connecté) ; `POST /`, `GET /` (filtres `statut`,
  `type`, `q`), `GET /:id`, `PUT /:id` ; actions `POST /:id/pieces`,
  `/:id/transmission`, `/:id/avis`, `/:id/decision`, `/:id/isbn`,
  `/:id/publication`, `/:id/depot-bibliotheque`, `/:id/retrait`. Les actions
  portent la `version` lue (409 sinon), sauf l'ajout d'un avis ou d'une pièce,
  qui l'augmente : une décision prise sans avoir vu le dernier avis est refusée.
- **Avant la première parution** : un `ADMIN` crée le registre de numérotation
  `PUBLICATIONS` (`POST /registres-numerotation`). Sans lui, seul un code
  d'archive saisi à la main est possible.
- **Règles reprises de l'entretien** : comité de lecture ; ISBN attribué par le
  service, saisi et tracé, sans API externe (clé de contrôle vérifiée,
  unicité) ; revues Pesso et Faisceau ; code d'archive automatique ou saisi ;
  copie remise à la Bibliothèque.
- **Hypothèses V1 à confirmer avec les Éditions** :
  - le comité est sous l'autorité de la DGA Recherche : le rôle
    `DGA_RECHERCHE` enregistre seul la décision (`EDITIONS_ROLES_DECISION`) ;
    le service enregistre les avis, au nom des lecteurs ;
  - un avis au moins par tour (`EDITIONS_AVIS_MINIMUM`), un seul par lecteur ;
    une révision ouvre un nouveau tour, avec un nouveau manuscrit et de
    nouveaux avis ;
  - ISBN obligatoire pour un ouvrage, facultatif sinon
    (`EDITIONS_TYPES_ISBN_OBLIGATOIRE`) ; l'ISSN des revues n'est pas géré ;
  - un ISBN se corrige avec un motif avant la parution ; après la parution, la
    notice est figée (aucune correction ni retrait en V1) ;
  - format du code d'archive : celui du registre, `<préfixe>-<année>-<séquence>`,
    l'année étant celle de l'enregistrement de la parution ;
  - les manuscrits, rapports et versions finales ne sont lus que par les rôles
    du module ; le catalogue ne donne pas accès au fichier ;
  - la remise à la Bibliothèque est seulement constatée : aucun `Ouvrage` n'est
    créé dans son catalogue ;
  - auteurs et lecteurs sont des noms libres, sans lien avec un compte, et ne
    sont pas notifiés. Ventes, tirages et droits d'auteur sont hors périmètre.

## Points ouverts — certifications du Centre d'innovation pédagogique

API livrée (`/certifications`) ; écrans livrés dans l'espace Innovation
(`/innovation`) : sessions, journées et présences, participants, résultats,
certificats. Le directeur général les consulte sans pouvoir agir. Le PDF est
produit par le modèle `CERTIFICAT_CIP_V1` du worker.

- **Source** : entretien Groupe 5a — certificats obtenus après deux
  regroupements et du travail à distance ; besoin de suivre l'assiduité et de
  produire les certificats avec un QR code. Le reste est une **hypothèse de
  première version**.
- **Session** (`GET/POST /sessions`, `GET/PUT /sessions/:id`) : intitulé, dates
  et assiduité exigée en %, fixée par le centre (aucune valeur par défaut : elle
  n'est pas citée en entretien ; absente, le centre décide seul).
- **Journées** (`POST /sessions/:id/journees`, `DELETE /journees/:id`) : jours où
  la présence se relève, 100 au plus. Elles ne changent plus dès qu'un résultat
  est prononcé.
- **Présences** (`GET/PUT /journees/:id/presences`) : relevées par participant,
  corrigibles jusqu'à son résultat ; l'audit garde chaque valeur changée.
- **Participants** (`GET/POST /sessions/:id/participants`, `GET/PUT/DELETE
  /participants/:id`) : saisis par le centre, sans compte ; une inscription par
  personne et par session (nom, prénom, date de naissance).
- **Résultat** (`POST/DELETE /participants/:id/resultat`) : réussite refusée si
  une présence manque ou si l'assiduité est insuffisante ; échec avec motif. Un
  résultat s'annule tant qu'aucun certificat n'est en vigueur.
- **Certificats** (`POST /sessions/:id/certificats`) : demandés pour toutes les
  réussites qui n'en ont pas, 50 par appel, numérotés dans le registre
  `CERTIFICATS_CIP` que l'`ADMIN` crée. Un seul en vigueur par participant ;
  révoqué par l'`ADMIN`, il peut être remplacé.
- **Rôles** (`CERTIFICATIONS_ROLES_*`) : gestion `DIRECTEUR_INNOVATION`, lecture
  `DIRECTEUR_GENERAL`.
- **À confirmer par l'ISSEG** : modèle, signataire et valeur du certificat ;
  assiduité exigée et autres conditions de réussite (évaluation, travail à
  distance) ; qui relève les présences ; durée de conservation des fiches.
- **Limites connues** : les cours restent dans Moodle, sans lien avec la session ;
  le participant ne consulte ni son assiduité ni son certificat en ligne : le
  centre le lui remet ; pas d'absence justifiée distincte.

## Points ouverts — laboratoires

API livrée (`/laboratoires`) ; écrans livrés dans l'espace Laboratoires (même
adresse) : séances, consommables et mouvements, matériel, bilan, fiche. Tout le
personnel peut ouvrir l'espace, l'API n'y montre que les laboratoires confiés ; le
menu le propose à la gestion, à la lecture et aux responsables désignés.

- **Source** : entretien Groupe 5B (travaux pratiques, matériel, rapport annuel)
  et REGLES § 6.8 (commencer par les TP, les consommations et les équipements).
  Le reste est une **hypothèse de première version**.
- **Laboratoire** (`GET/POST /`, `GET/PUT /:id`) : code, libellé, local et
  responsable, membre actif du personnel. Désactivé, il garde son historique et
  ne reçoit plus de saisie.
- **Droits** : le responsable tient son laboratoire quel que soit son rôle ; il
  n'en voit pas d'autre. `LABORATOIRES_ROLES_GESTION` (`DGA_ETUDES`) crée,
  désigne et saisit partout ; `LABORATOIRES_ROLES_LECTURE` (`DIRECTEUR_GENERAL`)
  consulte tout. `GET /acces` dit ce que le menu peut proposer.
- **Équipements** (`GET/POST /:id/equipements`, `PUT /equipements/:id`) : une
  ligne par désignation, avec la quantité et le nombre en panne. Quantité 0 :
  sorti de l'inventaire.
- **Consommables** (`GET/POST /:id/consommables`, `GET/PUT /consommables/:id`,
  `GET/POST /consommables/:id/mouvements`, `POST /mouvements/:id/annulation`) :
  le stock est la somme des mouvements, au millième, jamais négatif. Une sortie
  hors séance exige un motif. Le responsable est prévenu quand le stock passe au
  seuil fixé, sauf s'il fait lui-même la saisie.
- **Séances de TP** (`GET/POST /:id/seances`, `POST /seances/:id/annulation`) :
  séances tenues, avec classe, effectif et consommations sorties du stock dans la
  même transaction. Une séance ne se modifie pas : elle s'annule avec un motif et
  le stock est rendu.
- **Bilan** (`GET /:id/bilan`) : séances, heures, participations, détail par
  classe, consommations et état du matériel, sur une année au plus.
- **À confirmer par l'ISSEG** : liste des laboratoires et de leurs responsables ;
  qui les supervise ; contenu attendu du rapport annuel ; seuils d'alerte.
- **Limites connues** : la planification reste dans l'emploi du temps, sans lien
  avec les séances tenues ; pas de suivi individuel d'un appareil ni de date de
  péremption ; le bilan donne le stock et le matériel du jour, pas ceux de la fin
  de période ; pas de présence nominative des étudiants.

## Points ouverts — référentiel des locaux (B-08)

Backend et écrans livrés : `/admin/referentiels/locaux` (`ADMIN` seul écrit,
tout compte connecté lit l'API). Recherche, création, modification, local en
travaux, désactivation et réactivation ; aucune suppression, pour garder
l'historique des interventions. À confirmer avec l'ISSEG : la liste réelle des
bâtiments et des locaux, et qui la tient à jour. Pas d'import de fichier.

## Points ouverts — admission en master

API livrée (`/admissions-master`) ; écrans livrés dans l'espace Pédagogie
(`/pedagogie/admissions-master`) : campagnes, dossiers, pièces, notes, décisions.
Le directeur général les consulte sans pouvoir agir.

- **Source** : entretien Groupe 5B (Recherche et Formation) — pièces par
  programme, frais de dossier non remboursables dont l'accord se trace, test
  écrit et oral, moyenne d'au moins 5 sur 10, dans la limite des places. Le
  reste est une **hypothèse de première version**.
- **Campagne** (`GET/POST /campagnes`, `GET/PUT /campagnes/:id`) : une par
  programme et par année ; places, dernier jour de dépôt, frais éventuels et
  pièces demandées. Une pièce déjà reçue d'un candidat ne se retire plus, et les
  places ne passent pas sous le nombre d'admis.
- **Candidature** (`GET/POST /campagnes/:id/candidatures`, `GET/PUT
  /candidatures/:id`, `/pieces`) : saisie par l'ISSEG, une seule par personne et
  par campagne (nom, prénom, date de naissance). Chaque pièce se constate, avec
  un scan facultatif.
- **Recevabilité** (`/recevabilite`) : refusée tant qu'il manque une pièce
  obligatoire, l'accord sur les frais ou la référence du reçu ; la réponse dit ce
  qui manque. Un dossier irrecevable (motif) peut être complété puis repris.
- **Notes** (`/notes`) : sur 10, moitié écrit moitié oral ; moyenne arrondie au
  centième inférieur. Corrigibles jusqu'à la décision.
- **Décision** (`/decision`) : admis, liste d'attente ou non admis. Deux
  décisions simultanées ne dépassent jamais les places. Un motif est exigé pour
  refuser un candidat qui a la moyenne ou à qui il manque une note.
- **Désistement** (`/retrait`) : libère la place ; la liste d'attente n'avance
  pas seule.
- **Traces** : historique par candidature ; l'audit ne contient ni l'identité du
  candidat ni les motifs.
- **Réglages** (`ADMISSION_MASTER_*`) : gestion et décision `DGA_ETUDES`, lecture
  `DIRECTEUR_GENERAL`, moyenne minimale 5, part de l'écrit 50 %.
- **À confirmer par l'ISSEG** : liste des programmes et de leurs pièces ; poids
  de l'écrit et de l'oral ; qui gère et qui décide (le service Recherche et
  Formation n'a pas de rôle) ; où les frais sont encaissés ; passage d'un admis à
  l'inscription (aucun étudiant n'est créé) ; durée de conservation des dossiers
  non admis.
- **Limites connues** : pas de dépôt en ligne ni de message au candidat ; une
  décision d'admission ou de refus ne se corrige pas (seul le désistement est
  possible après une admission).

## Points ouverts — emploi du temps

API livrée (`/emplois-du-temps`) ; écrans livrés : `/scolarite/emplois-du-temps`
(semaine type d'une classe, séances à annuler, déplacer ou rétablir, dates des
semestres), `/pedagogie/emplois-du-temps` (consultation pour `DGA_ETUDES`, les
chefs de département et de section et les secrétaires, dans leur périmètre),
`/enseignant/emploi-du-temps` et `/etudiant/emploi-du-temps` (une semaine à la
fois).

- **Sources** : les entretiens citent les emplois du temps et les salles, sans
  règle. Tout ce qui suit est une **hypothèse de première version**.
- **Semestres** (`GET/POST /semestres`, `PUT /semestres/:id`) : deux par année au
  plus, dates communes à toutes les classes, sans chevauchement.
- **Semaine type** (`GET/POST /creneaux`, `PUT/DELETE /creneaux/:id`) : un cours
  rattaché à une classe, un jour, des heures libres et une salle du référentiel
  des locaux (facultative). `GET /cours?classeId=` donne les cours à placer.
- **Conflits refusés (409)** : même salle, même enseignant ou même classe à la
  même heure, séances déplacées comprises. Le contrôle se fait sous verrou du
  semestre : deux saisies simultanées ne prennent pas la même place. Une salle
  désactivée ou en travaux est refusée.
- **Séances** : `POST /creneaux/:id/annulations` et `/deplacements` (motif
  obligatoire, report dans le même semestre), `DELETE
  /creneaux/:id/exceptions/:date` pour rétablir. L'enseignant et les étudiants
  actifs de la classe reçoivent une notification, sauf pour une séance passée.
- **Lecture** : `GET /seances` (classe, enseignant ou salle, six semaines au
  plus) ; `GET /mes-seances` pour l'enseignant (ses cours) et l'étudiant (sa
  classe, année active).
- **Classes à consulter** : `GET /classes` (sous `/emplois-du-temps`, recherche `q`) ne
  donne que les classes dont l'appelant peut lire l'emploi du temps.
- **Rôles** (`EMPLOI_DU_TEMPS_ROLES_*`) : saisie `SCOLARITE` ; lecture de tout
  `ADMIN` et `DGA_ETUDES` ; chefs de département, de section et secrétaires dans
  leur périmètre.
- **Limites connues** : pas de demi-groupes (une classe n'a qu'un cours à la
  fois) ; pas de jours fériés (chaque séance s'annule une par une) ; modifier un
  créneau change tout le semestre, semaines passées comprises ; le changement
  d'enseignant d'un cours déjà placé ne revérifie pas les conflits.
- **À confirmer par l'ISSEG** : qui saisit, calendrier commun ou par niveau,
  heures d'ouverture, cours le dimanche.

## Points ouverts — énergie (MB-02)

Backend livré (MB-02, `apps/api/src/energie/`) : suivi du carburant des groupes
électrogènes et journal des coupures de courant (entretien Groupe 6). Le
service n'a ni poste ni Internet sur place : les réponses sont gardées légères
pour une saisie depuis un téléphone.

Écrans livrés (`apps/web/src/app/energie/`) : espace `/energie` avec les groupes
électrogènes (niveau, relevés, livraisons, bilan d'une période, mise hors
service) et le journal des coupures. Un relevé ou une coupure n'a pas de clé
d'unicité : après une panne réseau, l'écran demande de vérifier avant de
recommencer.

- **Routes** : `GET /groupes-electrogenes` (niveau courant et état d'alerte de
  chaque groupe ; filtres `actif`, `localId` ; paginé), `POST
  /groupes-electrogenes`, `GET` et `PATCH /groupes-electrogenes/:id` (verrou
  optimiste ; mise hors service par `actif=false`), `GET` et `POST
  /groupes-electrogenes/:id/releves` (relevé de niveau ou livraison),
  `POST /groupes-electrogenes/:id/releves/:releveId/annulation` (motivée),
  `GET /groupes-electrogenes/:id/bilan?du=&au=` (niveaux, livraisons,
  consommation estimée, coupures du groupe ; un an au plus) ; `GET` et `POST
  /coupures-courant` (filtres `du`, `au`, `groupeId`, `enCours`),
  `POST /coupures-courant/:id/fin`, `POST /coupures-courant/:id/annulation`.
- **Réseau coupé pendant l'envoi** : relevés et coupures acceptent une clé
  d'idempotence facultative (`cleIdempotence`) ; renvoyer la même clé rend la
  première saisie au lieu d'en ajouter une. Les écrans l'envoient.
- **Modèles** : `GroupeElectrogene` (code, local B-08 facultatif, capacité,
  seuil propre facultatif, état d'alerte), `ReleveCarburant` (`NIVEAU` ou
  `APPROVISIONNEMENT` : quantité livrée, montant et fournisseur facultatifs),
  `CoupureCourant` (début, fin, groupe démarré ou non). Aucune suppression ni
  modification d'un relevé : annulation motivée, relevé conservé. Contraintes
  CHECK en base (volumes, livraison ↔ quantité, annulation complète, fin après
  le début, groupe démarré ⇒ groupe indiqué, seuil < capacité).
- **Alerte de niveau bas** : quand le dernier relevé en vigueur passe sous le
  seuil, les rôles d'alerte sont notifiés **une seule fois** (catégorie
  `TRAVAUX`, sauf l'auteur du relevé) ; l'alerte se réarme quand le niveau
  repasse au-dessus du seuil (livraison, annulation du relevé fautif, seuil
  modifié). Calcul sous verrou de la ligne du groupe : des relevés simultanés
  ne produisent qu'une alerte. Un groupe hors service n'alerte pas.
- **Consommation estimée** : premier niveau de la période + livraisons
  suivantes − dernier niveau. Elle suppose des relevés réguliers ; aucun
  compteur horaire du groupe n'est suivi.
- **Hypothèses V1** (configurables, `.env.example`) :
  - unité : **litres** ; seuil par défaut à **25 %** de la capacité
    (`ENERGIE_SEUIL_ALERTE_POURCENT`), surchargeable groupe par groupe ;
  - saisie : `CHARGE_TRAVAUX` (`ENERGIE_ROLES_SAISIE`) ; gestion des groupes :
    `ADMIN`, `CHARGE_TRAVAUX` (`ENERGIE_ROLES_GESTION`) ; lecture : `DAF`,
    `DIRECTEUR_GENERAL` (`ENERGIE_ROLES_LECTURE`) ; alerte : `CHARGE_TRAVAUX`,
    `DAF` (`ENERGIE_ROLES_ALERTE`) ;
  - une coupure concerne tout le site : elle n'est rattachée qu'au groupe
    démarré (ou qui n'a pas pu l'être), pas à un bâtiment ; aucun contrôle de
    chevauchement entre coupures ;
  - dates acceptées jusqu'à 5 minutes dans le futur (horloge du téléphone) ;
  - pas de lien avec l'engagement de dépense (F-02) pour l'achat de carburant,
    pas de relance automatique en l'absence de relevé.

## Points ouverts — reprise après abandon (S-07)

Backend livré (S-07, `apps/api/src/scolarite/abandon/`) : la demande de
reprise après abandon circule dans le circuit `REPRISE_COURS` (C-04) au lieu
d'être décidée directement par la Scolarité.

Écrans livrés : `/scolarite/abandons` (liste, signalement, dépôt et retrait
d'une demande, dernière étape), `/etudiant/abandons` (son abandon, sa demande),
`/pedagogie/reprises` (avis des chefs de section et de département, décision de
la DGA Études) et `/courrier/reprises` (Secrétariat central : enregistrement et
transmission). Les liens des notifications (`/abandons/:id`,
`/circuits/instances/:id`) mènent à l'écran du rôle. À confirmer avec l'ISSEG :
ce que l'étudiant peut lire des avis rendus sur sa demande.

- **Routes** (`/api/v1/abandons`) :
  - `POST /:id/demander-reprise` : rôles de `ABANDON_REPRISE_ROLES_DEMANDE`
    (défaut `SECRETARIAT_CENTRAL`, `SCOLARITE`) et l'étudiant concerné
    (`ABANDON_REPRISE_PAR_ETUDIANT`, défaut `true` ; un autre abandon lui
    répond 404). Passe l'abandon en `REPRISE_DEMANDEE` et lance le circuit
    dans la même transaction (contexte : section de la filière de la classe
    de l'année si elle est ouverte, sinon département de la filière) ;
  - `GET /:id` : Scolarité, ADMIN, rôles de demande, et l'étudiant pour le
    sien ; renvoie `instanceCircuitId`, la dernière instance du circuit ;
  - `GET /` (statut, année, recherche `q` sur le nom ou le matricule) et
    `POST /` (signalement) : `SCOLARITE` et `ADMIN` ;
  - `GET /miens` : abandons de l'étudiant connecté ;
  - listes et fiche donnent l'étudiant, l'année et `repriseDemandable` ; la
    fiche ajoute la classe et l'étape en cours de la demande (`circuit`) ;
  - **`POST /:id/decider-reprise` est supprimée** (rupture d'API) : on
    décide par `POST /circuits/instances/:id/decisions` à l'étape de décision
    (DGA Études par défaut, `CIRCUIT_REPRISE_COURS_ROLES_DECISION`).
    Aucun écran ne l'utilisait.
- **Issue** (dans la transaction qui clôt l'instance, une erreur annule la
  clôture) :
  - accord → `REPRISE_ACCORDEE`, inscription réactivée, réinscription Moodle ;
  - refus → `REPRISE_REFUSEE` (un recours relance une nouvelle instance) ;
  - instance annulée par son lanceur (demande retirée) → retour à l'état
    d'avant la demande (`CONSTATE`, ou `REPRISE_REFUSEE` pour un recours) ;
  - `decideParId` et `dateDecisionReprise` = auteur et date de l'étape de
    décision ;
  - l'étudiant est notifié de l'issue quand un agent a déposé la demande à sa
    place (le lanceur l'est déjà par C-04).
- **Démarrage** : l'API refuse de démarrer si la configuration du circuit
  `REPRISE_COURS` n'a plus d'étape de nature décision.
- **Hypothèses V1, à confirmer** :
  - la reprise n'est appliquée qu'à la **fin** du circuit (exécution par la
    Scolarité), pas dès la décision : l'inscription reste inactive entre les
    deux ;
  - l'étudiant peut déposer lui-même sa demande en ligne ; l'entretien
    Groupe 2 décrit un dépôt auprès du Secrétariat central, que celui-ci
    peut faire en son nom ;
  - pas de pièce jointe à la demande ni de motif saisi par l'étudiant ;
  - `ADMIN` ne dépose plus de demande (il en déposait jusqu'ici) sauf à
    l'ajouter à `ABANDON_REPRISE_ROLES_DEMANDE` ;
  - aucun délai pour demander une reprise après le constat d'abandon.
- **Toujours ouvert** : le décideur (DGA Études ou directeur général,
  `docs/REGLES_IMPLEMENTATION.md` § 7).

## Points ouverts — projets d'actes (C-03)

Backend livré (C-03, `apps/api/src/courrier/projets-actes/`) : « le service
rédige des projets d'actes, qui sont signés par l'autorité hiérarchique »
(entretien Groupe 5B). Écrans livrés dans l'espace Courrier
(`/courrier/projets`) : liste filtrée, projet libre ou tiré d'un modèle,
modification, soumission et abandon par la rédaction, signature ou renvoi par
l'autorité, versions précédentes et historique. Le lien des notifications y
conduit. Les modèles se tiennent sur `/courrier/modeles` (création,
modification, retrait ; la Direction les consulte). Les écrans
reprennent les rôles **par défaut** : si `PROJETS_ACTES_ROLES_*` change,
reporter la valeur dans `apps/web/src/app/courrier/_lib/projets-actes.ts`.

- **Routes** : modèles `GET/POST /modeles-actes`, `PATCH /modeles-actes/:id`
  (modification ou désactivation, jamais de suppression, code immuable) ;
  projets `POST /projets-actes` (depuis un modèle actif, dont la rubrique
  s'impose et dont le champ `{{objet}}` reprend l'objet, ou librement),
  `GET /projets-actes` (filtres `statut`, `rubrique`, recherche `q` dans
  l'objet ; paginé), `GET /projets-actes/:id` (texte courant, révisions,
  historique), `GET /projets-actes/:id/revisions/:numero`, `PATCH
  /projets-actes/:id` (nouvelle révision), `POST /projets-actes/:id/soumission`,
  `POST /projets-actes/:id/decision` (`SIGNER` ou `RENVOYER` avec motif),
  `POST /projets-actes/:id/abandon` (motif).
- **Circuit** : `BROUILLON` → `SOUMIS` → `SIGNE`, ou `RENVOYE` (motif) →
  nouvelles révisions → resoumission ; `ABANDONNE` (motif) possible tant que
  le projet n'est pas signé. Verrou optimiste (`version`) sur chaque action,
  historique (`HistoriqueProjetActe`) et audit.
- **Révisions** : chaque modification crée une révision complète (rubrique,
  objet, texte) avec son empreinte SHA-256 ; aucune n'est modifiée ni
  supprimée. La signature porte sur la révision lue (`revision` dans la
  requête), qui doit être la révision soumise (sinon 409).
- **Numérotation après signature seulement** : la signature enregistre l'acte
  au registre des actes (C-01, registre de numérotation `ACTES_DG`, date de
  l'acte = jour de la signature, enregistré au nom du signataire) dans la même
  transaction ; sans registre actif, rien n'est signé ni consommé (409). Le
  projet garde le lien vers l'acte (`courrierId`, `numeroActe`).
- **Rôles (hypothèse V1, configurable)** : rédaction
  `PROJETS_ACTES_ROLES_REDACTION` (défaut `SECRETARIAT_CENTRAL`), signature
  `PROJETS_ACTES_ROLES_SIGNATURE` (défaut `DIRECTEUR_GENERAL`) ; lecture pour
  les deux. Tous les rédacteurs modifient tous les projets (service
  collectif). `ADMIN` n'a aucun accès.
- **Séparation (hypothèse V1)** : un compte qui a rédigé le projet (création
  ou une révision) ne le signe ni ne le renvoie (403), même s'il cumule le
  rôle de signature.
- **Signature (hypothèse V1)** : pas de signature électronique ; la trace est
  le signataire, l'horodatage, la révision signée et son empreinte. Pas de
  délégation de signature. Le scan de l'acte signé sur papier se joint ensuite
  à l'acte (C-01), qui se diffuse avec accusé (C-02).
- **Notifications** (catégorie `COURRIER`, lien `/projets-actes/<id>`) : à la
  soumission, les comptes de signature (hors rédacteurs) ; au renvoi et à la
  signature, les rédacteurs ; à l'abandon d'un projet soumis, les comptes de
  signature.
- **Hors périmètre V1** : visas intermédiaires avant la signature (le moteur
  de circuits C-04 pourra les porter si le service en exprime le besoin),
  génération PDF de l'acte depuis le texte (B-06), modèles à champs
  structurés autres que `{{objet}}`.

## Points ouverts — assistance informatique

Écrans livrés (`/assistance`) pour tout le personnel : dépôt d'une requête
(`POST /requetes`), liste de ses requêtes et suivi des interventions. Le
traitement reste dans `/it`. Formations (`/assistance/formations`) : cours du
service informatique et inscription (`POST /cours-support-it/:id/inscriptions`).

- **Limites venant de l'API** : compte sans fiche du personnel refusé à
  l'envoi ; aucune désinscription d'une formation. `GET
  /requetes?mesRequetes=true` rend à chacun les requêtes qu'il a déposées, y
  compris celles d'un technicien adressées à un autre sous-service (choix
  « Celles que j'ai envoyées » dans `/assistance`). Les étudiants peuvent s'inscrire par l'API,
  mais n'ont pas d'écran : à confirmer avec le service informatique.

- **Suivi d'une requête** : la réponse porte l'auteur et la date de la prise en
  charge, et le technicien désigné. `RESPONSABLE_IT` et `ADMIN` la confient par
  `PATCH /requetes/:id/confier`, parmi `GET /requetes/:id/techniciens`
  (techniciens en activité du sous-service). À défaut, elle revient au premier
  technicien qui la prend en charge ou intervient. Hypothèse : la désignation
  n'empêche pas ses collègues du sous-service d'intervenir. Écrans livrés : le
  technicien se choisit sur la fiche `/it/requetes/:id`, et le demandeur voit dans
  `/assistance/:id` qui s'occupe de sa requête ou quel sous-service l'attend.
  Les requêtes déjà en cours avant le 30/12/2026 n'ont ni auteur ni date.

## Points ouverts — messagerie interne

Backend livré (`apps/api/src/messagerie/`) : `POST /messages`, `GET
/messages/recus`, `/envoyes`, `/:id`, et `GET /messages/destinataires?q=`
(recherche d'un collègue par nom, poste ou département). Besoin exprimé par les Groupes 5a et 5B :
remplacer WhatsApp. Chaque destinataire reçoit une notification « Nouveau
message », sans le contenu, avec le lien `/messages/:id`.

Écrans livrés (`/messages`) pour tout le personnel : messages reçus et envoyés,
rédaction avec recherche des destinataires et pièces jointes, discussion
complète avec réponse (à l'auteur ou à tous), messages non lus signalés et
accusés de lecture sur les messages envoyés. Les anciennes
pages `/enseignant/messages` et `/it/messagerie` y renvoient.

Pièces jointes (API) : l'expéditeur dépose ses fichiers (`POST /fichiers`, sans
`entity`), puis les cite dans `fichierIds` à l'envoi. Un fichier ne part qu'une
fois ; seuls l'expéditeur et les destinataires peuvent le lire
(`GET /fichiers/:id/contenu`), sans exception pour `ADMIN`. Le détail du message
donne la liste des pièces, les listes seulement leur nombre.

Fils de discussion (API) : `reponseAId` à l'envoi rattache une réponse à un
message envoyé ou reçu ; `GET /messages/:id/fil` rend l'échange, du plus récent
au plus ancien. Chacun n'y voit que les messages qu'il a envoyés ou reçus : une
personne ajoutée en cours d'échange ne lit pas ce qui précède. Les messages
antérieurs à cette version ne sont pas regroupés.

Accusés de lecture (API) : `PATCH /messages/lecture` date la première lecture des
messages reçus et lit leurs notifications ; `GET /messages/non-lus/compte` donne
le nombre de messages non lus. L'expéditeur voit qui a lu et quand (hypothèse à
confirmer) ; un destinataire ne sait pas si les autres ont lu. Les messages
antérieurs à cette version restent « non lus » jusqu'à leur ouverture.

- **Hypothèses V1 à confirmer avec l'ISSEG** :
  - 5 pièces au plus par message (`MESSAGERIE_PIECES_MAX`), mêmes types et taille
    que les autres dépôts (`STORAGE_*`) ;
  - seul le personnel (fiche active) cherche un destinataire, et seulement parmi
    le personnel en activité ; la réponse donne nom, prénom et poste ;
  - l'envoi lui-même reste ouvert à tout compte qui connaît l'identifiant du
    destinataire, donc à une réponse d'un étudiant à un agent.
- **Emploi du temps de l'enseignant** : livré, voir « Points ouverts — emploi du
  temps ».

## Points techniques à surveiller

- **`emprunt.service.integration-spec.ts` — test "quota atteint (10 emprunts en
  cours pour un ENSEIGNANT) : refus" fragile aux conditions réseau du moment**
  (observé 22/08, chantier `feat/scolarite-inscriptions-listing`, deux
  échecs reproductibles au même endroit lors de l'exécution complète de la
  suite d'intégration). Root cause : le test enchaîne 10 créations
  d'emprunt **séquentielles** pour atteindre le quota ; avec la latence Neon
  observée ce jour-là (3 à 9 s par création), le total dépasse le timeout
  Jest par défaut de 30 s. **Ce n'est pas un défaut du code** (le service
  fonctionne correctement — les 9 autres tests de la même suite passent,
  et le comportement métier n'est pas en cause), c'est un test dont le
  budget de temps ne tient pas compte de la latence réseau variable de la
  base de test distante. Pas un chantier à ouvrir maintenant — deux pistes
  à trancher plus tard : augmenter le timeout de ce test spécifique, ou
  paralléliser les 10 créations (`Promise.all`) pour réduire le temps total.
  Même symptôme reproduit le 26/08 sur
  `stats.service.integration-spec.ts` (chantier `feat/support-it-module`,
  ~12 allers-retours séquentiels) — corrigé cette fois en appliquant la
  première piste (timeout de test étendu à 120s), succès confirmé en ~8s
  au ré-essai.

- **Limitation des requêtes** (`apps/api/src/limitation/`) : quotas par
  utilisateur connecté, par compte et par IP pour la connexion, par IP sinon ;
  compteurs dans Redis en production, repli par instance si Redis est coupé.
  Variables et valeurs par défaut dans `.env.example`. À faire au déploiement :
  renseigner `PROXYS_DE_CONFIANCE`. Les valeurs par défaut sont des choix
  techniques de départ, à ajuster d'après l'usage réel. Limite connue : des
  connexions lancées au même instant depuis une IP peuvent dépasser un peu le
  plafond d'échecs, qui n'est compté qu'une fois le mot de passe vérifié ;
  `LIMITE_CONNEXION_IP_PAR_MINUTE` borne ce dépassement.

- **Observabilité** (`apps/api/src/observabilite/`) : `GET /api/v1/health`
  (public, `503` seulement si PostgreSQL est indisponible), `/health/live`,
  `GET /api/v1/supervision` (`ADMIN` : latence et erreurs HTTP, pool PostgreSQL,
  Redis, files, outbox), lu sur l'écran `/admin/supervision`, qui relance aussi
  les envois en échec (`POST /outbox/:id/relancer`). Chaque réponse porte `X-Request-Id`, repris dans les
  journaux. Mesures en mémoire, propres à chaque instance et perdues au
  redémarrage. L'état du pool vient de `previewFeatures = ["metrics"]`, une
  fonction expérimentale de Prisma : à revérifier à chaque montée de version.

## Notes opérationnelles

- **Token API Moodle** généré le 25/08/2026, expire le 24/09/2026 — à
  régénérer avant cette date si le client Moodle (`MoodleClientService`)
  doit être branché. Procédure complète :
  `services/moodle-service/SETUP.md` § 7.5.

## Règle de mise à jour

Quand un module métier est livré pour un rôle listé dans la première section,
**déplacer la ligne correspondante** vers la seconde section avec son état
réel — ne jamais laisser une ligne dans "en attente" une fois qu'une route
métier existe pour ce rôle, et ne jamais marquer un rôle "livré" tant que
seule l'authentification a été testée.
