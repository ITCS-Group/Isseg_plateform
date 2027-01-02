# Règles d'implémentation issues du Diagnostic institutionnel

**Source de référence** : *Diagnostic institutionnel — Rapport d'analyse des
pratiques actuelles, des structures et des processus des services de l'ISSEG*,
version 1.0 du 14/12/2026, réf. 014/MESRSI/CAB/OPMP-PPP/2024 (consortium ITCS
Group – Palabres Consulting – YEMEC International). Statut du document : « Pour
validation ».

Ce fichier traduit les constats du diagnostic en **règles opposables à tout
chantier** sur ce dépôt (backend, frontend, worker, services, infra). Les
références « § x.y » renvoient aux sections du diagnostic.

**Portée** : en cas de conflit entre ce fichier et une décision ponctuelle d'un
fichier `.claude/agent-*.md`, ce fichier prévaut. Il ne prévaut pas sur
`agent-responsive-design.md` pour les points purement responsive. Il ne crée
aucun périmètre contractuel nouveau : un besoin cité par le diagnostic n'est pas
automatiquement inclus au périmètre (§ 0.5) — il doit être arbitré avant d'être
développé.

---

## 0. Confidentialité du diagnostic

- Le PDF du diagnostic est **confidentiel** (diffusion à un tiers soumise à
  autorisation). Le dépôt GitHub étant **public**, le PDF est conservé
  localement dans `docs/` et **exclu de git** (`docs/*.pdf` dans `.gitignore`).
  Ne jamais le committer, ni le joindre à une PR, une issue ou un ticket public.
- Ne pas recopier dans le dépôt (code, commentaires, fixtures, seed, captures)
  les éléments nominatifs ou sensibles du diagnostic. Ce fichier n'en reprend que
  les règles techniques et métier.

---

## 1. Ordre de priorité des chantiers (§ 9)

Tout nouveau chantier doit être rattaché explicitement à un niveau de priorité.
On n'ouvre pas un chantier P2 tant qu'un chantier P0 ou P1 du même domaine est
bloqué faute de travail, sauf arbitrage explicite consigné dans la PR.

| Priorité | Axe | Traduction dans le dépôt |
|---|---|---|
| **P0** | Infrastructure, hébergement, sauvegardes | Déploiement indépendant de l'hébergeur, sauvegardes et restauration documentées, sécurité minimale (voir § 4 et § 5) |
| **P0** | Référentiels communs et gouvernance des données | Une source de vérité par objet maître (voir § 3) |
| **P0** | Processus critiques validés | Pas d'automatisation d'un processus non validé par son propriétaire métier (voir § 2) |
| **P1** | Notes / scolarité / parcours étudiant | Circuit complet de validation des notes, réclamations, documents académiques |
| **P1** | Finance / courrier / notifications | Chaîne de dépense, registre électronique du courrier, notifications transverses |
| **P1** | Utilisateurs / droits / audit | RBAC, journal d'audit, politiques d'accès (déjà en place, à maintenir) |
| **P1** | Support IT / maintenance | Tickets, statuts, indicateurs (livrés côté API ; voir § 10) |
| **P2** | Bibliothèque, éditions, qualité, recherche, laboratoires | Extensions à prioriser selon le rapport valeur / effort |
| **P2** | Poste médical | **Interdit de développer** sans étude dédiée de confidentialité et de périmètre (voir § 6.6) |

---

## 2. Règles de conception des processus

1. **Ne pas automatiser une règle non validée** (§ 10, § 11). Une PR qui modélise
   un workflow métier cite sa source : compte rendu d'entretien, règlement ou
   modèle officiel validé. Si la règle n'est pas encore confirmée, la valeur va
   en **configuration** (`configuration.ts` ou base), pas en dur, et le point
   ouvert est ajouté à `STATUT_MODULES.md`.
2. **Préserver les points de contrôle existants** (§ 5.1). Sont obligatoires
   dans la cible :
   - séparation des rôles et niveaux de validation pour les notes et les
     opérations financières ;
   - période de réclamation avant la clôture des résultats académiques ;
   - contrôle de complétude des pièces financières et administratives ;
   - validation réglementaire des programmes et des éléments d'assurance qualité ;
   - confidentialité renforcée des données médicales ;
   - historique des décisions, versions et modifications.
3. **Reprendre les modèles existants** (§ 4.3) : rapports de notes, formulaires,
   pièces types. Ils deviennent des formulaires structurés au lieu d'être
   réinventés.
4. **Un rejet est toujours motivé** : toute transition vers un état de rejet ou
   de révision exige un motif non vide, stocké et audité.
5. **Ne pas dupliquer une application existante** (§ 8.2, § 8.3). Avant de
   développer une fonctionnalité recoupant l'application mobile de scolarité
   existante ou un outil ministériel (Parcoursup, plateforme ANAQ), vérifier dans
   `STATUT_MODULES.md` que l'audit de cet outil a été fait et arbitré.

---

## 3. Données et référentiels

1. **Un objet maître = un service propriétaire = une source de vérité** (§ 2.3,
   § 6.2). Pour chaque modèle Prisma « maître » (Étudiant, Personnel, Programme
   / Filière / Classe, Département, Document officiel), le commentaire de tête
   du modèle indique : service propriétaire, qui peut créer, qui peut modifier.
2. **Unicité et identifiants** : contraintes `@unique` sur les identifiants
   métiers (matricule ISSEG, INE quand présent, numéro de courrier, numéro de
   document officiel). Pas de second identifiant concurrent pour un même objet.
3. **Pas de reprise de données sans règles** (§ 6.2) : aucun script d'import ou
   de migration de données réelles sans règles de qualité écrites, propriétaire
   identifié et rapport de réconciliation (lignes importées, rejetées, doublons).
   Les imports sont idempotents et rejouables.
4. **Parcoursup** (§ 3.3, § 4.4.1) : plateforme **gérée par le ministère**, dont
   les exports sont jugés incomplets. Aucune intégration par API n'est supposée.
   L'import se fait **par fichier d'export**, avec validation par la Scolarité
   avant création du dossier. La correspondance INE ↔ matricule est vérifiée,
   jamais déduite.
