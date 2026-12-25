# Plan d'implémentation du backend restant — ISSEG

> Établi le 22/12/2026 à partir de l'état de `main` (efc6a3e), de
> `docs/REGLES_IMPLEMENTATION.md`, des entretiens de recueil des besoins
> (groupes 1 à 6, août à octobre 2026), des spécifications fonctionnelles
> associées, du référentiel ANAQ et des notes d'information de la Scolarité.
>
> Il couvre **uniquement le backend** (`apps/api`, `apps/worker`). Les écrans
> sont planifiés à part, après la fusion du backend dont ils dépendent. Il
> reprend les codes de chantier du plan d'implémentation de décembre 2026
> (S-, N-, F-, C-, MB-) et ajoute un socle transverse (B-).

## 0. Principes

1. **Livrer une première version d'abord.** Aucun chantier n'attend une
   décision métier : quand une règle n'est pas confirmée, elle est retenue comme
   **hypothèse paramétrable** (configuration ou table de paramétrage), signalée
   dans le code et dans la PR, et listée au § 9. La décision viendra changer un
   paramètre, pas le code.
2. **Ordre de priorité** (REGLES § 1) : socle transverse → P1 (notes,
   scolarité, finance, courrier, maintenance) → P2 (qualité, recherche,
   éditions, laboratoires, centre d'innovation) → domaines sous condition.
3. **Une branche = un chantier**, jamais `apps/api` et `apps/web` ensemble ;
   `apps/api` et `apps/worker` sont séparés aussi quand c'est possible.
4. **Définition de « terminé »** pour chaque chantier :
   - `tsc`, `eslint` et toute la suite Jest au vert ;
   - mutations journalisées dans `AuditLog` dans la même transaction ;
     consultations sensibles journalisées (`recordConsultation`) ;
   - listes paginées, réponses limitées aux champs utiles, rôles au moindre
     privilège (ADMIN n'a pas de passe-droit implicite) ;
   - migration générée sans base (`prisma migrate diff`), applicable sans perte ;
   - aucun réessai automatique sur une validation de notes ou une opération
     financière ;
   - liste de contrôle REGLES § 9 cochée, `STATUT_MODULES.md` et REGLES § 10
     mis à jour.
5. **Déploiement sur la base Supabase** : `prisma migrate deploy` par le pooler
   en mode session (port 5432), schéma `isseg`, jamais `migrate dev` ni
   `migrate reset` sur cette base.

**Taille** (indicative, un développeur) : **S** ≈ 1 à 2 jours, **M** ≈ 3 à
5 jours, **L** ≈ 1 à 2 semaines.

## 1. État au 22/12/2026

| Domaine | Livré sur `main` | Reste à faire (ce plan) |
|---|---|---|
| Authentification, RBAC, audit | JWT + refresh rotatif, verrouillage, rôles et permissions, `AuditService` (mutations et consultations `READ`), secrets refusés en production | Rôles manquants, périmètre par département (B-01, B-03) |
| Référentiels | Départements, filières, classes, années universitaires ; étudiants avec INE | Personnel, sections académiques, locaux (B-02, B-03, B-08) |
| Scolarité | Workflow du dossier (5 états), création d'étudiant et de dossier, abandons et reprises, régularité (réponse minimale hors Scolarité) | Preuve de paiement Parcoursup, pièces, installation en section, import, documents officiels, congés, authentification, état civil (S-) |
| Notes | Saisie, historique, modèle du circuit (`LotNotes`, `DecisionLotNotes`) | Verrouillage, transitions, publication, réclamations, corrections, calcul, relevés (N-) |
| Notifications, messagerie | Notifications en application avec accusé, messagerie interne | Envoi e-mail, diffusion ciblée (B-05, B-07) |
| Bibliothèque, Support IT | Livrés | Règles de prêt en configuration (B-09) |
| Finance, courrier, maintenance | Rien (F-01 « frais encaissés par l'ISSEG » abandonné : les frais sont payés sur Parcoursup) | F-, C-, MB- |
| Worker | File `moodle-sync` (appel de test) | Relais d'outbox, e-mails, PDF (B-05, B-06) |

## 2. Socle transverse (à faire en premier)

| Code | Chantier | Contenu | Taille | Dépend de |
|---|---|---|---|---|
| **B-01** | Rôles et seed | Créer les rôles issus des entretiens : `CHEF_SECTION`, `SECRETAIRE_DEPARTEMENT`, `SECRETARIAT_CENTRAL`, `DAF`, `CONTROLEUR_FINANCIER`, `AGENT_COMPTABLE`, `RESPONSABLE_MARCHES`, `CHARGE_TRAVAUX`. Seed : délais de transaction et nombre de connexions configurables (le seed échoue aujourd'hui sur une base distante lente) ; référentiel des programmes habilités par l'ANAQ (8 licences, 6 masters) en données de référence optionnelles ; filières de test marquées comme telles | S | — |
| **B-02** | Référentiel du personnel | Routes de liste (paginée, recherche) et de création / modification de `Personnel` (statut fonctionnaire / vacataire, rattachement à un département). Débloque la désignation du directeur de département, les chefs de section, les patients « personnel » plus tard | M | B-01 |
| **B-03** | Sections académiques et périmètre | Modèle `SectionAcademique` (département → section → filière, statut opérationnelle ou non, chef de section) ; rattachement d'un compte à un département ou une section ; **filtre de périmètre** appliqué aux lectures de `CHEF_DEPARTEMENT` et `CHEF_SECTION` (aujourd'hui ils voient tout) | M | B-02 |
| **B-04** | Stockage de fichiers | `StorageService` avec deux pilotes configurables (disque local, Supabase Storage), contrôle du type et de la taille, empreinte SHA-256, accès par URL signée de courte durée, journal d'accès. Nécessaire pour les scans de courrier, les pièces d'inscription, les devis, les preuves SIAC | M | — |
| **B-05** | Relais d'outbox et e-mails (T-02) | Relais `OutboxEvent` → files BullMQ (PENDING → PROCESSING → DONE / FAILED, reprise idempotente via `ProcessedJob`) ; file `notifications-email` (SMTP configurable, délai d'expiration, 3 tentatives avec backoff) ; aucune file de réessai pour la finance | M | — |
| **B-06** | Numérotation et documents | Service de **numérotation contrôlée** (registre, année, séquence remise à zéro en janvier, sans doublon sous concurrence) partagé par le courrier et les documents officiels ; génération PDF par le worker à partir de modèles, avec numéro unique, empreinte et QR code de vérification ; archivage via B-04 | M | B-04, B-05 |
| **B-07** | Diffusion ciblée | Notifier un rôle, un département ou une section (et pas seulement une liste de comptes), avec accusé de prise de connaissance et tableau des accusés par diffusion (entretien Groupe 5B) | S | B-03 |
| **B-08** | Référentiel des locaux | `Local` (bâtiment, salle, type, capacité, en chantier ou non), partagé par la maintenance, les laboratoires, les salles de cours | S | — |
| **B-09** | Paramètres métier | Sortir du code les règles de prêt (durées, plafonds, renouvellements, aujourd'hui en dur dans `loan-rules.constants.ts`) et préparer la table de paramètres utilisée par les lots suivants (délais de circuit, seuils, durées de réclamation) | S | — |
| **B-10a** | Moodle : microservice | `services/moodle-service` : routes de synchronisation **idempotentes** (recherche par `idnumber` avant création) pour les comptes, les catégories (une par filière), les cours (un par cours-classe) et les inscriptions (étudiant, enseignant éditeur) ; délai d'expiration sur chaque appel au Web Service Moodle, aucun réessai à ce niveau ; authentification du worker par secret partagé ; tests | M | — |
| **B-10b** | Moodle : API | Événements d'outbox écrits dans la transaction métier : compte étudiant ou enseignant créé, cours validé et rattaché à une classe, inscription validée, enseignant affecté. Route `GET` du lien Moodle d'un cours-classe ; relance manuelle d'une synchronisation par `ADMIN`. Activation par configuration (`LMS_MOODLE_ACTIF`) ; aucune modification du schéma, la correspondance passant par les `idnumber` | M | B-10a |
| **B-10c** | Moodle : worker | La file `moodle-sync` traite les événements relayés : appel de `moodle-service` avec délai d'expiration, réessais avec backoff (écriture non critique), traitement idempotent ; état de la synchronisation visible sur l'événement | S | B-05, B-10a |

## 3. Scolarité et parcours étudiant (P1)

| Code | Chantier | Contenu | Taille | Dépend de |
|---|---|---|---|---|
| **S-01b** | Preuve de paiement Parcoursup | Remplace F-01. Sur le dossier : référence du reçu Parcoursup (unique), date, montant si connu, saisis par la Scolarité à la validation physique ; idempotence sur la référence ; correction par annulation motivée. **Régularité recalculée** : inscription active + preuve de paiement + ni abandon ni congé en cours (règle paramétrable) | M | — |
| **S-03** | Pièces requises | Liste paramétrable par type de dossier, initialisée avec les notes n° 24/016 (réinscription) et n° 24/017 (inscription en L1) ; pièces déposées via B-04 ; **contrôle de complétude** avant la transition `SOUMIS` | M | B-04 |
| **S-04** | Installation en section et écarts | Fiche d'installation établie par le chef de section à partir du dossier inscrit ; rapport d'**écart** inscrits / installés par section et par classe, avec notification (B-07) | M | B-03 |
| **S-02** | Import Parcoursup | Dépôt du fichier d'export, correspondance de colonnes **paramétrable**, contrôles, rapport de réconciliation (importés, rejetés, doublons), validation par la Scolarité, rejouable sans doublon (clé : INE) | L | S-01b, colonnes réelles de l'export |
| **S-05** | Documents officiels | Demandes d'attestation (niveau, inscription, réinscription, orientation, soutenance), certificat de scolarité, relevé (extrait ou bulletin) : conformité, paiement constaté, génération (B-06), journal de délivrance. Diplômes : élaborés par la Scolarité, signés par le chef de département puis le DG (deux étapes ordonnées) | L | B-06 |
| **S-06** | Congés académiques | Demande motivée (maladie, voyage, double inscription, accident) avec pièces, avis de la Scolarité, décision du DG, durée d'un an au plus | M | B-04 |
| **S-07** | Reprise après abandon | Circuit complet de la demande ; **rôle décideur paramétrable** (DG ou DGA Études, les entretiens se contredisent), DGA Études par défaut ; la décision n'est plus prise par la Scolarité | S | C-01 (circuit) |
| **S-08** | Authentification des diplômes | Demande, comparaison avec le diplôme délivré, résultat parmi authentique, faux, falsifié, dénaturé, journal | S | S-05 |
| **S-09** | État civil et bourses | Signalement d'une incohérence d'état civil (renvoi au service des examens) ; signalement déclaratif d'un problème de bourse | S | — |

## 4. Notes et résultats (P1)

| Code | Chantier | Contenu | Taille | Dépend de |
|---|---|---|---|---|
| **N-02** | Verrouillage | Plus aucune modification directe d'une note dont le lot a quitté `SAISIE_ENSEIGNANT` (correspondance épreuve → cours-classe, inscription → année, type d'épreuve → session) | S | — |
| **N-02b** | Présentation aux étudiants | Publication des notes du lot aux étudiants concernés, accusé ou absence de réaction tracés, **délai paramétrable** avant transmission à la section | M | B-07 |
| **N-03** | Transitions | Approuver, rejeter, renvoyer, avec motif obligatoire ; verrou optimiste (`version`), `DecisionLotNotes` et audit dans la même transaction, notification du niveau suivant. **Rôle par étape paramétrable**, par défaut : section et comité de programme → `CHEF_SECTION`, conseil de département → `CHEF_DEPARTEMENT`, commission pédagogique → `DGA_ETUDES`, Grand Conseil → `DIRECTEUR_GENERAL`. Hypothèse : un rejet revient à la saisie, un renvoi à l'étape précédente | L | N-02, B-01, B-03 |
| **N-04** | Publication | Publication par le Grand Conseil, mise à disposition des étudiants, preuve de communication, dépôt unique vers le département, la Scolarité et la DGA Études | M | N-03 |
| **N-05** | Réclamations | Ouverture à la publication, **durée paramétrable**, instruction par la section, décision, clôture | M | N-04 |
| **N-06** | Correction après publication | Demande motivée, approbation par le DG, version rectificative, historique | M | N-04 |
| **N-07** | Calcul | Moyennes pondérées par coefficients, mentions, crédits validés par année (objectif de sortie 129 crédits), dettes et rattrapages ; **pondération et arrondis paramétrables** (aucune valeur sourcée à ce jour) | L | N-04, B-09 |
| **N-08** | Relevés et bulletins | Génération PDF (B-06) à partir des résultats publiés | M | N-07, B-06 |

Vue de la commission pédagogique : statistiques par défaut, détail des notes selon habilitation (entretien Groupe 3).

## 5. Secrétariat Central (P1)

| Code | Chantier | Contenu | Taille | Dépend de |
|---|---|---|---|---|
| **C-01** | Registres | Trois registres (arrivée, départ, actes de la DG), numéro attribué par B-06, numéro d'origine conservé, rubriques, scan joint (B-04), aucune suppression (corrections par historique) | M | B-04, B-06 |
| **C-02** | Diffusion des actes | Notes de service, circulaires, ordres de mission : diffusion numérique aux services avec accusé de lecture (B-07), à la place de la transmission physique | S | C-01, B-07 |
| **C-03** | Projets d'actes | Rédaction à partir de modèles, versions, validation et signature par l'autorité, numérotation après signature | M | C-01 |
| **C-04** | Circuits paramétrables | Étapes ordonnées, responsable et délai par étape, relances ; premier circuit : demande de reprise de cours (débloque S-07) | M | C-01 |

## 6. Finance (P1)

| Code | Chantier | Contenu | Taille | Dépend de |
|---|---|---|---|---|
| **F-02** | Engagement de dépense | Dossier constitué par la DAF → contrôle financier (valider ou rejeter avec motif) → signature de la Direction → prise en charge par l'agence comptable ; **interdiction de valider son propre dossier** ; historique ; notifications | L | B-01, B-04, B-07 |
| **F-03** | Pièces par type de dépense | Référentiel paramétrable des types de dépense et des pièces exigées (à remplir avec le document de référence du contrôle financier) ; dossier incomplet bloqué avant transmission | M | F-02 |
| **F-04** | Liquidation et mandats | Bon de liquidation généré depuis l'engagement ; suivi des mandats par l'agence comptable (en préparation, prêt à payer, payé) | M | F-02 |
| **F-05** | Ordre de recettes | Saisie de l'ordre de recettes, signataires notifiés, suivi des subventions trimestrielles attendues et reçues | M | B-07 |
| **F-06** | Marchés publics | Planification → passation → exécution → contrôle → liquidation, délais internes paramétrables, alertes de dépassement | L | F-02, B-09 |
| **F-07** | Comptabilité matières | Registre des immobilisations et amortissements (P2 : poste non pourvu) | M | F-04 |

## 7. Maintenance des bâtiments (P1)

| Code | Chantier | Contenu | Taille | Dépend de |
|---|---|---|---|---|
| **MB-01** | Demandes de travaux | Signalement (tout personnel, ou l'accueil pour un appel) → constat → devis en lignes (B-04 pour les photos) → validation DAF ou suppléant, **seuil paramétrable** → exécution (ouvriers affectés) → rapport d'intervention obligatoire → facture et reçu → clôture ; registre par local (B-08) | L | B-01, B-04, B-08 |
| **MB-02** | Énergie | Relevés de carburant du groupe électrogène, alerte de seuil, journal des coupures | S | MB-01 |

S'inspirer des requêtes Support IT sans fusionner les deux modules.

## 8. Extensions (P2) et domaines sous condition

| Code | Domaine | Contenu minimal | Condition |
|---|---|---|---|
| **Q-01** | Assurance qualité (SIAC) | Standards ANAQ par programme, preuves attendues, statut atteint / non atteint / en remédiation déduit des preuves, échéance de remédiation de deux ans ; preuves **lues** dans les autres modules (plans de cours, emplois du temps, PV, listes) | Grille de standards à confirmer avec la SIAC |
| **R-01** | Masters et admissions | Fiche programme (vue publique / interne), candidature avec pièces par programme et acceptation tracée des frais non remboursables, sélection (oral + écrit, moyenne minimale, places), répertoire des sujets de mémoire sans doublon, jurys | — |
| **E-01** | Éditions universitaires | Dépôt, comité de lecture, ISBN **saisi** par le service à la validation, revue choisie, archivage avec code automatique ou manuel, dépôt signalé à la Bibliothèque | — |
| **L-01** | Laboratoires | Travaux pratiques, matériel consommé / disponible, rapport annuel | — |
| **P-01** | Centre d'innovation pédagogique | Programmes de certificats, inscriptions, résultats, certificats générés (B-06) ; cours sur Moodle (B-10) | — |
| **A-01** | Accueil, incidents de sécurité | Modules proposés par l'équipe projet, sans besoin exprimé | Validation par les services |
| **M-01** | Poste médical | Dossier patient, consultations, rapport trimestriel | **Bloqué** : étude de confidentialité préalable (REGLES § 6.6) |
| — | Hygiène | Aucun besoin exprimé | Ne pas développer sans demande |

## 9. Ordre de réalisation

```
Vague 1 (socle)        B-01 → B-02 → B-03 ; B-04 ; B-05 ; B-08 ; B-09 ; B-10a → B-10b, B-10c (après B-05)
Vague 2 (P1, rapide)   S-01b ; N-02 ; B-06 (après B-04, B-05) ; B-07 (après B-03)
Vague 3 (P1, cœur)     N-02b → N-03 → N-04 ; C-01 → C-02, C-04 ; S-03 ; S-04 ; F-02 → F-03 ; MB-01
Vague 4 (P1, suite)    N-05, N-06, N-07 → N-08 ; S-05, S-06, S-07, S-08, S-09 ; C-03 ; F-04, F-05, F-06 ; MB-02 ; S-02
Vague 5 (P2)           Q-01, R-01, E-01, L-01, P-01 ; F-07
```

**Périmètre recommandé pour la première version** : vagues 1 à 3, soit le
socle, le circuit des notes jusqu'à la publication, les registres du courrier,
les pièces et l'installation en section, l'engagement de dépense et la
maintenance. Les chantiers d'une même vague sans dépendance entre eux peuvent
être menés en parallèle, chacun sur sa branche ; deux chantiers qui modifient
le schéma Prisma se fusionnent l'un après l'autre (régénérer la migration du
second sur le `main` à jour).

## 10. Hypothèses retenues et décisions à confirmer après la première version

| Sujet | Hypothèse retenue (paramétrable) | À confirmer avec |
|---|---|---|
| Rôles par étape du circuit des notes, portée d'un rejet et d'un renvoi | Voir N-03 | DGA Études, chefs de département (D-02) |
| Pondération CC / TP / examen, arrondis, mentions | Aucune valeur par défaut imposée ; saisie par programme | DGA Études (D-03) |
| Durée de la période de réclamation | 7 jours | DGA Études, Scolarité (D-04) |
| Colonnes de l'export Parcoursup | Correspondance paramétrable, S-02 en vague 4 | Scolarité (D-05) |
| Pièces d'inscription 2026-2027 | Notes n° 24/016 et 24/017 | Scolarité (D-06) |
| Modèles et format des numéros des documents officiels | Modèle générique, numéro `REGISTRE/AAAA/NNNNN` | Scolarité, Direction générale (D-07) |
| Pièces par type de dépense, seuils | Référentiel vide à remplir, aucun seuil | DAF, contrôle financier (D-08) |
| Liquidation et mandats (F-04) | La DAF établit la liquidation (`LIQUIDATION_ROLES_CREATION`), l'agence comptable suit le mandat (`LIQUIDATION_ROLES_MANDAT`), lecture DAF, contrôle financier, ADMIN ; liquidations partielles plafonnées au montant engagé ; registre `LIQUIDATIONS` créé par l'ADMIN ; pas de PDF du bon en V1 | DAF, agence comptable |
| Marchés publics (F-06) | Gestion par `RESPONSABLE_MARCHES` (`MARCHES_ROLES_GESTION`), lecture DAF, contrôle financier, Direction générale, ADMIN ; délais internes par étape 30 / 60 / 15 / 90 / 15 jours (`MARCHES_DELAI_JOURS_<ETAPE>`) ; types de marché et modes de passation en saisie libre tant que `MARCHES_TYPES` / `MARCHES_MODES_PASSATION` sont vides ; aucun seuil réglementaire ; alertes déclenchées à la main, une par marché tous les 2 jours au plus | Responsable des marchés, DAF |
| Format du numéro de courrier | `ARR/AAAA/NNNNN`, `DEP/…` ou `ACT/…`, remise à zéro en janvier | Secrétariat Central (D-09) |
| Décideur de la reprise après abandon | DGA Études | Direction générale |
| Ce qui rend un étudiant « régulier » | Inscription active + preuve de paiement Parcoursup + ni abandon ni congé | Scolarité |
| Plateforme de cours | **Moodle (décidé le 22/12/2026)**. Hypothèses : comptes Moodle créés par la plateforme (authentification manuelle, mot de passe envoyé par Moodle), un cours Moodle par cours-classe, une catégorie par filière ; les notes restent dans la plateforme (circuit à 5 étapes), aucune remontée des notes de Moodle dans la première version | CIP, DGA Études |
| Instance Moodle de production | Hébergement, base et nouveau jeton du Web Service (l'ancien a expiré le 24/09/2026) à fournir avant la mise en service | ISSEG, équipe projet |
| Signalements d'état civil et de bourse (S-09) | Instruits par la Scolarité ; transmission en texte libre (service des examens par défaut pour l'état civil, aucun défaut pour une bourse) ; six champs d'état civil ; 5 signalements en cours au plus par étudiant ; aucune correction automatique de l'état civil | Scolarité |
| Documents officiels et diplômes (S-05) | Demandes instruites par la Scolarité ; tous les types payants (reçu constaté, aucun montant fixé) ; régularité exigée pour le certificat et le relevé ; 10 demandes en cours au plus par étudiant ; registres `ATTESTATIONS`, `CERTIFICATS_SCOLARITE`, `DIPLOMES` ; seconde signature du diplôme par le DG (rôle configurable) ; extrait semestriel et bulletin non produits | Scolarité, Direction générale (D-07) |
| Authentification des diplômes (S-08) | Instruite par la Scolarité, lue par le DG ; la plateforme signale les écarts, l'agent conclut ; diplôme annulé classé sans suite ; aucune lettre de réponse produite | Scolarité (définitions de « falsifié » et « dénaturé »), Direction générale |
| Seuil de validation des devis de maintenance | Tous les devis validés par la DAF | DAF |
| Ordre de recettes et subventions (F-05) | Saisie et émission par la DAF, signataires notifiés : DG et agent comptable, recouvrement constaté par l'agent comptable ; une subvention attendue par exercice et trimestre, échéance au dernier jour du trimestre ; alertes de retard déclenchées par une route (pas de planificateur) | DAF, agence comptable (D-08, fichier de l'ordre de recettes) |
| Hébergement de production | Supabase (Francfort) pour la première version | ISSEG / MESRSI (D-01) |

## 11. Risques

| Risque | Effet | Parade |
|---|---|---|
| Latence et coupures réseau vers l'hébergement | Lenteur (3 à 5 s par connexion constatées), échecs | Délais d'expiration explicites, pool de connexions limité, opérations idempotentes, files asynchrones (B-05) |
| Hypothèses contredites après la première version | Reprise de règles | Tout passe par paramètres (B-09) ; aucune règle métier non sourcée en dur |
| Plusieurs chantiers touchant le schéma en parallèle | Conflits de migration | Fusion séquentielle, migration régénérée sur `main` à jour |
| Rôles créés sans titulaires désignés | Circuits bloqués en pilote | Désigner les comptes relais avant chaque ouverture (un département pilote pour les notes) |
| Données personnelles et médicales | Fuite, non-conformité | Réponses minimales, consultations journalisées, schéma non exposé, M-01 bloqué jusqu'à l'étude |