5. **Historisation** : toute modification d'une donnée académique ou financière
   validée conserve l'ancienne valeur (table d'historique ou entrée `AuditLog`
   portant l'avant et l'après).
6. **Pas de numérisation massive en V1** (§ 8.2) : les modules d'archives
   prévoient un traitement par lots priorisés, pas un chargement global.

---

## 4. Contraintes techniques et réseau (§ 3.4, § 6.3, § 8.1)

Elles complètent la section « Contraintes réseau » de `.claude/CLAUDE.md`, qui
reste applicable.

1. **Hébergement non tranché** (local, cloud ou hybride, § 10) : aucun code ne
   dépend d'un fournisseur précis. Toute configuration passe par variables
   d'environnement. Docker reste la référence de déploiement.
2. **Coupures d'électricité et de réseau** : une opération qui modifie des
   données est atomique (transaction Prisma) ou rejouable sans doublon (clé
   d'idempotence). Une coupure en cours de requête ne doit jamais laisser un
   workflow dans un état intermédiaire incohérent.
3. **Faible bande passante et parc limité** : pages légères, pagination
   systématique, pas de média lourd chargé par défaut, aucune ressource sur CDN
   tiers obligatoire. Les écrans restent utilisables sur des postes anciens et
   sur mobile.
4. **Sauvegardes** : tout nouveau stockage persistant (base, fichiers, documents
   numérisés) est couvert par la procédure de sauvegarde et de restauration
   documentée dans `.claude/agent-devops.md`. Un stockage sans sauvegarde
   documentée ne passe pas en revue.
5. **Logiciels et dépendances** : uniquement des dépendances maintenues et sous
   licence compatible. Pas de dépendance abandonnée ajoutée au monorepo.

---

## 5. Sécurité et traçabilité (§ 3.5, § 7)

1. **Security by design** : tout endpoint est protégé par le JWT et le RBAC par
   défaut. `@Public()` est réservé à l'authentification et aux endpoints de
   santé, et sa justification figure dans la PR.
2. **Moindre privilège** : un rôle n'obtient que les permissions de son service.
   Aucun rôle « fourre-tout » n'est créé pour simplifier un écran.
3. **Journal d'audit** : toute mutation métier (création, modification,
   validation, rejet, suppression logique) écrit une entrée `AuditLog` avec
   l'auteur, l'horodatage, l'action et l'objet concerné. Les consultations de
   données sensibles (notes non publiées, données financières, futur dossier
   médical) sont aussi journalisées.
4. **Aucun secret par défaut en production** : l'application refuse de démarrer
   en production si un secret (JWT, base, SMTP…) est absent ou garde sa valeur
   d'exemple.
5. **Canaux informels** : la plateforme remplace WhatsApp et le téléphone pour
   les échanges métier (§ 3.6). Aucune fonctionnalité n'envoie de données
   personnelles vers une messagerie tierce non institutionnelle.

---

## 6. Règles par domaine

### 6.1 Notes et résultats — P1 (§ 4.3, § 5)
- Le circuit respecte **tous** les niveaux existants : saisie enseignant →
  section → comité de programme → conseil de département → commission
  pédagogique (DGA Études) → Grand Conseil (publication). Aucun niveau ne peut
  être sauté ni fusionné sans décision écrite de l'ISSEG.
- **Présentation des notes aux étudiants** (entretien Groupe 3, chefs de
  département, 05/08/2026, unanime) : après la saisie et avant l'étape
  section, l'enseignant présente les notes aux étudiants. Leur validation, ou
  l'absence de réaction dans un délai configurable, est tracée. Le chef de
  section ne modifie aucune note avant cette présentation. La commission
  pédagogique est présidée par la DGA Études et réunit les chefs de
  département.
- **Rôles du circuit** : `CHEF_SECTION` et `SECRETAIRE_DEPARTEMENT`, nécessaires
  selon le même entretien, existent (B-01). Les rôles de chaque étape restent à
  confirmer (décision D-02, `STATUT_MODULES.md`).
- Chaque passage d'étape est une approbation explicite, avec horodatage et
  identité de l'approbateur, et une entrée dans le journal d'audit.
- Après publication, une **période de réclamation bornée** (durée
  configurable) est ouverte. Les réclamations, décisions et corrections sont
  historisées. Les résultats ne sont clôturés qu'à la fin de cette période.
- La publication enregistre une **preuve de communication à l'étudiant** (date
  de mise à disposition et, si possible, de consultation).
- Une note validée à une étape n'est modifiable que par un workflow de
  correction formel, jamais par une mise à jour directe.
- **État au 18/12/2026** : saisie et lecture des notes livrées ; circuit de
  validation multi-étapes, période de réclamation et preuve de communication
  **non implémentés**.
- **19/12/2026 (N-01)** : modèle du circuit posé (`LotNotes`,
  `DecisionLotNotes`, étapes `EtapeCircuitNotes`), création et lecture des
  lots ; transitions (N-03) et verrouillage des notes (N-02) en attente de la
  décision D-02 (étapes et rôles par étape).
- **25/12/2026** : toute valeur de note est comprise entre 0 et 20 (saisie,
  modification, correction après publication) et ne concerne qu'un étudiant
  inscrit dans la classe du cours. Aucun rôle n'est dispensé.
- **23/12/2026 (N-02)** : notes verrouillées dès que leur lot quitte
  `SAISIE_ENSEIGNANT` (création, modification et suppression refusées, `409`,
  aucun rôle dispensé) ; contrôle sous verrou partagé du lot dans la
  transaction de la note.
- **23/12/2026 (N-03)** : transitions du circuit (approuver, rejeter avec
  retour à la saisie, renvoyer à l'étape précédente ; motif obligatoire pour
  un rejet ou un renvoi), verrou optimiste, historique, audit et notification
  du niveau suivant dans la même transaction ; séparation des rôles (le
  titulaire ne valide pas ses propres notes au-delà de la saisie). Rôles par
  étape en configuration, en attendant D-02. Publication (approbation du Grand
  Conseil) réservée à N-04.
- **23/12/2026 (N-04)** : publication par l'approbation du Grand Conseil
  (`PUBLIE`, date de publication), preuve de communication par étudiant (date
  de mise à disposition, puis de première consultation sur `GET /resultats`),
  notification des étudiants et dépôt unique consultable par le département,
  la Scolarité et la DGA Études (`GET /lots-notes/:id/depot`, liste :
  `GET /lots-notes/depots`), dans la même transaction ; consultations
  journalisées. Réclamations (N-05) et correction après publication (N-06)
  restent à faire.
- **23/12/2026 (N-02b)** : présentation des notes aux étudiants insérée entre
  la saisie et la section (étape `PRESENTATION_ETUDIANTS`). La soumission du
  titulaire ouvre la présentation et notifie les étudiants ; chacun consulte
  ses notes et les valide ou les conteste (motif obligatoire), une fois, avant
  l'échéance ; le titulaire répond par écrit à chaque contestation ou renvoie
  le lot en saisie pour corriger. La transmission à la section est refusée
  tant qu'une contestation n'est pas traitée, et avant l'échéance si un
  étudiant n'a pas répondu ; à la transmission, l'absence de réaction est
  tracée par étudiant (`SANS_REACTION`, datée). Le chef de section n'intervient
  qu'après la transmission. Délai de réaction en configuration
  (`CIRCUIT_NOTES_DELAI_PRESENTATION_JOURS`, 7 jours par défaut, hypothèse à
  confirmer) ; réponses, traitements et consultations journalisés.
- **24/12/2026 (N-05)** : réclamations après publication. L'étudiant dépose,
  sur un lot qui lui a été communiqué, une réclamation motivée (une note visée
  facultative) pendant une période bornée après `publieLe` (15 jours par
  défaut, hypothèse paramétrable `NOTES_RECLAMATION_DUREE_JOURS`) ; la section
  du lot (rôles de l'étape Section du circuit, jamais le titulaire du cours)
  la déclare fondée ou non fondée, motif obligatoire, sous verrou optimiste.
  Historique, audit et notification dans la même transaction ; lectures
  journalisées ; `ADMIN` exclu. Clôture du lot calculée : période écoulée et
  aucune réclamation en attente ni fondée. Une réclamation fondée ne modifie
  aucune note : la correction formelle (N-06) reste à faire et devra la solder.
- **24/12/2026 (N-06)** : correction formelle des notes d'un lot publié, seul
  chemin qui les modifie : demande motivée (réclamation fondée du lot citée,
  facultative), approbation ou refus motivé par un compte habilité autre que
  le demandeur et le titulaire du cours (par défaut `DIRECTEUR_GENERAL`, rôles
  en configuration), verrou optimiste. À l'approbation, dans la même
  transaction : version rectificative numérotée du lot, notes modifiées
  seulement si elles n'ont pas changé depuis la demande (sinon demande
  obsolète, aucun réessai), historique des valeurs, preuve de communication
  renouvelée, audit et notifications (demandeur, étudiants, dépôt), et
  réclamation citée soldée (`FONDEE` → `CORRIGEE`), ce qui lève son blocage
  de la clôture (N-05). Historique des corrections consultable dans le
  périmètre du dépôt.
- **24/12/2026 (N-07)** : calcul des résultats annuels (moyennes pondérées,
  mention, crédits validés, dettes, rattrapage, progression vers 129 crédits)
  à partir des seuls lots publiés. Conformément à D-03, **aucune valeur par
  défaut** : pondérations, arrondi, seuil, règle de rattrapage et mentions
  sont saisis par la DGA Études par filière et par année ; coefficients et
  crédits par cours. Sans paramètres, pas de calcul (`409`). Hypothèses de
  première version listées dans `STATUT_MODULES.md`.
- **24/12/2026 (N-08a)** : relevés de notes annuels, documents numérotés du
  socle B-06 (registre `RELEVE_NOTES`, modèle `RELEVE_NOTES_V1`, PDF par le
  worker : N-08b) dont les données sont les résultats N-07 figés à la
  demande. Délivrés par la Scolarité, ou demandés par l'étudiant pour
  lui-même, seulement si les résultats de l'année sont complets et clôturés
  pour l'étudiant (période de réclamation terminée, aucune réclamation ni
  correction en suspens, aucun rattrapage en cours) et si l'étudiant est
  régulier. Des résultats identiques désignent le même relevé ; après une
  correction, le nouveau relevé indique celui qu'il remplace. Hypothèses
  listées dans `STATUT_MODULES.md`.

### 6.2 Scolarité et parcours étudiant — P1 (§ 4.4.1)
- La Scolarité est le **pivot du référentiel étudiant** : statut d'inscription,
  rattachement pédagogique (classe ou niveau), historique académique et
  documents produits.
- **Frais d'inscription et de réinscription** : payés exclusivement sur
  parcoursupguinee.org (notes d'information de la Scolarité n° 24/016 et
  n° 24/017 du 12/10/2024 ; entretien Groupe 4, Scolarité, 05/08/2026).
  L'ISSEG n'encaisse rien : la Scolarité vérifie le reçu Parcoursup lors de la
  validation physique. Aucun paiement d'inscription n'est à développer.
- **24/12/2026 (S-01b)** : le reçu est constaté sur le dossier d'inscription
  (référence unique, date, montant s'il figure), jamais modifié ni supprimé :
  une erreur se corrige par annulation motivée. Le passage à `INSCRIT` exige
  une preuve en vigueur. Régularité recalculée : inscription active + preuve
  de paiement de l'année + aucun abandon sans reprise accordée ; les frais de
  scolarité ne sont plus lus. Hypothèses débrayables listées dans
  `STATUT_MODULES.md`.
- **24/12/2026** : la validation d'un dossier (`INSCRIT`) crée l'`Inscription`
  de l'année dans la classe du dossier, dans la même transaction ; une
  inscription préexistante dans une autre classe bloque la validation (`409`)
  au lieu d'être écrasée. Migration de rattrapage pour les dossiers déjà
  inscrits.
- **Pièces requises (base du chantier S-03)**, à confirmer pour 2026-2027 et à
  garder paramétrables :
  - inscription en L1 (note n° 24/017) : reçu ou attestation Parcoursup, copie
    légalisée de l'extrait d'acte de naissance, copie légalisée du diplôme et
    de l'attestation de réussite au baccalauréat, quatre photos d'identité
    prises à l'ISSEG, une enveloppe A4 ;
  - réinscription en L2, L3, L4 (note n° 24/016) : badge de l'année en cours,
    deux photos d'identité, reçu Parcoursup.
- **24/12/2026 (S-03)** : ces listes initialisent le référentiel paramétrable
  `PieceRequise` (seed, création seulement), par type de dossier et
  éventuellement par filière. La Scolarité constate chaque pièce sur le
  dossier (scan déposé par le stockage B-04 pour les documents), la retire
  avec un motif sans jamais la supprimer ; les transitions vers `SOUMIS` et
  `INSCRIT` exigent toutes les pièces obligatoires applicables (règle
  débrayable). Hypothèses listées dans `STATUT_MODULES.md`.
- **24/12/2026 (S-09)** : signalements d'état civil et de bourse, déposés par
  l'étudiant pour lui-même ou par la Scolarité, instruits par la Scolarité :
  transmission tracée (service des examens par défaut pour l'état civil, sans
  rôle dans la plateforme), clôture motivée. Purement déclaratif : aucune
  correction automatique de l'état civil, aucun calcul ni paiement de bourse.
  Hypothèses listées dans `STATUT_MODULES.md`.
- L'écart entre inscription validée et présence réelle en section est un cas
  métier prévu (statut ou rapprochement), pas une anomalie silencieuse. Pour
  le chantier S-04 : la **fiche d'installation** et l'écart d'effectifs sont
  établis par le **chef de section** (entretien Groupe 3, 05/08/2026).
- **24/12/2026 (S-04)** : fiche d'installation par le chef de section dans
  ses sections (inscription active de l'année active), annulation motivée,
  écart inscrits / installés par classe calculé à la demande, liste nominative
  des non-installés et alerte manuelle à la Scolarité par diffusion ciblée
  avec accusé (B-07). Rôles en configuration ; hypothèses dans
  `STATUT_MODULES.md`.
- **25/12/2026 (S-05)** : demandes d'attestation, de certificat de scolarité
  et de relevé en extrait annuel, déposées par l'étudiant ou la Scolarité :
  conformité, paiement constaté pour les types payants (reçu, aucun montant
  fixé), génération par le socle B-06 (relevé par N-08), délivrance tracée ;
  rejet motivé avant la génération. Diplômes élaborés par la Scolarité,
  signés par le chef du département de la filière puis par le DG (ordre
  imposé, deux personnes), numérotés à la signature du DG, délivrés par la
  Scolarité. Modèles PDF du worker à livrer ; hypothèses listées dans
  `STATUT_MODULES.md`.
- Les documents académiques (attestations, relevés, diplômes) portent un numéro
  unique, une trace de délivrance auditée et une copie archivée.
- **Socle livré (B-06a, 24/12/2026)** : `apps/api/src/documents/`. Un module
  métier demande un document par `DocumentsService.demander(tx, …)` dans sa
  propre transaction : numéro attribué sans doublon ni trou
  (`NumerotationService`, compteur par registre et année civile), document
  `DEMANDE` et événement d'outbox `DocumentGenerationDemandee` écrits
  ensemble ; le worker produit le PDF (QR code de vérification), l'API
  l'archive (B-04) avec son empreinte SHA-256 et passe le document en
  `GENERE`. Vérification publique par jeton
  (`GET /documents/verification/:jeton`, sans donnée personnelle). Format
  du numéro `<préfixe>-<année>-<séquence>` : **hypothèse V1 paramétrable**
  par registre, à confirmer (§ 7). Premier type de document réel : les
  relevés de notes (N-08) ; attestations, certificats et diplômes depuis S-05 ; signature
  numérique non traitée.
  Générateur (B-06b, `apps/worker/src/documents-pdf/`) : modèles versionnés
  (`DEMONSTRATION_V1`, `RELEVE_NOTES_V1` depuis N-08b), rendu PDFKit
  déterministe, tout échec définitif signalé à l'API (`ECHEC`, relançable),
  jamais silencieux.

### 6.3 Finance et marchés — P1 (§ 4.1)
- Chaîne de dépense : la **DAF** constitue le dossier → le **Contrôle
  Financier** vérifie et valide ou rejette → la **Direction** signe →
  l'**Agence Comptable** prépare le paiement → **Trésor / banque**. Chaque
  acteur a un rôle RBAC distinct : aucun utilisateur ne peut à la fois
  constituer et valider un même dossier.
- **Liste des pièces requises par type de dépense**, paramétrable. Un dossier
  incomplet ne peut pas avancer d'étape.
- Statut du dossier visible en temps réel par les acteurs de la chaîne, avec
  relances et rejet motivé.
- Les opérations de paiement ne sont **jamais rejouées automatiquement** (pas
  de retry).
- Passation des marchés : cycle planification → passation → exécution →
  contrôle → liquidation, avec alertes d'échéance.
- **État au 24/12/2026 (F-02)** : engagement de dépense livré
  (`apps/api/src/finance/engagements`) — constitution par la DAF, visa ou rejet
  motivé du Contrôle Financier, signature de la Direction, prise en charge par
  l'Agence Comptable ; rôles configurables, séparation des rôles (le
  constituant ne décide pas, un compte ne décide qu'à une étape), numéro
  contrôlé à la première transmission, pièces justificatives (B-04),
  historique et notifications. Pièces par type de dépense (F-03) : référentiel
  des types et des pièces exigées tenu par la DAF et le Contrôle Financier
  (`/types-depense`, vide tant que le document de référence du Contrôle
  Financier n'est pas reçu), transmission refusée tant qu'une pièce
  obligatoire du type manque. Pas encore de relances, de paiement ni de
  marchés.

### 6.4 Secrétariat Central — courrier et actes — P1 (§ 4.2)
- Registre électronique des arrivées et départs, avec **numérotation contrôlée
  générée par le système** (séquence unique, jamais saisie à la main), statut,
  destinataires, **preuve de transmission** et archivage.
- **État au 24/12/2026 (C-01)** : registres livrés (`apps/api/src/courrier`) —
  arrivée, départ, actes de la DG, numéro attribué par la numérotation
  contrôlée (B-06a, une séquence par registre remise à 1 en janvier), numéro
  d'origine conservé, rubriques en configuration, scans joints (B-04),
  corrections historisées et annulation motivée, sans suppression.
- **24/12/2026 (C-02)** : diffusion numérique des actes de la DG avec accusé
  de prise de connaissance (diffusions ciblées B-07), suivi des accusés par
  acte, actes reçus et scans lisibles par leurs destinataires. Restent : statut
  de traitement du courrier arrivé et preuve de sa transmission aux services
  (C-04). Hypothèses dans `STATUT_MODULES.md`.
- **24/12/2026 (C-04)** : moteur de circuits paramétrables livré
  (`apps/api/src/circuits`) : étapes ordonnées avec rôles responsables, délai
  et nature (avis, décision, traitement), décisions tracées par étape,
  séparation des rôles (le lanceur ne décide pas de sa propre demande),
  relances des étapes en retard. Premier circuit : demande de reprise de
  cours (entretien Groupe 2), décideur paramétrable, DGA Études par défaut ;
  le branchement sur le dossier d'abandon revient à S-07. Aucun circuit du
  courrier arrivé n'est encore défini. Hypothèses dans `STATUT_MODULES.md`.
- **25/12/2026 (S-07)** : la demande de reprise après abandon lance le circuit
  `REPRISE_COURS` ; l'accord ou le refus est l'issue du circuit, appliquée à
  l'abandon dans la transaction qui clôt l'instance (inscription réactivée
  sur accord). La décision directe par la Scolarité est supprimée. L'étudiant
  peut déposer sa demande lui-même (paramétrable). Hypothèses dans
  `STATUT_MODULES.md`.
- **25/12/2026 (C-03)** : projets d'actes livrés
  (`apps/api/src/courrier/projets-actes`) : rédaction par le service à partir
  de modèles, révisions conservées avec empreinte SHA-256, soumission,
  signature ou renvoi motivé par l'autorité (rôles configurables) ; le numéro
  de l'acte n'est attribué qu'à la signature, au registre des actes, dans la
  même transaction. Un rédacteur ne signe pas son propre projet. Pas de
  signature électronique en première version. Hypothèses dans
  `STATUT_MODULES.md`.

### 6.5 Notifications et messagerie — P1 (§ 3.6)
- **Un seul mécanisme transverse** de notifications, d'accusés de prise de
  connaissance et de suivi des actions, réutilisé par tous les modules. Pas de
  système de notification propre à un service.
- Les envois (e-mail, SMS) passent par la file BullMQ du worker, avec retry
  limité et délai d'expiration explicite.
- **État au 24/12/2026** : messagerie interne livrée (`apps/api/src/messagerie`) ;
  notifications transverses en application, avec accusé, livrées
  (`apps/api/src/notifications`) ; aucun envoi e-mail ou SMS (B-05).
- **24/12/2026 (B-07)** : diffusion ciblée à un rôle, un département ou une
  section (`apps/api/src/notifications/diffusions`), par le même mécanisme
  (une notification par destinataire rattachée à la diffusion), avec tableau
  des accusés par diffusion. Rôles émetteurs et plafond de destinataires en
  configuration ; les rôles à périmètre (B-03) ne diffusent qu'à leur
  département ou leur section. Hypothèses détaillées dans `STATUT_MODULES.md`.
- **02/01/2027** : copie par e-mail des notifications de certaines catégories
  (`apps/api/src/notifications/copies-email`), aucune par défaut : aucune source
  ne dit lesquelles, à décider par l'ISSEG (`NOTIFICATIONS_EMAIL_CATEGORIES`).
  L'e-mail ne contient que le titre et un lien vers le portail.

### 6.6 Poste médical — P2 sous condition (§ 4.7.3, § 8.3)
- **Aucun développement** avant une étude dédiée de confidentialité validée
  (règles d'accès, de conservation et de cloisonnement).
- Une fois l'étude validée : module cloisonné, accès limité au personnel
  médical autorisé (même `ADMIN` et `SUPER_ADMIN` n'y ont pas accès par
  défaut), consultations journalisées, données hors des exports et statistiques
  nominatives.

### 6.7 Assurance qualité (SIAC) — P2 (§ 4.6.1)
- Logique de **dépôt natif des preuves** par les services producteurs dans un
  répertoire partagé, réutilisé par la SIAC, au lieu d'une recherche puis d'une
  numérisation a posteriori.
- L'intégration avec la plateforme ANAQ est à étudier ; ne pas la supposer.

### 6.8 Bibliothèque, recherche, laboratoires, éditions — P2 (§ 4.4.2, § 4.6)
- **Intégration légère** : consultation, suivi, indicateurs. Pas d'architecture
  dédiée qui alourdirait le socle commun.
- Recherche et masters : traçabilité du cycle de vie des mémoires (sujet,
  encadrant, jury, validations) et prévention des doublons de sujets.
  **Livré côté API le 25/12/2026 (R-01, `/memoires`)** : un sujet n'est traité
  qu'une fois, les sujets ressemblants sont signalés, l'encadrant autorise la
  soutenance, le résultat s'appuie sur le procès-verbal. Hypothèses suivies dans
  `STATUT_MODULES.md`.
- Laboratoires : commencer par le suivi des TP, des consommations et des
  équipements. **Livré le 31/12/2026, API et écrans (`/laboratoires`)**, hypothèses
  suivies dans `STATUT_MODULES.md`.
- **25/12/2026 (E-01)** : éditions universitaires livrées côté API
  (`/publications`) — comité de lecture par tours, décision motivée, ISBN
  attribué par le service (saisie tracée, clé et unicité contrôlées), code
  d'archive automatique ou saisi, copie à la Bibliothèque, catalogue des
  parutions, audit de chaque étape. Décision du comité enregistrée par la DGA
  Recherche (`DGA_RECHERCHE`, 26/12/2026). Formats à confirmer : hypothèses
  suivies dans `STATUT_MODULES.md`.

### 6.9 Support IT et maintenance des bâtiments — P1 (§ 4.5, § 4.7.2)
- Tout signalement devient un ticket avec statut, responsable, horodatage de
  clôture et indicateurs.
- La maintenance des bâtiments (signalement → constat → devis → validation DAF
  → exécution → clôture) doit tenir compte du fait que ce service **n'a ni poste
  ni accès Internet sur place** : saisie possible depuis un mobile ou par un
  service relais.
- **24/12/2026 (MB-01)** : circuit des demandes de travaux livré côté API
  (`/demandes-travaux`) — machine d'états stricte avec verrou optimiste, devis
  validé par la DAF (rôle configurable, séparation des rôles avec l'auteur du
  devis et le signalant, seuil de dispense facultatif), clôture sur facture et
  reçu joints, registre par local, audit de chaque étape. Saisie relais par
  l'accueil prévue (`signalantExterne`). Hypothèses suivies dans
  `STATUT_MODULES.md`.
- **24/12/2026 (MB-02)** : suivi de l'énergie livré côté API
  (`/groupes-electrogenes`, `/coupures-courant`) — relevés de carburant et
  livraisons par groupe, alerte de niveau bas envoyée une seule fois jusqu'au
  retour au-dessus du seuil, journal des coupures, bilan par période ;
  corrections par annulation motivée, audit de chaque écriture. Unité (litres),
  seuil (25 % de la capacité) et rôles : hypothèses configurables suivies dans
  `STATUT_MODULES.md`.

### 6.10 Services non couverts ou peu documentés (§ 0.3, § 8.3)
- DRH, communication, sécurité, accueil, hygiène : **aucun module** tant que
  leurs processus n'ont pas été documentés et validés. Les rôles RBAC
  correspondants peuvent exister, sans route métier.
- **Portail Parent** : absent du diagnostic (aucun entretien ni besoin
  exprimé). Le code existant (`apps/api/src/parent/`) est conservé, mais toute
  extension doit d'abord être arbitrée comme ajout au périmètre (§ 0.5).
- **Moodle / LMS** : le diagnostic constate l'usage de Google Workspace par le
  CIP et demande de prioriser le LMS selon la capacité réseau (§ 7). **Arbitrage
  rendu le 22/12/2026 : Moodle est la plateforme de cours retenue** (décision
  D-11). La synchronisation passe par `services/moodle-service`, alimenté de
  façon asynchrone (outbox → file `moodle-sync` → worker), jamais par un appel
  synchrone depuis une requête utilisateur. Les notes restent dans la
  plateforme (circuit à 5 étapes) et ne remontent pas de Moodle dans la
  première version. La capacité réseau reste une contrainte de déploiement :
  contenus de cours légers, et Moodle indisponible sans effet sur le reste de
  la plateforme.

---

## 7. Points à confirmer avant de figer la conception (§ 8.3)

Tant qu'un de ces points n'est pas tranché, le code concerné reste
paramétrable et le point est suivi dans `STATUT_MODULES.md` :

- état, localisation, capacité et propriété du serveur existant ;
- fonctionnalités, données et situation contractuelle de l'application de
  scolarité existante ;
- modèles officiels (pièces financières, rapports de notes, plans de cours,
  registres, certificats) ;
- **forme des numéros des pièces officielles** (B-06a) : format retenu par
  hypothèse `<préfixe>-<année>-<séquence>`, un registre par type de pièce,
  remise à 1 au 1er janvier ; à confirmer (numéros existants, registre unique
  ou par type, année civile ou universitaire). Préfixe et nombre de chiffres
  sont paramétrés par registre ;
- règles définitives du circuit de validation des notes et droits de
  modification après validation ;
- **décideur de la reprise après abandon** : les sources se contredisent —
  directeur général selon l'entretien Groupe 4 (05/08/2026) ; DGA Études, au
  terme d'un circuit Secrétariat Central → chef de section → chef de
  département → DGA Études, selon l'entretien Groupe 2 (Secrétariat Central,
  21/10/2026). Depuis S-07 (25/12/2026), la décision se prend dans le circuit
  `REPRISE_COURS` : DGA Études par défaut, surchargeable par
  `CIRCUIT_REPRISE_COURS_ROLES_DECISION` ; la Scolarité ne décide plus ;
- **liste des départements et arborescence filières / sections** : cinq
  départements cités par l'entretien Groupe 3 (voir `.claude/CLAUDE.md`,
  « Modules principaux »), rattachement des filières et sections à valider ;
  les filières du seed sont fictives ;
- durées, plafonds, renouvellements et pénalités des prêts de la
  Bibliothèque (seule la restriction du prêt à domicile aux enseignants est
  sourcée) ;
- référentiels ANAQ et critères de suivi des standards ;
- règles d'accès et de conservation des données médicales ;
- processus de la DRH, de la communication, de la sécurité et de l'accueil.

---

## 8. Formation et adoption (§ 3.7, § 7)

- Écrans conçus pour des utilisateurs peu familiers de l'outil : libellés en
  français, actions principales évidentes, messages d'erreur explicites et
  actionnables.
- Toute fonctionnalité livrée à des utilisateurs est accompagnée d'une courte
  documentation d'usage par profil (dans `docs/`), qui sert de base à la
  formation et aux utilisateurs relais.
- Documentation d'exploitation (installation, sauvegarde, restauration,
  rotation des secrets) maintenue dans le dépôt pour permettre le transfert de
  compétences à l'équipe IT de l'ISSEG.

---

## 9. Liste de contrôle à reprendre dans chaque PR

- [ ] Priorité du chantier indiquée (P0, P1 ou P2) et cohérente avec le § 1.
- [ ] Règle métier sourcée ; à défaut, rendue paramétrable et inscrite comme
      point ouvert.
- [ ] Points de contrôle du § 2.2 préservés (séparation des rôles, validation,
      historique).
- [ ] Mutations journalisées dans `AuditLog` ; rejets motivés.
- [ ] Endpoints protégés par le RBAC, avec le moindre privilège.
- [ ] Listes paginées, réponses légères, opérations atomiques ou idempotentes.
- [ ] Aucune dépendance à un hébergeur ou à une API externe non confirmée.
- [ ] Aucune donnée réelle importée sans règles de qualité ni rapport de
      réconciliation.
- [ ] Aucun document confidentiel (dont le PDF du diagnostic) ajouté au dépôt.
- [ ] `STATUT_MODULES.md` mis à jour si l'état d'un module change.

---

## 10. État de conformité du code au 25/12/2026

Comparaison du diagnostic avec la branche `main` au commit `f2e5935`. **À
mettre à jour à chaque PR qui change l'état d'une ligne** (même règle que
`STATUT_MODULES.md`).

**Lecture d'ensemble** : les chaînes classées P0 et P1 par le diagnostic (notes,
scolarité, documents officiels, dépense, marchés, courrier, notifications,
maintenance) sont livrées **côté API**. Il manque leurs écrans, sauf pour
l'inscription, l'enseignant, la bibliothèque, l'administration et le Support IT,
et les confirmations de l'ISSEG (§ 7) : les règles non sourcées restent des
hypothèses paramétrables, suivies dans `STATUT_MODULES.md`. « Partiel » signifie
ici : code livré, écrans ou confirmations manquants.

### 10.1 Processus critiques (Tableau 12 du diagnostic)

| Processus (priorité) | Attendu par le diagnostic | Existant dans le code | Verdict |
|---|---|---|---|
| Validation des notes (P1) | 6 niveaux (enseignant → section → comité de programme → conseil de département → commission pédagogique → Grand Conseil), réclamations, preuve de communication | Saisie et modification des notes, historique `NoteEtudiantHistory`. Notes verrouillées dès que leur lot quitte la saisie enseignant (N-02, 23/12). Circuit (`LotNotes`, historique `DecisionLotNotes`) posé le 19/12 (N-01) ; transitions jusqu'au Grand Conseil avec rôles par étape en configuration (N-03, 23/12) ; publication, preuve de communication et dépôt (N-04, 23/12) ; présentation aux étudiants avant la section, validation ou absence de réaction tracée (N-02b, 23/12) ; réclamations bornées dans le temps, instruites par la section (N-05, 24/12) ; correction formelle après publication, versions rectificatives, solde des réclamations fondées (N-06, 24/12) ; calcul des résultats annuels sur les lots publiés (N-07, 24/12) ; relevés de notes annuels numérotés, délivrés après clôture des résultats (N-08, 24/12) | ⚠️ Partiel |
| Inscription / rattachement (P1) | Référentiel étudiant porté par la Scolarité, import Parcoursup, contrôle des pièces, écart inscription / présence | Workflow de dossier en 5 états, motif de rejet obligatoire, `RegistrationHistory`, abandons et reprises ; création d'étudiant (avec INE) et de dossier ; preuve de paiement Parcoursup constatée sur le dossier et exigée pour `INSCRIT`, régularité recalculée (S-01b, 24/12) ; la validation d'un dossier crée l'`Inscription` de l'année (24/12) ; pièces requises paramétrables, constatées sur le dossier et exigées pour `SOUMIS` et `INSCRIT` (S-03, 24/12) ; import des exports Parcoursup par fichier CSV, validé par la Scolarité, avec rapport de réconciliation (S-02, 25/12 ; format officiel de l'export à confirmer, D-05) ; écart inscrits / installés en section (S-04) | ⚠️ Partiel |
| Documents académiques (P1) | Attestations, relevés, diplômes numérotés et tracés | Socle transverse livré (B-06a, 24/12) : registres de numérotation, documents numérotés générés en PDF par le worker (B-06b), archivés avec empreinte, audités, vérifiables publiquement par QR code. Types réels : relevés de notes (N-08), attestations, certificats de scolarité et diplômes avec leurs modèles PDF (S-05), authentification des diplômes (S-08). Modèles officiels à confirmer (§ 7) ; `DocumentAcademique` = thèses et mémoires de la bibliothèque ; attestation provisoire Support IT hors socle | ⚠️ Partiel |
| Calcul des résultats (P1, § 4.3) | Moyennes, crédits par année, dettes et rattrapages selon les règles de l'ISSEG | Calcul à la demande sur les lots publiés (N-07, 24/12) : paramètres saisis par la DGA Études par filière et par année (D-03, aucun défaut), coefficients et crédits par cours, dettes, rattrapage, progression vers 129 crédits. Règles non sourcées en hypothèses paramétrables, à confirmer | ⚠️ Partiel |
| Dépense (P1) | Chaîne DAF → Contrôle Financier → Direction → Agence Comptable, pièces requises, rejet motivé | Engagement : constitution, visa, signature, prise en charge, rejet motivé (F-02) ; pièces exigées par type de dépense (F-03) ; liquidation et mandats (F-04) ; ordres de recettes et subventions trimestrielles avec alertes (F-05). Liste officielle des pièces à obtenir (D-08). Écrans livrés pour l'engagement seulement (`/finance`) | ⚠️ Partiel |
| Marchés publics (P1) | Cycle complet avec alertes | Plans de passation, cycle de la passation à la liquidation, retards et alertes de dépassement (F-06). Formulaires officiels à obtenir ; aucun écran | ⚠️ Partiel |
| Courrier / actes (P1) | Registre électronique, numérotation automatique, preuve de transmission | Registres du courrier numérotés (C-01), diffusion des actes avec accusé (C-02), projets d'actes révisés et signés (C-03), circuits paramétrables (C-04). Format des numéros à confirmer ; écrans des registres livrés (`/courrier`), aucun pour les autres | ⚠️ Partiel |
| Preuves qualité — SIAC (P2) | Dépôt des preuves par les services, lien ANAQ | Ni modèle ni code | ❌ Non fait (P2) |
| Support informatique (P1) | Tickets et statistiques | Requêtes, interventions, techniciens, parc de postes, formations, synthèse mensuelle, 8 écrans `/it` | ✅ Conforme |
| Maintenance des bâtiments (P1) | Signalement → constat → devis → validation DAF → clôture, utilisable sans poste sur place | Circuit complet avec saisie relais (MB-01), suivi de l'énergie (MB-02). Aucun écran, dont l'écran mobile attendu | ⚠️ Partiel |
| Suivi médical (P2) | Interdit sans étude de confidentialité | Aucun module | ✅ Conforme (abstention voulue) |

Hors priorités P0/P1 mais déjà réalisés : bibliothèque (P2, API et écrans),
éditions universitaires (P2, E-01) et mémoires de fin d'études (P2, R-01), sans
écran, messagerie interne. Admission en master (P2) : API et écrans livrés. Laboratoires (P2) : API et écrans livrés. Portail Parent (hors diagnostic) : modèles
seulement, dossiers de code vides.

### 10.2 Points de contrôle à préserver (§ 5.1)

| Point de contrôle | Verdict |
|---|---|
| Séparation des rôles et niveaux de validation (notes, finance) | ✅ Circuit des notes (N-03) et chaîne de dépense (F-02, F-04) : un rôle par étape, configurable |
| Période de réclamation avant clôture des résultats | ⚠️ Période bornée et clôture calculée (N-05, 24/12) ; une réclamation fondée est soldée par la correction formelle qui la cite (N-06, 24/12) |
| Contrôle de complétude des pièces | ✅ Pièces obligatoires exigées à l'inscription (S-03) et par type de dépense (F-03) ; listes officielles à confirmer |
| Validation réglementaire des programmes | ⚠️ Validation des cours, pas des programmes |
| Confidentialité des données médicales | ✅ Pas de module |
| Historique des décisions et modifications | ✅ `AuditLog` écrit dans la transaction de chaque mutation, workflow d'inscription compris ; historiques des notes et des dossiers |

### 10.3 Exigences transversales

| Exigence | Verdict |
|---|---|
| RBAC, authentification, verrouillage après échecs | ✅ |
| Journalisation des opérations sensibles | ✅ pour les mutations et pour les **consultations** de données sensibles (notes, résultats, relevés, dossiers, preuves de paiement, régularité, fichiers, données financières) |
| Notifications transverses (§ 3.6 du diagnostic) | ✅ Centre de notifications, diffusions ciblées (B-07) et e-mails envoyés par le worker. SMS : pas de passerelle choisie |
| Résistance aux coupures | ✅ Transactions, `OutboxEvent` et `ProcessedJob` |
| Sauvegardes et restauration (P0) | ⚠️ Scripts et procédure livrés (`scripts/backup-db.sh`, `restore-db.sh`, `verify-backup.sh`, `.claude/agent-devops.md`) ; premier test réel sur le serveur cible et copie hors site restant à faire |
| Indépendance vis-à-vis de l'hébergeur | ✅ Docker, configuration par variables d'environnement |
| Aucun secret par défaut en production | ✅ Valeurs d'exemple, trop courtes ou identiques refusées au démarrage en production |
| Référentiels communs (P0) | ⚠️ `Departement`, `Filiere`, `Classe` : routes de gestion en place (P0-04) ; `Personnel` : routes de gestion en place (B-02), salaire jamais exposé ni journalisé ; `SectionAcademique` : routes de gestion en place (B-03), filière rattachable à une section de son département ; lectures de `CHEF_DEPARTEMENT`, `CHEF_SECTION` et `SECRETAIRE_DEPARTEMENT` filtrées par périmètre. Arborescence réelle département → section → filière encore à valider (§ 7) |
| Ne pas présumer le LMS (§ 7 du diagnostic) | ✅ Moodle retenu le 22/12/2026 ; synchronisation en cours (B-10) ; ⚠️ jeton d'accès expiré le 24/09/2026, à renouveler |
| Écrans pour tous les profils | ⚠️ Administration, enseignant, Support IT, Bibliothèque, inscription, demandes de documents, diplômes, signalements et congés (Scolarité), signature des diplômes (chef de département et direction), décision des congés (direction), validation des notes (chef de section, chef de département, DGA Études, directeur général), notes publiées (Scolarité, secrétariat de département), réclamations sur les notes (chef de section, DGA Études), corrections de notes publiées (enseignant, chef de section, directeur général), sujets et encadrement des mémoires (DGA Études), notes, documents officiels, mémoire, congés et signalements de l'étudiant (`/etudiant`) ; rien pour la Finance, le Secrétariat Central ni la maintenance |

### 10.4 Ordre de reprise recommandé

1. **P0** : premier test réel de restauration sur le serveur cible et copie hors
   site, dès que l'hébergement est choisi.
2. **Écrans des chaînes P1** déjà livrées côté API : circuit des notes,
   instruction des signalements et des documents officiels, suivi des
   mémoires (encadrant, jury, DGA Études), finance, courrier, maintenance.
3. **Confirmations de l'ISSEG** (§ 7) : elles remplacent les hypothèses par
   configuration, sans nouveau développement dans la plupart des cas.
4. **P2** : SIAC (grille d'évaluation à clarifier avec
   le service avant tout code).
